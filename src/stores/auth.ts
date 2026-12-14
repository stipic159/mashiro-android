import { defineStore } from "pinia";
import { Notify } from "quasar";
import { api, getToken, setToken } from "@/api/client";
import type { Profile } from "@/api/types";

const PROFILE_KEY = "mashiro.lastProfile";

function remember(profile: Profile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch { /* Playback is still available when storage is full. */ }
}

interface AuthState {
  token: string | null;
  profile: Profile | null;
  loading: boolean;
  error: string | null;
}

export const useAuthStore = defineStore("auth", {
  state: (): AuthState => ({
    token: null,
    profile: null,
    loading: false,
    error: null,
  }),

  getters: {
    isAuthenticated: (state) => Boolean(state.token && state.profile),
  },

  actions: {
    restore() {
      this.token = getToken();
      if (this.token) {
        try {
          this.profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
        } catch {
          localStorage.removeItem(PROFILE_KEY);
        }
      }
    },

    async login(token: string): Promise<boolean> {
      this.loading = true;
      this.error = null;
      const clean = token.trim();
      try {
        this.profile = await api.login(clean);
        await setToken(clean).catch(() => {
          Notify.create({ message: "Не удалось сохранить вход. После перезапуска потребуется войти снова." });
        });
        remember(this.profile);
        this.token = clean;
        return true;
      } catch (e) {
        this.error = e instanceof Error ? e.message : "Ошибка авторизации";
        return false;
      } finally {
        this.loading = false;
      }
    },

    async fetchProfile(): Promise<void> {
      const token = this.token ?? getToken();
      if (!token) return;
      try {
        const profile = await api.login(token);
        if (getToken() !== token) return;
        this.profile = profile;
        remember(profile);
        this.error = null;
        this.token = token;
      } catch (e) {
        if (getToken() !== token) return;
        this.error = e instanceof Error ? e.message : "Ошибка";
        if (this.error === "Невалидный токен Яндекс Музыки") this.logout();
      }
    },

    async logout() {
      const clear = setToken(null);
      void api.logout().catch(() => undefined);
      localStorage.removeItem(PROFILE_KEY);
      this.token = null;
      this.profile = null;
      await clear.catch(() => Notify.create({ message: "Не удалось удалить сохранённый вход. Очистите данные приложения перед передачей телефона." }));
    },
  },
});
