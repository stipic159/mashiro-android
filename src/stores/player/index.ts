import { lyricTime, readDelay, saveDelay, maxDelay } from "@/lib/lyricsTiming";
import { watch } from "vue";
import { defineStore } from "pinia";
import { Notify } from "quasar";
import { api } from "@/api/client";
import type { Quality, RepeatMode, Track } from "@/api/types";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import {
  clearWarm,
  isCurrentToken,
  nextSourceToken,
  resetNormalization,
  resumeOnGesture,
  setNormalization,
  warmNext,
} from "@/lib/audio";
import {
  bindMediaSession,
  mediaSessionAvailable,
  setMediaSessionEnabled,
  updateMediaMetadata,
  updatePlaybackState,
  updatePositionState,
} from "@/lib/mediaSession";
import { readCache, releaseMemoryCache, writeCache } from "@/lib/cache";
import { proxyStream } from "@/lib/stream";
import {
  censorUrl,
  ensureCensorList,
  prefersOriginal,
  setPrefersOriginal,
} from "@/lib/censor";
import { overrideUrl } from "@/lib/censorOverrides";
import { createLogger, logQuality } from "@/lib/log";
import { useLibraryStore } from "@/stores/library";
import { useSleepStore } from "@/stores/sleep";
import { useStatsStore } from "@/stores/stats";
import { useTogetherStore } from "@/stores/together/index";
import type { LyricsSource } from "@/stores/ui/defaults";
import { useUiStore } from "@/stores/ui/index";
import { getAudioDriver } from "@/stores/audio";
import { isNativeAudio } from "@/lib/nativeAudio";
import { loadSession, saveSession } from "./session";
import type { PlaybackSettings } from "./settings";
import { loadPlaybackSettings, savePlaybackSettings } from "./settings";
import type { PlayerState } from "./state";
import { createInitialPlayerState } from "./state";
import {
  dedupeQueue as dedupeQueueHelper,
  dedupeTracks,
  removeFromQueue as removeFromQueueHelper,
  shuffleQueue,
  unshuffleQueue,
} from "./queue";
import {
  DEFAULT_STATION,
  fetchInitialWaveTracks,
  fetchMoreWaveTracks,
  rememberSeenTracks,
  rescueWaveTracks,
} from "./wave";
import { fetchLyricsTranslation, fetchTrackLyrics } from "./lyrics";

const log = createLogger("player");

interface PrefetchEntry {
  url: string;
  rawUrl?: string;
  codec: string | null;
  bitrate: number | null;
  local: boolean;
  censored: boolean;
  source: string;
}

const prefetched = new Map<string, PrefetchEntry>();
const PREFETCH_LIMIT = 4;

function rememberPrefetch(id: string, entry: PrefetchEntry): void {
  prefetched.delete(id);
  prefetched.set(id, entry);
  while (prefetched.size > PREFETCH_LIMIT) {
    const oldest = prefetched.keys().next().value;
    if (oldest === undefined) break;
    prefetched.delete(oldest);
  }
}

let lastSessionSave = 0;
let lastProgress = 0;
let seekingUntil = 0;
let seekingTarget: number | null = null;
let lastMediaSync = 0;
let mediaBound = false;
let normBound = false;
let translateBound = false;
let skipGuard = 0;
let loadChain: Promise<void> = Promise.resolve();
let navSeq = 0;
let radioStarted = false;

let previewAdvanceTimer: number | null = null;
let previewAdvancing = false;

interface PreviewSnapshot {
  queue: Track[];
  sourceQueue: Track[];
  index: number;
  progress: number;
  isWave: boolean;
  stationId: string | null;
  stationName: string | null;
  waveBatchId: string | null;
  waveSessionId: string | null;
  shuffle: boolean;
  repeat: RepeatMode;
  waveSettings: {
    moodEnergy: string | null;
    diversity: string | null;
    language: string | null;
  };
  waveSeeds: string[];
  seenIds: string[];
  wasPlaying: boolean;
}

let previewSnapshot: PreviewSnapshot | null = null;

function clearPreviewTimers(): void {
  if (previewAdvanceTimer !== null) {
    window.clearTimeout(previewAdvanceTimer);
    previewAdvanceTimer = null;
  }
}

export const usePlayerStore = defineStore("player", {
  state: (): PlayerState => {
    const s = loadPlaybackSettings();
    const initial = createInitialPlayerState();
    return {
      ...initial,
      volume: s.volume,
      muted: s.muted,
      quality: s.quality,
      playbackRate: s.playbackRate,
      repeat: s.repeat,
    };
  },

  getters: {
    hasNext: (s) => {
      if (s.isWave && Boolean(s.current)) return true;
      if (s.index < s.queue.length - 1 || s.repeat === "all") return true;
      if (!s.queue.length) return false;
      const ui = useUiStore().settings;
      return ui.repeatPlaylistAlways || (!s.current?.id.startsWith("local:") && ui.autoWaveOnQueueEnd);
    },
    hasPrev: (s) => s.index > 0,
    waveActive: (s) => s.isWave && Boolean(s.current),
    qualityLabel: (s) => {
      if (!s.currentCodec) return "";
      const codec = s.currentCodec.toUpperCase();
      return s.currentBitrate ? `${codec} ${s.currentBitrate} kbps` : codec;
    },
    lyricsDelay: (s) => s.current ? (s.lyricDelays[s.current.id] ?? readDelay(s.current.id)) : 0,
    activeLine(): number {
      const s = this;
      const lines = s.lyrics?.lines || [];
      if (!s.lyrics?.synced || !lines.length) return -1;
      const ms = lyricTime(s.progress, s.lyricsDelay);
      let found = -1;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line && line.time_ms <= ms + 150) found = i;
        else break;
      }
      return found;
    },
  },

  actions: {
    setLyricsDelay(value: number) {
      const id = this.current?.id;
      if (!id || !Number.isInteger(value) || Math.abs(value) > maxDelay) return;
      this.lyricDelays[id] = value;
      try {
        saveDelay(id, value);
      } catch {
        Notify.create({ message: "Тайминг изменён только до перезапуска" });
      }
    },
    persist() {
      const payload: PlaybackSettings = {
        volume: this.volume,
        quality: this.quality,
        playbackRate: this.playbackRate,
        repeat: this.repeat,
        muted: this.muted,
      };
      savePlaybackSettings(payload);
    },

    bind() {
      const driver = getAudioDriver();
      void driver.init({
        onPlaybackState: (isPlaying, _state) => {
          if (_state === "error") {
            this.pendingResume = true;
            Notify.create({ message: "Не удалось воспроизвести трек. Нажмите ▶, чтобы повторить." });
          }
          this.isPlaying = isPlaying;
          updatePlaybackState(isPlaying, Boolean(this.current));
          updatePositionState(this.duration, this.progress, this.playbackRate);
        },
        onProgress: (posSec, durSec) => {
          if (seekingTarget !== null) {
            if (Math.abs(posSec - seekingTarget) < 2.0 || Date.now() > seekingUntil) {
              seekingTarget = null;
            } else {
              return;
            }
          }
          const previous = lastProgress;
          this.progress = posSec;
          if (durSec > 0 && Number.isFinite(durSec)) {
            this.duration = durSec;
          }
          lastProgress = this.progress;

          const delta = this.progress - previous;
          if (delta > 0 && delta < 6 && this.isPlaying) {
            useStatsStore().tick(delta);
            this.playedSeconds += delta;
          }

          const now = Date.now();
          if (now - lastSessionSave > 5000) {
            lastSessionSave = now;
            this.persistSession();
          }
        },
        onEnded: () => {
          if (useSleepStore().onTrackEnded()) return;
          if (useTogetherStore().isGuest) return;
          if (this.previewMode) {
            clearPreviewTimers();
            void this.advancePreview();
            return;
          }
          void this.next(true);
        },
        onMediaButtonAction: (action) => {
          if (action === "next") void this.next();
          else if (action === "prev") void this.prev();
          else if (action === "like" && this.current) void this.like();
        },
        onBackPressed: () => {
          if (this.fullscreen) {
            this.fullscreen = false;
          }
        },
        onTrackTransition: (mediaId, reason) => {
          // Media3 MEDIA_ITEM_TRANSITION_REASON_AUTO (0 is repeat).
          if (reason === 1) {
            this.handleGaplessTransition(mediaId);
            useSleepStore().onTrackEnded();
          }
        },
      });

      watch(
        () => this.fullscreen,
        (open) => {
          void driver.setFullscreen?.(open);
        },
        { immediate: true },
      );

      watch(() => [useSleepStore().untilTrackEnd, useUiStore().settings.gaplessEnabled], () => {
        if (this.current) void this.prefetchNext();
      });
      if (navigator.onLine && useUiStore().settings.censorBypass) void ensureCensorList();
      void driver.setVolume(this.muted ? 0 : this.volume);
      void driver.setPlaybackRate(this.playbackRate);

      this.setupMediaSession();

      setNormalization(useUiStore().settings.normalizeVolume);
      if (!normBound) {
        normBound = true;
        watch(
          () => useUiStore().settings.normalizeVolume,
          (on) => setNormalization(on),
        );
      }

      if (!translateBound) {
        translateBound = true;
        watch(
          () => [
            useUiStore().settings.lyricsTranslate,
            useUiStore().settings.lyricsTranslateTarget,
          ],
          () => void this.loadTranslation(true),
        );
      }
    },

    setupMediaSession() {
      if (!mediaSessionAvailable()) return;
      const driver = getAudioDriver();
      const sync = () => {
        setMediaSessionEnabled(true);
        bindMediaSession({
          play: () => {
            if (this.pendingResume) {
              void this.loadCurrent({ startAt: this.progress, autoplay: true });
            } else {
              void driver.resume();
            }
          },
          pause: () => {
            void driver.pause();
          },
          stop: () => {
            void driver.pause();
          },
          next: () => void this.next(),
          prev: () => void this.prev(),
          seekTo: (time) => this.seek(time),
          seekBy: (offset) => this.seek(this.progress + offset),
        });
        updateMediaMetadata(this.current);
        updatePlaybackState(this.isPlaying, Boolean(this.current));
        updatePositionState(this.duration, this.progress, this.playbackRate);
      };
      sync();
      if (!mediaBound) {
        mediaBound = true;
        watch(
          () => [this.current?.id ?? null, this.isPlaying] as const,
          () => sync(),
        );
      }
    },

    refreshMediaSession() {
      this.setupMediaSession();
    },

    persistSession() {
      if (!this.current || !this.queue.length) return;
      saveSession({
        queue: this.queue,
        sourceQueue: this.sourceQueue.length ? this.sourceQueue : this.queue,
        shuffle: this.shuffle,
        index: this.index,
        progress: this.progress,
        isWave: this.isWave,
        stationId: this.stationId,
        stationName: this.stationName,
        waveBatchId: this.waveBatchId,
        savedAt: Date.now(),
      });
    },

    async restoreSession(autoplay: boolean) {
      if (this.current) return false;
      const data = loadSession();
      if (!data) return false;
      const track = data.queue[data.index];
      if (!track) return false;
      this.queue = data.queue;
      this.sourceQueue = data.sourceQueue.length
        ? [...data.sourceQueue]
        : [...data.queue];
      this.shuffle = data.shuffle;
      this.index = data.index;
      this.isWave = data.isWave;
      this.stationId = data.stationId;
      this.stationName = data.stationName;
      this.waveBatchId = data.waveBatchId;
      this.seenIds = data.queue.map((t) => t.id).slice(-2000);
      this.current = track;
      this.duration = (track.duration_ms ?? 0) / 1000;
      this.progress = data.progress;
      this.pendingResume = true;
      updateMediaMetadata(track);
      updatePlaybackState(false, true);
      updatePositionState(this.duration, this.progress, this.playbackRate);
      log.info("session restored", track.title, data.progress);
      if (autoplay) {
        await this.loadCurrent({ startAt: data.progress, autoplay: true });
      }
      if (this.isWave) void this.armWave();
      return true;
    },

    releaseMemory() {
      prefetched.clear();
      void api.clearStreamCache().catch(() => undefined);
      releaseMemoryCache();
      this.lyrics = null;
      this.lyricsOrigin = null;
      this.showLyrics = false;
      this.lyricsFullscreen = false;
      this.fullscreen = false;
      if (this.queue.length > 120) {
        const from = Math.max(0, this.index - 20);
        const slice = this.queue.slice(from, from + 120);
        this.index = Math.max(0, this.index - from);
        this.queue = slice;
        this.sourceQueue = [...slice];
      }
      if (this.seenIds.length > 2000) this.seenIds = this.seenIds.slice(-2000);
      log.info("memory released");
    },

    remember(tracks: Track[]) {
      this.seenIds = rememberSeenTracks(this.seenIds, tracks);
    },

    reportPlayAudioTelemetry(trackFinished = false) {
      const track = this.current;
      const playId = this.currentPlayId;
      const startedAt = this.playStartedAt;
      const played = this.playedSeconds;
      const duration =
        this.duration || (track?.duration_ms ? track.duration_ms / 1000 : 0);
      const endPos = trackFinished ? duration : this.progress;

      if (!track || track.id.startsWith("local:") || !navigator.onLine || !playId || !startedAt) return;
      if (played < 15.0 && !trackFinished) return;

      const fromSource = (() => {
        if (this.isWave) {
          if (this.stationId?.startsWith("artist:")) return "mashiro-android-artist-wave";
          if (this.stationId?.startsWith("album:")) return "mashiro-android-album-wave";
          if (this.stationId?.startsWith("playlist:")) return "mashiro-android-playlist-wave";
          if (this.stationId?.startsWith("track:")) return "mashiro-android-track-wave";
          return "mashiro-android-wave";
        }
        if (this.playbackSource?.type === "album") return "mashiro-android-album";
        if (this.playbackSource?.type === "playlist") return "mashiro-android-playlist";
        if (this.playbackSource?.type === "artist") return "mashiro-android-artist";
        if (this.playbackSource?.type === "search") return "mashiro-android-search";
        if (this.playbackSource?.type === "liked") return "mashiro-android-liked";
        return "mashiro-android-app";
      })();

      const playlistId =
        this.playbackSource?.type === "playlist" ? this.playbackSource.id : undefined;

      void api
        .playAudio({
          track_id: track.id,
          album_id: track.album_id ?? undefined,
          playlist_id: playlistId,
          from: fromSource,
          from_cache: this.playingLocal,
          play_id: playId,
          timestamp: startedAt,
          client_now: new Date().toISOString(),
          track_length_seconds: Math.round(duration),
          total_played_seconds: Math.round(played * 100) / 100,
          end_position_seconds: Math.round(endPos * 100) / 100,
        })
        .catch((err) => {
          log.warn("play_audio telemetry failed", err);
        });

      this.currentPlayId = null;
    },

    async startWave(
      stationId?: string,
      stationName?: string,
      opts?: { seeds?: string[] },
    ) {
      this.loading = true;
      this.waveError = null;
      const station = stationId ?? this.stationId ?? DEFAULT_STATION;
      if (station !== this.stationId) {
        this.seenIds = [];
        this.waveSeeds = [];
      }
      if (opts?.seeds?.length) {
        this.waveSeeds = opts.seeds;
      }
      try {
        const { tracks, batchId, sessionId } = await fetchInitialWaveTracks(
          station,
          this.seenIds,
          this.waveSeeds.length ? this.waveSeeds : undefined,
        );

        this.stationId = station;
        if (stationName) this.stationName = stationName;
        else if (station === DEFAULT_STATION) this.stationName = "Моя волна";
        this.waveBatchId = batchId;
        this.waveSessionId = sessionId;
        this.queue = [...tracks];
        this.sourceQueue = [...tracks];
        this.shuffle = false;
        this.remember(tracks);
        this.index = 0;
        this.isWave = true;
        this.playbackSource = { type: "wave", id: station };
        radioStarted = true;

        void api
          .sendFeedback({
            type: "radioStarted",
            station_id: station,
            session_id: sessionId,
            batch_id: batchId,
          })
          .catch(() => undefined);

        writeCache(`wave.last.${station}`, tracks.slice(0, 30));
        await this.loadCurrent();
      } catch (e) {
        const message =
          e instanceof Error ? e.message : "Не удалось запустить волну";
        this.waveError = message;
        Notify.create({ type: "negative", message });
      } finally {
        this.loading = false;
      }
    },

    async updateWaveFilters(payload: {
      station?: string;
      moodEnergy?: string | null;
      diversity?: string | null;
      language?: string | null;
      seeds?: string[];
    }) {
      const station = payload.station ?? this.stationId ?? DEFAULT_STATION;
      if (payload.moodEnergy !== undefined) {
        this.waveSettings.moodEnergy = payload.moodEnergy;
      }
      if (payload.diversity !== undefined) {
        this.waveSettings.diversity = payload.diversity;
      }
      if (payload.language !== undefined) {
        this.waveSettings.language = payload.language;
      }

      // 1. Save settings to server so user profile preferences update
      try {
        await api.setStationSettings({
          station,
          moodEnergy: this.waveSettings.moodEnergy ?? "all",
          diversity: this.waveSettings.diversity ?? "default",
          language: this.waveSettings.language ?? "any",
        });
      } catch (err) {
        log.warn("setStationSettings failed", err);
      }

      // 2. Build explicit seeds
      const seeds: string[] = [station];
      if (payload.seeds?.length) {
        for (const s of payload.seeds) {
          if (!seeds.includes(s)) seeds.push(s);
        }
      } else {
        const me = this.waveSettings.moodEnergy;
        if (me && me !== "all") seeds.push(`settingMoodEnergy:${me}`);
        const div = this.waveSettings.diversity;
        if (div && div !== "default") seeds.push(`settingDiversity:${div}`);
        const lang = this.waveSettings.language;
        if (lang && lang !== "any") seeds.push(`settingLanguage:${lang}`);
      }
      this.waveSeeds = seeds;

      // 3. If currently playing, perform seamless queue transition!
      if (this.current && (this.isPlaying || this.queue.length > 0)) {
        this.loading = true;
        try {
          const currentId = this.current.id;
          const res = await api.wave({
            station,
            seeds,
            queue: this.seenIds.slice(-25),
            trackToStartFrom: currentId,
          });

          if (res.radio_session_id) this.waveSessionId = res.radio_session_id;
          if (res.batch_id) this.waveBatchId = res.batch_id;

          const playingId = this.current?.id;
          const fresh = dedupeTracks(res.tracks).filter((t) => t.id !== playingId);

          if (fresh.length > 0) {
            const currentIndex = Math.max(0, this.index);
            const historyPart = this.queue.slice(0, currentIndex + 1);
            this.queue = [...historyPart, ...fresh];
            this.sourceQueue = [...this.queue];
            this.remember(fresh);
            this.isWave = true;
            this.stationId = station;
            radioStarted = true;

            void api
              .sendFeedback({
                type: "radioStarted",
                station_id: station,
                session_id: this.waveSessionId,
                batch_id: this.waveBatchId,
              })
              .catch(() => undefined);

            writeCache(`wave.last.${station}`, this.queue.slice(0, 30));
          }
        } catch (e) {
          log.warn("updateWaveFilters seamless fetch failed", e);
          Notify.create({ type: "negative", message: "Не удалось переключить волну" });
        } finally {
          this.loading = false;
        }
        return;
      }

      // If nothing was playing, start wave fresh with the new seeds
      await this.startWave(station, undefined, { seeds });
    },

    async playQueue(
      tracks: Track[],
      startIndex = 0,
      opts?: {
        wave?: boolean;
        batchId?: string | null;
        preview?: boolean;
        source?: { type: string; id?: string };
      },
    ) {
      const preview = opts?.preview ?? false;
      if (preview && !this.previewMode && this.current) {
        previewSnapshot = {
          queue: [...this.queue],
          sourceQueue: [...this.sourceQueue],
          index: this.index,
          progress: this.progress,
          isWave: this.isWave,
          stationId: this.stationId,
          stationName: this.stationName,
          waveBatchId: this.waveBatchId,
          waveSessionId: this.waveSessionId,
          shuffle: this.shuffle,
          repeat: this.repeat,
          waveSettings: { ...this.waveSettings },
          waveSeeds: [...this.waveSeeds],
          seenIds: [...this.seenIds],
          wasPlaying: this.isPlaying,
        };
      } else if (!preview) {
        previewSnapshot = null;
        clearPreviewTimers();
      }
      this.previewMode = preview;
      previewAdvancing = false;
      this.reportPlayAudioTelemetry(false);
      this.sourceQueue = [...tracks];
      this.queue = [...tracks];
      this.shuffle = false;
      this.index = startIndex;
      this.isWave = opts?.wave ?? false;
      this.waveBatchId = opts?.batchId ?? null;
      if (opts?.source) {
        this.playbackSource = opts.source;
      } else if (!this.isWave) {
        this.playbackSource = { type: "custom" };
      }
      radioStarted = false;
      await this.loadCurrent();
    },

    schedulePreview(limit: number) {
      clearPreviewTimers();
      const seconds = Math.max(0.5, limit);
      previewAdvanceTimer = window.setTimeout(() => {
        previewAdvanceTimer = null;
        if (!this.previewMode) return;
        this.progress = seconds;
        void this.advancePreview();
      }, seconds * 1000 + 40);
    },

    async advancePreview() {
      if (!this.previewMode || previewAdvancing || this.loading) return;
      previewAdvancing = true;
      clearPreviewTimers();
      try {
        if (this.index < this.queue.length - 1) {
          this.index += 1;
          await this.loadCurrent();
          return;
        }
        this.stopPreview();
      } finally {
        previewAdvancing = false;
      }
    },

    stopPreview(opts?: { restore?: boolean }) {
      if (!this.previewMode) return;
      clearPreviewTimers();
      const driver = getAudioDriver();
      void driver.pause();
      this.previewMode = false;
      previewAdvancing = false;
      this.isPlaying = false;
      this.loading = false;
      this.queue = [];
      this.sourceQueue = [];
      this.index = -1;
      this.current = null;
      this.progress = 0;
      this.duration = 0;
      this.lyrics = null;
      const snapshot = previewSnapshot;
      previewSnapshot = null;
      if (opts?.restore !== false && snapshot && snapshot.queue.length) {
        this.queue = snapshot.queue;
        this.sourceQueue = snapshot.sourceQueue;
        this.index = snapshot.index;
        this.isWave = snapshot.isWave;
        this.stationId = snapshot.stationId;
        this.stationName = snapshot.stationName;
        this.waveBatchId = snapshot.waveBatchId;
        this.waveSessionId = snapshot.waveSessionId;
        this.shuffle = snapshot.shuffle;
        this.repeat = snapshot.repeat;
        this.waveSettings = snapshot.waveSettings;
        this.waveSeeds = snapshot.waveSeeds;
        this.seenIds = snapshot.seenIds;
        void this.loadCurrent({
          startAt: snapshot.progress,
          autoplay: snapshot.wasPlaying,
        });
      }
    },

    async loadCurrent(opts?: { startAt?: number; autoplay?: boolean }) {
      const ticket = ++navSeq;
      const previous = loadChain;
      const run = (async () => {
        await previous.catch(() => undefined);
        if (ticket !== navSeq) return;
        await this.performLoad(opts);
      })();
      loadChain = run.catch(() => undefined);
      await run;
    },

    async performLoad(opts?: { startAt?: number; autoplay?: boolean }) {
      const track = this.queue[this.index];
      if (!track) return;
      if (
        useUiStore().settings.autoSkipDisliked &&
        useLibraryStore().disliked(track.id) &&
        skipGuard < 30 &&
        this.index < this.queue.length - 1
      ) {
        skipGuard += 1;
        this.index += 1;
        await this.performLoad(opts);
        return;
      }
      skipGuard = 0;
      const startAt = Math.max(0, opts?.startAt ?? 0);
      const autoplay = opts?.autoplay ?? true;
      this.pendingResume = false;
      if (this.current && this.currentPlayId) {
        this.reportPlayAudioTelemetry(false);
      }
      this.currentPlayId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : String(Date.now());
      this.playStartedAt = new Date().toISOString();
      this.playedSeconds = 0;
      this.current = track;
      this.progress = startAt;
      lastProgress = startAt;
      updateMediaMetadata(track);
      const preview = this.previewMode;
      const previewDuration = preview
        ? (track.preview_duration_ms && track.preview_duration_ms > 0
            ? track.preview_duration_ms
            : 15_000) / 1000
        : (track.duration_ms ?? 0) / 1000;
      this.duration = previewDuration;
      updatePositionState(
        previewDuration,
        startAt,
        this.playbackRate,
      );
      if (!preview) useStatsStore().begin(track);
      this.loading = true;
      this.lyrics = null;
      this.lyricsError = null;
      this.lyricsOrigin = null;
      this.lyricsPick = null;
      const token = nextSourceToken();
      const ui = useUiStore().settings;
      if (ui.normalizeVolume) resetNormalization();

      try {
        let source: string | null = null;
        let rawStreamUrl = "";
        this.playingLocal = false;
        this.censorReplaced = false;
        this.censorAvailable = false;

        const localOnly = track.id.startsWith("local:") || !navigator.onLine;
        const custom = preview || localOnly ? null : overrideUrl(track.id);
        if (custom) {
          source = custom;
          this.censorReplaced = true;
          this.currentCodec = null;
          this.currentBitrate = null;
          this.currentSource = "custom-replacement";
          log.info("source from custom replacement", track.title);
        }

        if (!source && !preview && !localOnly && ui.censorBypass) {
          await ensureCensorList();
          const replacement = censorUrl(track.id);
          this.censorAvailable = Boolean(replacement);
          if (replacement && !prefersOriginal(track.id)) {
            source = replacement;
            this.censorReplaced = true;
            this.currentCodec = null;
            this.currentBitrate = null;
            log.info("source from FckCensor", track.title);
          }
        }

        const ready = source || preview || localOnly ? undefined : prefetched.get(track.id);
        if (ready) {
          prefetched.delete(track.id);
          source = ready.url;
          rawStreamUrl = ready.rawUrl || "";
          this.playingLocal = ready.local;
          this.censorReplaced = ready.censored;
          this.currentCodec = ready.codec;
          this.currentBitrate = ready.bitrate;
          this.currentSource = ready.source;
          logQuality({
            title: track.title,
            codec: ready.codec,
            bitrate: ready.bitrate,
            source: ready.source,
            requested: this.quality,
          });
          log.info("source from prefetch", track.title);
        }

        if (!source && !preview && (localOnly || ui.preferLocalFiles)) {
          const local = await api
            .findLocalTrack(track.id, ui.downloadDir || null)
            .catch(() => null);
          if (local) {
            source = isNativeAudio ? local : convertFileSrc(local);
            this.playingLocal = true;
            this.currentCodec = local.split(".").pop() ?? null;
            this.currentBitrate = null;
            this.currentSource = "local-file";
            logQuality({
              title: track.title,
              codec: this.currentCodec,
              bitrate: null,
              source: "local-file",
              requested: this.quality,
            });
            log.info("source from disk", local);
          }
        }

        if (!source) {
          if (localOnly) throw new Error("Трек недоступен на устройстве");
          const requestedQuality = preview ? "smart_preview" : this.quality;
          let stream;
          try {
            stream = await log.time(`stream ${track.id}`, () =>
              api.stream(track.id, requestedQuality),
            );
          } catch (err) {
            if (preview) {
              stream = await log.time(`stream fallback ${track.id}`, () =>
                api.stream(track.id, this.quality),
              );
            } else {
              throw err;
            }
          }
          if (!isCurrentToken(token)) return;
          this.currentCodec = stream.codec;
          this.currentBitrate = stream.bitrate;
          this.currentSource = preview ? "smart_preview" : "network";
          rawStreamUrl = stream.url;
          source = proxyStream(stream.url);
          logQuality({
            title: track.title,
            codec: stream.codec,
            bitrate: stream.bitrate,
            source: this.currentSource,
            requested: requestedQuality,
          });
        }

        if (!isCurrentToken(token)) return;

        const driver = getAudioDriver();
        await driver.play({
          track,
          streamUrl: isNativeAudio ? (rawStreamUrl || source) : source,
          fallbackUrl: source.startsWith("/") ? convertFileSrc(source) : source,
          startPositionSeconds: startAt,
        });
        void driver.setRepeat(preview ? "off" : this.repeat);
        this.isPlaying = autoplay;

        if (preview) {
          this.schedulePreview(previewDuration);
        } else {
          this.persistSession();
          void this.prefetchNext();
        }
        if (this.isWave) {
          const trackId = track.album_id
            ? `${track.id}:${track.album_id}`
            : track.id;
          void api.sendFeedback({
            type: "trackStarted",
            track_id: trackId,
            batch_id: this.waveBatchId,
            session_id: this.waveSessionId,
            station_id: this.stationId ?? undefined,
          });
        }
        if (this.showLyrics) void this.loadLyrics();
      } catch (e) {
        log.error("loadCurrent failed", e);
        if (!isCurrentToken(token)) return;
        const name = (e as DOMException | undefined)?.name;
        if (name === "AbortError") return;
        if (name === "NotAllowedError") {
          this.isPlaying = false;
          resumeOnGesture(() => {
            void this.toggle();
          });
          return;
        }

        const hasNext = this.isWave || (this.queue.length > 0 && this.index < this.queue.length - 1);
        if (hasNext) {
          Notify.create({
            type: "warning",
            message: `«${track.title}» недоступен, переключаем…`,
            timeout: 2500,
          });
          window.setTimeout(() => {
            if (isCurrentToken(token)) {
              void this.next(true);
            }
          }, 600);
        } else {
          const message =
            e instanceof Error
              ? e.message
              : typeof e === "string"
                ? e
                : "Не удалось воспроизвести трек";
          Notify.create({
            type: "negative",
            message,
          });
        }
      } finally {
        this.loading = false;
      }
    },

    dedupeQueue() {
      const res = dedupeQueueHelper(this.queue, this.index);
      this.queue = res.queue;
      this.index = res.newIndex;
      this.sourceQueue = dedupeTracks(this.sourceQueue);
      this.persistSession();
      void this.prefetchNext();
    },

    handleGaplessTransition(mediaId: string) {
      log.info("[Gapless] Automatic track transition to:", mediaId);
      const entry = prefetched.get(mediaId);
      this.playingLocal = entry?.local ?? mediaId.startsWith("local:");
      this.currentSource = entry?.source ?? null;
      this.currentCodec = entry?.codec ?? null;
      this.currentBitrate = entry?.bitrate ?? null;
      prefetched.delete(mediaId);
      const prevTrack = this.current;
      this.reportPlayAudioTelemetry(true);
      if (this.isWave && prevTrack) {
        const prevTrackId = prevTrack.album_id
          ? `${prevTrack.id}:${prevTrack.album_id}`
          : prevTrack.id;
        void api.sendFeedback({
          type: "trackFinished",
          track_id: prevTrackId,
          session_id: this.waveSessionId,
          batch_id: this.waveBatchId,
          station_id: this.stationId ?? undefined,
          total_played_seconds: this.duration || this.progress,
        });
      }
      const nextIdx = this.queue.findIndex(
        (t, idx) => idx > this.index && t.id === mediaId,
      );
      if (nextIdx !== -1) {
        this.index = nextIdx;
      } else if (this.index < this.queue.length - 1) {
        this.index += 1;
      }
      this.current = this.queue[this.index] ?? null;
      this.currentPlayId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : String(Date.now());
      this.playStartedAt = new Date().toISOString();
      this.playedSeconds = 0;
      this.progress = 0;
      this.isPlaying = true;
      this.persistSession();

      if (this.isWave && this.current) {
        const curTrackId = this.current.album_id
          ? `${this.current.id}:${this.current.album_id}`
          : this.current.id;
        void api.sendFeedback({
          type: "trackStarted",
          track_id: curTrackId,
          session_id: this.waveSessionId,
          batch_id: this.waveBatchId,
          station_id: this.stationId ?? undefined,
        });
      }
      if (this.showLyrics) void this.loadLyrics();

      // Immediately queue the subsequent track for seamless transition
      void this.prefetchNext();
    },

    async prefetchNext() {
      if (isNativeAudio && (useSleepStore().untilTrackEnd || !this.queue[this.index + 1])) {
        void invoke("media_clear_upcoming").catch(() => undefined);
      }
      const ui = useUiStore().settings;
      if (
        this.isWave &&
        !this.fetchingMore &&
        this.index >= this.queue.length - 2
      ) {
        await this.extendWave();
      }
      const targets = [this.queue[this.index + 1], this.queue[this.index + 2]]
        .filter((track): track is Track => Boolean(track))
        .filter((track) => {
          const entry = prefetched.get(track.id);
          if (!navigator.onLine && !entry?.local) {
            prefetched.delete(track.id);
            return true;
          }
          return !entry;
        });
      await Promise.all(
        targets.map(async (next) => {
          const localOnly = next.id.startsWith("local:") || !navigator.onLine;
          if (!localOnly && ui.censorBypass && !prefersOriginal(next.id)) {
            const censored = censorUrl(next.id);
            if (censored) {
              rememberPrefetch(next.id, {
                url: proxyStream(censored),
                codec: null,
                bitrate: null,
                local: false,
                censored: true,
                source: "censor-replacement",
              });
              void api.prefetchStream(censored).catch(() => undefined);
              return;
            }
          }
          try {
            if (localOnly || ui.preferLocalFiles) {
              const local = await api
                .findLocalTrack(next.id, ui.downloadDir || null)
                .catch(() => null);
              if (local) {
                rememberPrefetch(next.id, {
                  url: isNativeAudio ? local : convertFileSrc(local),
                  codec: local.split(".").pop() ?? null,
                  bitrate: null,
                  local: true,
                  censored: false,
                  source: "local-file",
                });
                log.info("prefetched from disk", next.title);
                return;
              }
            }
            if (localOnly) return;
            const stream = await api.stream(next.id, this.quality);
            rememberPrefetch(next.id, {
              url: proxyStream(stream.url),
              rawUrl: stream.url,
              codec: stream.codec,
              bitrate: stream.bitrate,
              local: false,
              censored: false,
              source: "network",
            });
            await api.prefetchStream(stream.url).catch(() => undefined);
            log.info("prefetched from network", next.title, stream.codec);
          } catch (error) {
            log.warn("prefetch failed", next.title, error);
          }
        }),
      );

      if (!useSleepStore().untilTrackEnd && (ui.gaplessEnabled || this.current?.id.startsWith("local:"))) {
        const upcoming = this.queue[this.index + 1];
        const entry = upcoming ? prefetched.get(upcoming.id) : undefined;
        if (entry && upcoming) {
          const streamUrl = isNativeAudio ? (entry.rawUrl || entry.url) : entry.url;
          const driver = getAudioDriver();
          void driver.prepareNext?.({
            track: upcoming,
            streamUrl,
            fallbackUrl: entry.url,
          });
          if (!entry.local) warmNext(entry.url);
        } else {
          if (isNativeAudio) void invoke("media_clear_upcoming").catch(() => undefined);
          clearWarm();
        }
      } else {
        if (isNativeAudio) void invoke("media_clear_upcoming").catch(() => undefined);
        clearWarm();
      }
    },

    async loadLyrics(force = false, mode?: LyricsSource) {
      const track = this.current;
      if (!track) return;
      if (!force && this.lyrics?.track_id === track.id) {
        void this.loadTranslation();
        return;
      }

      const pick = mode ?? this.lyricsPick ?? undefined;
      this.lyricsLoading = true;
      this.lyricsError = null;
      this.lyricsTranslation = null;
      this.lyricsTranslateKey = null;

      try {
        const result = await fetchTrackLyrics(track, pick, force);
        if (this.current?.id !== track.id) return;
        this.lyrics = result.lyrics;
        this.lyricsOrigin = result.origin;
        this.lyricsError = result.error;
      } finally {
        if (this.current?.id === track.id) this.lyricsLoading = false;
      }

      if (this.lyricsFullscreen && !this.lyrics?.lines?.length) {
        this.openFullscreen();
      }

      void this.loadTranslation();
    },

    async loadTranslation(force = false) {
      const ui = useUiStore().settings;
      const track = this.current;
      const lyrics = this.lyrics;
      if (!ui.lyricsTranslate || !track || !lyrics?.lines?.length) {
        this.lyricsTranslation = null;
        this.lyricsTranslateKey = null;
        return;
      }
      const target = (ui.lyricsTranslateTarget || "ru").toLowerCase();
      const key = `${track.id}:${target}`;
      if (!force && key === this.lyricsTranslateKey && this.lyricsTranslation) {
        return;
      }
      this.lyricsTranslateLoading = true;
      try {
        const source = lyrics.lines.map((l) => l.text ?? "");
        const res = await fetchLyricsTranslation(track.id, source, target);
        if (this.current?.id !== track.id || this.lyrics !== lyrics ||
            !ui.lyricsTranslate || ui.lyricsTranslateTarget.toLowerCase() !== target) return;
        this.lyricsTranslation = res.translation;
        this.lyricsTranslateKey = res.key;
      } finally {
        if (this.current?.id === track.id) this.lyricsTranslateLoading = false;
      }
    },

    async setLyricsSource(mode: LyricsSource | null, force = false) {
      if (this.lyricsPick === mode && !force) return;
      this.lyricsPick = mode;
      this.lyrics = null;
      this.lyricsOrigin = null;
      await this.loadLyrics(true, mode ?? undefined);
    },

    toggleLyrics() {
      if (!this.current) {
        this.showLyrics = false;
        return;
      }
      this.showLyrics = !this.showLyrics;
      if (this.showLyrics) void this.loadLyrics();
    },

    closeLyrics() {
      this.showLyrics = false;
      this.lyricsFullscreen = false;
    },

    openFullscreen() {
      if (!this.current) return;
      this.lyricsFullscreen = false;
      this.showLyrics = false;
      this.fullscreen = true;
    },

    closeFullscreen() {
      this.fullscreen = false;
    },

    toggleFullscreen() {
      if (this.fullscreen) this.closeFullscreen();
      else this.openFullscreen();
    },

    async openLyricsFullscreen() {
      const track = this.current;
      if (!track) return;

      if (this.lyrics?.lines?.length && this.lyrics.track_id === track.id) {
        this.fullscreen = false;
        this.showLyrics = true;
        this.lyricsFullscreen = true;
        return;
      }

      this.openFullscreen();
      await this.loadLyrics();
      if (
        this.fullscreen &&
        this.current?.id === track.id &&
        this.lyrics?.lines?.length
      ) {
        this.fullscreen = false;
        this.showLyrics = true;
        this.lyricsFullscreen = true;
      }
    },

    toggleLyricsFullscreen() {
      this.lyricsFullscreen = !this.lyricsFullscreen;
    },

    async useOriginalVersion(id: string, original: boolean) {
      if (!setPrefersOriginal(id, original)) return;
      prefetched.delete(id);
      if (this.current?.id !== id) return;
      const position = this.progress;
      const wasPlaying = this.isPlaying;
      await this.loadCurrent({ startAt: position, autoplay: wasPlaying });
    },

    async setQuality(quality: Quality) {
      if (quality === this.quality) return;
      this.quality = quality;
      this.persist();
      if (!this.current) return;
      if (overrideUrl(this.current.id)) return;
      const position = this.progress;
      const wasPlaying = this.isPlaying;
      await this.loadCurrent({ startAt: position, autoplay: wasPlaying });
    },

    setPlaybackRate(rate: number) {
      this.playbackRate = rate;
      const driver = getAudioDriver();
      void driver.setPlaybackRate(rate);
      this.persist();
      updatePositionState(this.duration, this.progress, rate);
    },

    cycleRepeat() {
      const order: RepeatMode[] = ["off", "all", "one"];
      const next = order[(order.indexOf(this.repeat) + 1) % order.length];
      this.setRepeat(next ?? "off");
    },

    setRepeat(mode: RepeatMode) {
      this.repeat = mode;
      this.persist();
      const driver = getAudioDriver();
      void driver.setRepeat(mode);
    },

    toggleShuffle() {
      if (!this.queue.length) return;
      if (this.shuffle) {
        const res = unshuffleQueue(this.sourceQueue, this.current?.id);
        this.queue = res.queue;
        this.index = res.newIndex;
        this.shuffle = false;
        void this.prefetchNext();
        return;
      }

      const res = shuffleQueue(this.queue, this.index);
      this.queue = res.queue;
      this.index = res.newIndex;
      this.shuffle = true;
      void this.prefetchNext();
    },

    toggle() {
      if (!this.current) return;
      if (this.pendingResume) {
        void this.loadCurrent({ startAt: this.progress, autoplay: true });
        return;
      }
      const driver = getAudioDriver();
      if (this.isPlaying) {
        void driver.pause();
        this.isPlaying = false;
      } else {
        void driver.resume();
        this.isPlaying = true;
      }
    },

    pause() {
      if (!this.isPlaying) return;
      this.isPlaying = false;
      const driver = getAudioDriver();
      void driver.pause();
    },

    resume() {
      if (this.isPlaying) return;
      this.isPlaying = true;
      const driver = getAudioDriver();
      void driver.resume();
    },

    async next(auto = false, skipWaveFeedback = false) {
      if (useTogetherStore().isGuest) return;
      if (auto && this.repeat === "one") {
        const driver = getAudioDriver();
        void driver.seek(0);
        void driver.resume();
        return;
      }

      if (auto) {
        this.reportPlayAudioTelemetry(true);
      }

      if (this.isWave && this.current && !skipWaveFeedback) {
        const track = this.current;
        const trackId = track.album_id
          ? `${track.id}:${track.album_id}`
          : track.id;
        await api
          .sendFeedback({
            type: auto ? "trackFinished" : "skip",
            track_id: trackId,
            batch_id: this.waveBatchId,
            session_id: this.waveSessionId,
            station_id: this.stationId ?? undefined,
            total_played_seconds: auto
              ? this.duration || this.progress
              : this.progress,
          })
          .catch(() => undefined);
      }

      if (this.isWave && this.index >= this.queue.length - 2) {
        await this.extendWave();
      }

      if (this.index < this.queue.length - 1) {
        this.index += 1;
        await this.loadCurrent();
        return;
      }

      const ui = useUiStore().settings;

      if (
        this.queue.length &&
        (this.repeat === "all" || ui.repeatPlaylistAlways)
      ) {
        this.index = 0;
        await this.loadCurrent();
        return;
      }

      if (navigator.onLine && !this.current?.id.startsWith("local:") && ui.autoWaveOnQueueEnd && (await this.continueWithWave())) return;

      this.isPlaying = false;
      const driver = getAudioDriver();
      void driver.pause();
    },

    async ensureRadioStarted() {
      if (!this.isWave || radioStarted) return;
      const station = this.stationId ?? DEFAULT_STATION;
      this.stationId = station;
      radioStarted = true;
      await api
        .sendFeedback({
          type: "radioStarted",
          station_id: station,
          session_id: this.waveSessionId,
          batch_id: this.waveBatchId,
        })
        .catch(() => undefined);
    },

    async armWave() {
      if (useTogetherStore().isGuest) return;
      if (!this.isWave) return;
      radioStarted = false;
      const station = this.stationId ?? DEFAULT_STATION;
      this.stationId = station;
      if (!this.stationName) {
        this.stationName = station === DEFAULT_STATION ? "Моя волна" : "Волна";
      }
      await this.ensureRadioStarted();
      if (this.index >= this.queue.length - 2) {
        const added = await this.extendWave();
        if (!added) log.warn("wave did not extend after restart", station);
      }
      this.waveError = null;
      log.info("wave armed", station, this.queue.length - this.index - 1);
    },

    async rescueWave(station: string) {
      const res = await rescueWaveTracks(
        station,
        this.waveSessionId,
        this.queue,
        this.current?.id,
        this.waveSeeds.length ? this.waveSeeds : undefined,
      );
      if (res.sessionId) this.waveSessionId = res.sessionId;
      if (res.batchId) this.waveBatchId = res.batchId;
      if (!res.tracks.length) return 0;

      this.queue.push(...res.tracks);
      if (this.sourceQueue !== this.queue) this.sourceQueue.push(...res.tracks);
      this.remember(res.tracks);
      this.dedupeQueue();
      return res.tracks.length;
    },

    async continueWithWave(): Promise<boolean> {
      if (useTogetherStore().isGuest) return false;
      const ui = useUiStore().settings;
      const seed = this.queue[this.index] ?? this.current;
      const personal = ui.autoWaveSource === "personal" || !seed;
      const station = personal ? DEFAULT_STATION : `track:${seed?.id}`;
      try {
        const res = await api.wave({ station });
        const all = dedupeTracks(res.tracks).filter((t) => t.id !== seed?.id);
        const inQueue = new Set(this.queue.map((t) => t.id));
        const fresh = all.filter((t) => !inQueue.has(t.id));
        const tracks = fresh.length ? fresh : all;
        if (!tracks.length) return false;

        this.stationId = station;
        this.stationName = personal
          ? "Моя волна"
          : `Волна по «${seed?.title ?? "плейлисту"}»`;
        this.waveBatchId = res.batch_id ?? null;
        this.waveSessionId = res.radio_session_id ?? null;
        this.isWave = true;
        radioStarted = false;
        await this.ensureRadioStarted();

        this.queue.push(...tracks);
        if (this.sourceQueue !== this.queue) this.sourceQueue.push(...tracks);
        this.remember(tracks);
        this.index += 1;
        Notify.create({
          message: personal
            ? "Очередь закончилась - включаю мою волну"
            : "Очередь закончилась - включаю волну по плейлисту",
        });
        log.info("queue continued with wave", station, tracks.length);
        await this.loadCurrent();
        return true;
      } catch (error) {
        log.warn("continueWithWave failed", error);
        return false;
      }
    },

    async extendWave() {
      if (useTogetherStore().isGuest) return 0;
      if (this.fetchingMore || !this.isWave) return 0;
      this.fetchingMore = true;
      let added = 0;
      try {
        await this.ensureRadioStarted();
        const station = this.stationId ?? DEFAULT_STATION;
        const res = await fetchMoreWaveTracks(
          station,
          this.waveSessionId,
          this.queue,
          this.seenIds,
          this.waveSeeds.length ? this.waveSeeds : undefined,
        );
        if (res.sessionId) this.waveSessionId = res.sessionId;
        if (res.batchId) this.waveBatchId = res.batchId;

        if (res.freshTracks.length) {
          this.queue.push(...res.freshTracks);
          if (this.sourceQueue !== this.queue) {
            this.sourceQueue.push(...res.freshTracks);
          }
          this.remember(res.freshTracks);
          this.dedupeQueue();
          added = res.freshTracks.length;
        }

        if (added === 0) added = await this.rescueWave(station);
      } catch (error) {
        log.warn("extendWave failed", error);
      } finally {
        this.fetchingMore = false;
      }
      return added;
    },

    async prev() {
      if (this.progress > 3) {
        const driver = getAudioDriver();
        void driver.seek(0);
        return;
      }
      if (this.hasPrev) {
        this.index -= 1;
        await this.loadCurrent();
      }
    },

    seek(seconds: number) {
      const limit = this.duration > 0 ? this.duration : seconds;
      const target = Math.max(0, Math.min(seconds, limit));
      this.progress = target;
      lastProgress = target;
      seekingTarget = target;
      seekingUntil = Date.now() + 2500;
      const driver = getAudioDriver();
      void driver.seek(target);
      updatePositionState(this.duration, target, this.playbackRate);
      lastMediaSync = Date.now();
    },

    setVolume(v: number) {
      this.volume = v;
      this.muted = v === 0;
      const driver = getAudioDriver();
      void driver.setVolume(this.muted ? 0 : v);
      this.persist();
    },

    toggleMute() {
      this.muted = !this.muted;
      const driver = getAudioDriver();
      void driver.setVolume(this.muted ? 0 : this.volume);
      this.persist();
    },

    moveNext(index: number) {
      if (index <= this.index + 1 || index >= this.queue.length) return;
      const [track] = this.queue.splice(index, 1);
      this.playNext(track);
    },

    playNext(track: Track) {
      if (!this.queue.length) {
        void this.playQueue([track], 0);
        return;
      }
      this.queue.splice(this.index + 1, 0, track);
      this.sourceQueue = [...this.queue];
      this.persistSession();
      void this.prefetchNext();
      Notify.create({ message: "Играет следующим" });
    },

    enqueue(track: Track) {
      if (!this.queue.length) {
        void this.playQueue([track], 0);
        return;
      }
      this.queue.push(track);
      this.sourceQueue = [...this.queue];
      this.persistSession();
      void this.prefetchNext();
      Notify.create({ message: "Добавил в конец очереди" });
    },

    jumpTo(index: number) {
      if (index >= 0 && index < this.queue.length) {
        this.index = index;
        void this.loadCurrent();
      }
    },

    removeFromQueue(index: number) {
      const res = removeFromQueueHelper(this.queue, this.index, index);
      this.queue = res.queue;
      this.sourceQueue = [...this.queue];
      this.index = res.newIndex;
      if (this.queue.length === 0) {
        this.clearQueue();
        return;
      }
      this.persistSession();
      if (res.shouldReload) void this.loadCurrent();
      else void this.prefetchNext();
    },

    clearQueue() {
      this.reportPlayAudioTelemetry(false);
      this.queue = [];
      this.sourceQueue = [];
      this.index = -1;
      this.current = null;
      this.isPlaying = false;
      const driver = getAudioDriver();
      void driver.pause();
    },

    async waveByTrack(track: Track) {
      await this.startWave(`track:${track.id}`, `Волна: «${track.title}»`);
      Notify.create({ message: `Запущена волна по треку «${track.title}»` });
    },

    async waveByArtist(artist: { id: string; name: string }) {
      await this.startWave(`artist:${artist.id}`, `Волна: ${artist.name}`);
      Notify.create({ message: `Запущена волна по артисту «${artist.name}»` });
    },

    async waveByAlbum(album: { id: string; title: string }) {
      await this.startWave(`album:${album.id}`, `Волна: «${album.title}»`);
      Notify.create({ message: `Запущена волна по альбому «${album.title}»` });
    },

    async waveByPlaylist(playlist: { kind: number; title: string; owner_uid?: number | null }) {
      const uid = playlist.owner_uid ?? 0;
      const seed = uid > 0 ? `playlist:${uid}:${playlist.kind}` : `playlist:${playlist.kind}`;
      await this.startWave(seed, `Волна: «${playlist.title}»`);
      Notify.create({ message: `Запущена волна по плейлисту «${playlist.title}»` });
    },

    async like() {
      if (!this.current) return;
      const track = this.current;
      if (track.id.startsWith("local:")) return;
      const wasLiked = useLibraryStore().liked(track.id);
      await useLibraryStore().toggleLike(track);
      if (this.isWave) {
        const trackId = track.album_id
          ? `${track.id}:${track.album_id}`
          : track.id;
        void api
          .sendFeedback({
            type: wasLiked ? "unlike" : "like",
            track_id: trackId,
            session_id: this.waveSessionId,
            batch_id: this.waveBatchId,
            station_id: this.stationId ?? undefined,
          })
          .catch(() => undefined);
      }
    },

    async dislike() {
      if (!this.current) return;
      const track = this.current;
      await useLibraryStore().dislike(track);
      if (this.isWave) {
        const trackId = track.album_id
          ? `${track.id}:${track.album_id}`
          : track.id;
        await api
          .sendFeedback({
            type: "dislike",
            track_id: trackId,
            session_id: this.waveSessionId,
            batch_id: this.waveBatchId,
            station_id: this.stationId ?? undefined,
            total_played_seconds: this.progress,
          })
          .catch(() => undefined);
      }
      await this.next(false, true);
    },
  },
});
