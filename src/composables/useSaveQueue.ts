import { ref } from "vue";
import { usePlayerStore } from "@/stores/player";
import { api } from "@/api/client";
import { Notify } from "quasar";
import { askText } from "@/lib/dialogs";
import { useLibraryStore } from "@/stores/library";

export function useSaveQueue() {
  const player = usePlayerStore();
  const library = useLibraryStore();
  const saving = ref(false);

  async function savePlaylist() {
    const entries = new Map<string, string>();
    for (const { id, album_id } of player.queue) {
      if (id && !id.startsWith("local:") && !entries.has(id)) entries.set(id, album_id || id);
    }
    if (!entries.size) {
      Notify.create({ message: "В очереди нет треков из каталога" });
      return;
    }
    saving.value = true;
    try {
      const title = await askText({ title: "Сохранить треки из каталога (" + entries.size + ")", placeholder: "Название плейлиста", okLabel: "Создать" });
      if (!title) return;
      const created = await library.createPlaylist(title);
      if (!created) return;
      await api.playlistAddTracks(created.kind, [...entries]);
      await library.init();
      Notify.create({ message: "Очередь сохранена" });
    } catch {
      Notify.create({ type: "negative", message: "Не удалось подтвердить добавление треков. Проверьте плейлист в коллекции." });
    } finally {
      saving.value = false;
    }
  }
  return { saving, savePlaylist };
}
