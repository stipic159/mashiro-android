import { invoke } from "@tauri-apps/api/core";
import type { Track } from "@/api/types";

export function fromFile(name: string): Track {
  const stem = name.replace(/\.[^.]+$/, "").replace(/\s+\[[^\]]+\]$/, "");
  const split = stem.indexOf(" - ");
  return {
    id: "local:" + name,
    title: split > 0 ? stem.slice(split + 3) : stem,
    artists: split > 0 ? [{ id: "", name: stem.slice(0, split) }] : [],
    album_id: null, album_title: null, cover_url: null, duration_ms: null, available: true,
  };
}


interface FolderResult {
  files: { id: string; uri: string; name: string }[];
  folders: { uri: string; name: string }[];
  skipped: number;
}
let listing: Promise<FolderResult> | undefined;
export function audioFolders(add = false, remove?: string, refresh = false) {
  if (!listing || add || remove || refresh) {
    listing = invoke<FolderResult>("audio_folders", { add, remove: remove || null }).catch(e => {
      listing = undefined;
      throw e;
    });
  }
  return listing;
}
export async function folderAudio(id: string) {
  const listing = await audioFolders();
  return listing.files.find(file => file.id === id)?.uri || null;
}
export function folderTracks(data: FolderResult): Track[] {
  return data.files.map(file => ({ ...fromFile(file.name), id: file.id }));
}
