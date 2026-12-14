import { shallowRef } from "vue";
import { Notify } from "quasar";
import type { Track } from "@/api/types";
import { accountSecret, api } from "@/api/client";

export const sharing = shallowRef<Track | null>(null);
export function openShare(track: Track) {
  if (track.id.startsWith("local:")) {
    Notify.create({ message: "У локального файла нет ссылки на каталог" });
    return;
  }
  sharing.value = track;
}

export async function sendLink(url: string) {
  try {
    await api.shareLink(url);
  } catch {
    try {
      await navigator.clipboard.writeText(url);
      Notify.create({ message: "Ссылка скопирована" });
    } catch {
      Notify.create({ message: url, timeout: 8000 });
    }
  }
}

export const defaultServer = import.meta.env.VITE_SHARE_SERVER || "https://share.aevi.lol";

export function checkServer(value: string) {
  const url = new URL(value.trim());
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("Укажите HTTPS-адрес сервера");
  return url.href.replace(/\/+$/, "");
}

export async function readPublisher(): Promise<{ server: string; token: string }> {
  const raw = await accountSecret("share");
  if (raw) {
    const saved = JSON.parse(raw);
    return { server: checkServer(saved.server), token: String(saved.token || "") };
  }
  return { server: defaultServer, token: import.meta.env.VITE_SHARE_TOKEN || "" };
}

export async function savePublisher(server: string, token: string) {
  await accountSecret("share", JSON.stringify({ server: checkServer(server), token: token.trim() }));
}
