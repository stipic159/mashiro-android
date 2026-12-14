import { invoke } from "@tauri-apps/api/core";
import type {
  AiArtistResult,
  AiTrackResult,
  AlbumBrief,
  AlbumPage,
  ArtistPage,
  Clip,
  ClipStream,
  ConcertBrief,
  ConcertLocation,
  ConcertPage,
  FeedbackPayload,
  GeniusArtist,
  GeniusHit,
  GeniusPersonHit,
  GeniusSong,
  LrcLyrics,
  Lyrics,
  NeuroItem,
  NeuroStream,
  Playlist,
  PlaylistMembership,
  PlayAudioPayload,
  Quality,
  Profile,
  SearchResult,
  Station,
  StationInfo,
  Stream,
  Track,
  TrackInfo,
  Trailer,
  WaveLast,
  WaveResponse,
  WheelItem,
} from "./types";

import { folderAudio } from "@/lib/localMusic";

const TOKEN_KEY = "mashiro.token";

const ENV_TOKEN =
  (import.meta.env.VITE_YM_TOKEN as string | undefined)?.trim() || null;

let sessionToken: string | null = null;
export function getToken(): string | null {
  return sessionToken;
}

export async function accountSecret(name: "music" | "genius" | "share", value?: string) {
  const result = await invoke<{ value?: string }>("account_secret", { name, value: value ?? null });
  return result.value || "";
}

export async function restoreToken() {
  const legacy = localStorage.getItem(TOKEN_KEY);
  sessionToken = legacy || ENV_TOKEN;
  const stored = await accountSecret("music");
  if (stored) sessionToken = stored;
  else if (legacy) await accountSecret("music", legacy);
  localStorage.removeItem(TOKEN_KEY);
}

export async function setToken(token: string | null) {
  sessionToken = token;
  localStorage.removeItem(TOKEN_KEY);
  await accountSecret("music", token || "");
}

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

async function call<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw new ApiError(typeof e === "string" ? e : "Ошибка вызова ядра");
  }
}

export const api = {
  shareLink: (url: string) => call<void>("share_link", { url }),
  shareTrack: (input: {
    id: string; title: string; artist: string; album: string; cover: string;
    duration: number; source: string; server: string; token: string;
  }) => call<string>("share_track", input),
  login: (token: string) => call<Profile>("auth_login", { token }),
  me: () => call<Profile>("auth_me"),
  logout: () => call<void>("auth_logout"),

  wave: (opts?: {
    station?: string;
    sessionId?: string;
    queue?: string[];
    seeds?: string[];
    trackToStartFrom?: string;
  }) => {
    const args: Record<string, unknown> = {};
    if (opts?.station) args.station = opts.station;
    if (opts?.sessionId) args.session = opts.sessionId;
    if (opts?.queue?.length) args.queue = opts.queue;
    if (opts?.seeds?.length) args.seeds = opts.seeds;
    if (opts?.trackToStartFrom) args.track_to_start_from = opts.trackToStartFrom;
    return call<WaveResponse>("get_wave", args);
  },

  playAudio: (payload: PlayAudioPayload) =>
    call<boolean>("play_audio", { payload }),

  getMusicHistory: (count = 50) =>
    call<unknown>("get_music_history", { count }),

  getWaveLast: () => call<WaveLast | null>("get_wave_last"),

  waveLastReset: () => call<boolean>("wave_last_reset"),

  getWaveSettings: (seeds?: string) =>
    call<unknown>("get_wave_settings", { seeds: seeds || null }),

  wheel: () => call<WheelItem[]>("get_wheel"),

  artist: (id: string) => call<ArtistPage>("get_artist", { id }),

  artistTracks: (id: string) => call<Track[]>("get_artist_tracks", { id }),

  artistConcerts: (id: string) =>
    call<ConcertBrief[]>("get_artist_concerts", { id }),

  concertsFeed: (locations?: number[] | null) =>
    call<ConcertBrief[]>("get_concerts_feed", {
      locations: locations && locations.length ? locations : null,
    }),

  concertLocations: () => call<ConcertLocation[]>("get_concert_locations"),

  concert: (id: string, artistId?: string | null) =>
    call<ConcertPage>("get_concert", { id, artist_id: artistId ?? null }),

  artistClips: (artistId: string) =>
    call<Clip[]>("get_artist_clips", { id: artistId }),

  clip: (clipId: string) => call<Clip>("get_clip", { id: clipId }),

  clipStream: (clipId: string, embedUrl?: string | null) =>
    call<ClipStream>("get_clip_stream", {
      id: clipId,
      embed_url: embedUrl ?? null,
    }),

  aiCheckArtists: (ids: string[]) =>
    call<AiArtistResult[]>("ai_check_artists", { ids }),

  aiCheckTracks: (ids: string[]) =>
    call<AiTrackResult[]>("ai_check_tracks", { ids }),

  album: (id: string) => call<AlbumPage>("get_album", { id }),

  newReleases: () => call<AlbumBrief[]>("get_new_releases"),

  neuroItems: () => call<NeuroItem[]>("get_neuro_items"),

  neuroStream: (station: string) =>
    call<NeuroStream>("get_neuro_stream", { station }),

  trailer: (kind: string, id: string, uid: number | null = null) =>
    call<Trailer>("get_trailer", { kind, id, uid }),

  searchLine: (query: string) => call<import("./types").LyricLineHit[]>("search_lyric_line", { query }),
  playlistAddTracks: (kind: number, tracks: [string, string][]) =>
    call<boolean>("playlist_add_tracks", { kind, tracks }),

  search: (text: string) => call<SearchResult>("search_tracks", { text }),

  likedTracks: () => call<Track[]>("get_liked_tracks"),

  likedIds: () => call<string[]>("get_liked_ids"),

  dislikedIds: () => call<string[]>("get_disliked_ids"),

  setLike: (id: string, remove: boolean) =>
    call<boolean>("set_like", { id, remove }),

  setDislike: (id: string, remove: boolean) =>
    call<boolean>("set_dislike", { id, remove }),

  playlistAdd: (kind: number | string, id: string, album: string, at = 0) =>
    call<boolean>("playlist_add_track", { kind: Number(kind), id, album, at }),

  playlistRemove: (
    kind: number | string,
    id: string,
    album: string,
    at: number,
  ) =>
    call<boolean>("playlist_remove_track", {
      kind: Number(kind),
      id,
      album,
      at,
    }),

  playlistMove: (kind: number, expected: string[], from: number, to: number) =>
    call<boolean>("playlist_move_track", { kind, expected, from, to }),

  download: (
    id: string,
    name: string,
    quality: Quality = "lossless",
    dir?: string | null,
  ) => call<string>("download_track", { id, name, quality, dir: dir || null }),

  defaultDownloadDir: () => call<string>("default_download_dir"),

  downloadImage: (url: string, name: string) =>
    call<string>("download_image", { url, name }),

  findLocalTrack: (id: string, dir?: string | null) =>
    id.startsWith("local:tree:") ? folderAudio(id) : call<string | null>("find_local_track", { id, dir: dir || null }),

  getDownloadedTrackIds: (dir?: string | null) =>
    call<string[]>("get_downloaded_track_ids", { dir: dir || null }),

  importLocalTrack: (
    id: string,
    name: string,
    data: { bytes?: number[] | Uint8Array; base64Data?: string },
    dir?: string | null,
  ) =>
    call<string>("import_local_track", {
      id,
      name,
      bytes: data.bytes ? Array.from(data.bytes) : null,
      base64Data: data.base64Data || null,
      dir: dir || null,
    }),

  removeLocalTrack: (id: string, dir?: string | null) =>
    call<boolean>("remove_local_track", { id, dir: dir || null }),

  importAudio: (dir?: string) => call<void>("import_audio", { dir: dir || null }),
  localLibrary: (dir?: string) => call<string[]>("local_library", { dir: dir || null }),
  startSyncServer: (dir?: string) => call<string>("start_sync_server", { dir: dir || null }),
  stopSyncServer: () => call<void>("stop_sync_server"),
  isSyncServerRunning: () => call<boolean>("is_sync_server_running"),

  downloadsInfo: (dir?: string | null) =>
    call<[number, number]>("downloads_info", { dir: dir || null }),

  stations: () => call<Station[]>("get_stations"),

  stationInfo: (station?: string) =>
    call<StationInfo>("station_info", { station: station || null }),

  setStationSettings: (payload: {
    station: string;
    language?: string | null;
    moodEnergy?: string | null;
    diversity?: string | null;
  }) => call<{ ok: boolean }>("set_station_settings", { payload }),

  sendFeedback: (payload: FeedbackPayload) =>
    call<{ ok: boolean }>("wave_feedback", {
      payload: {
        timestamp: payload.timestamp ?? new Date().toISOString(),
        ...payload,
      },
    }),

  searchSuggest: (text: string) => call<string[]>("search_suggest", { text }),

  similarTracks: (id: string) => call<Track[]>("get_similar_tracks", { id }),

  playlistRecommendations: (kind: number | string) =>
    call<Track[]>("playlist_recommendations", { kind: Number(kind) }),

  playlists: () => call<Playlist[]>("get_playlists"),

  playlistCreate: (title: string, isPublic = false) =>
    call<Playlist>("playlist_create", { title, public: isPublic }),

  playlistRename: (kind: number | string, title: string) =>
    call<boolean>("playlist_rename", { kind: Number(kind), title }),

  playlistSetVisibility: (kind: number | string, isPublic: boolean) =>
    call<boolean>("playlist_set_visibility", {
      kind: Number(kind),
      public: isPublic,
    }),

  playlistDelete: (kind: number | string) =>
    call<boolean>("playlist_delete", { kind: Number(kind) }),

  playlistClear: (kind: number | string) =>
    call<number>("playlist_clear", { kind: Number(kind) }),

  playlistTracks: (kind: number | string) =>
    call<Track[]>("get_playlist_tracks", { kind: Number(kind) }),

  playlistMemberships: (kinds: number[]) =>
    call<PlaylistMembership[]>("playlist_memberships", { kinds }),

  track: (id: string) => call<Track>("get_track", { id }),

  trackInfo: (id: string) => call<TrackInfo>("get_track_info", { id }),

  stream: (id: string, quality: Quality | "smart_preview" = "lossless") =>
    call<Stream>("get_stream", { id, quality }),

  prefetchStream: (url: string) => call<void>("prefetch_stream", { url }),

  clearStreamCache: () => call<void>("clear_stream_cache"),

  lyrics: (id: string) => call<Lyrics>("get_lyrics", { id }),

  translateLines: (target: string, lines: string[]) =>
    call<string[]>("translate_lines", { target, lines }),

  exportTextFile: (name: string, content: string, dir?: string | null) =>
    call<string>("export_text_file", { name, content, dir: dir || null }),

  readTextFile: (path: string) => call<string>("read_text_file", { path }),

  openExternal: (url: string) => call<void>("open_external", { url }),

  geniusCheck: (token: string) => call<string>("genius_check", { token }),

  geniusSearch: (token: string, query: string) =>
    call<GeniusHit[]>("genius_search", { token, query }),

  geniusSong: (token: string, id: number) =>
    call<GeniusSong>("genius_song", { token, id }),

  geniusLookup: (token: string, title: string, artist: string, force = false) =>
    call<GeniusSong | null>("genius_lookup", { token, title, artist, force }),

  geniusArtist: (token: string, id: number, force = false) =>
    call<GeniusArtist>("genius_artist", { token, id, force }),

  geniusSearchPeople: (token: string, query: string) =>
    call<GeniusPersonHit[]>("genius_search_people", { token, query }),

  geniusClearCache: () => call<void>("genius_clear_cache"),

  lrclibLookup: (args: {
    title: string;
    artist: string;
    album?: string | null;
    duration?: number | null;
    force?: boolean;
  }) => call<LrcLyrics | null>("lrclib_lookup", args),

  lrclibClearCache: () => call<void>("lrclib_clear_cache"),
};
