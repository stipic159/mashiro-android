import { defineBoot } from "#q-app/wrappers";
import { Notify } from "quasar";
import { useGeniusStore } from "@/stores/genius";
import { restoreToken, getToken } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { useLibraryStore } from "@/stores/library";

export default defineBoot(async ({ router }) => {
  const auth = useAuthStore();
  await Promise.all([
    restoreToken().catch(() => Notify.create({ message: "Не удалось восстановить вход из хранилища Android" })),
    useGeniusStore().restoreSecret().catch(() => Notify.create({ message: "Не удалось прочитать настройки Genius" })),
  ]);
  auth.restore();
  let offline = !navigator.onLine;
  let checking = false;
  let delay = 3000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function connect() {
    if (checking || !getToken() || !navigator.onLine) return;
    clearTimeout(timer);
    checking = true;
    try {
      await auth.fetchProfile();
      if (!getToken()) {
        if (router.currentRoute.value.matched.length) void router.replace("/login");
        return;
      }
      const recovered = offline && !auth.error;
      offline = Boolean(auth.error) || !navigator.onLine;
      if (recovered && !offline) void useLibraryStore().init();
    } finally {
      checking = false;
      if (offline && getToken() && navigator.onLine) {
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 60000);
      } else delay = 3000;
    }
  }

  window.addEventListener("offline", () => { offline = true; });
  window.addEventListener("online", connect);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && offline) void connect();
  });
  if (getToken() && !offline) {
    await Promise.race([connect(), new Promise(resolve => setTimeout(resolve, 3000))]);
    if (checking) offline = true;
  }
  let first = true;
  router.beforeEach((to) => {
    const initial = first;
    first = false;
    if (initial && offline && getToken() && to.path !== "/local") return "/local";
    if (offline && to.path === "/" && navigator.onLine) return connect();
  });
});
