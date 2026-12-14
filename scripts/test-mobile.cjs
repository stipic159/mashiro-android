const { chromium, devices } = require("playwright-core");
const path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const root = path.resolve(process.argv[2] || "dist/spa");
async function check(online) {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    headless: true,
  });
  const page = await browser.newPage({
    ...devices["Pixel 7"],
    deviceScaleFactor: 1,
    viewport: { width: 375, height: 760 },
  });
  const errors = [];
  page.on("pageerror", (err) => {
    errors.push(err.message);
    console.log("error", err.message.slice(0, 200));
  });
  page.setDefaultTimeout(7000);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.abort();
    let file = path.join(
      root,
      url.pathname === "/" ? "/index.html" : url.pathname,
    );
    if (!file.startsWith(root) || !fs.existsSync(file)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript((online) => {
    Object.defineProperty(navigator, "onLine", { get: () => online });
    localStorage.setItem("mashiro.token", "test");
    window.calls = [];
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      convertFileSrc: (s) => "asset:" + s,
      invoke: async (cmd, p) => {
        window.calls.push(cmd);
        if (cmd === "account_secret") {
          if (p.value) window.migrated = p.value;
          return {};
        }
        if (cmd === "auth_login")
          return { uid: 123, login: "tester", display_name: "Тест" };
        if (cmd === "get_playlists")
          return [{ kind: 1, title: "Вечер", owner_uid: 123, track_count: 1 }];
        if (cmd === "get_stream")
          return {
            url: "https://localhost/test.mp3",
            codec: "mp3",
            bitrate: 320,
          };
        if (cmd === "search_tracks")
          return {
            artists: [],
            albums: [],
            tracks: [
              {
                id: "333",
                title: "Ветер",
                album_id: "88",
                duration_ms: 230000,
                artists: [{ id: "15", name: "Певец" }],
                available: true,
              },
            ],
          };
        if (online && cmd === "find_local_track") return null;
        if (cmd === "audio_folders") {
          if (p.add) window.linked = true;
          if (p.remove) window.linked = false;
          return window.linked
            ? {
                skipped: 0,
                files: [
                  {
                    uri: "content://test/song",
                    name: "Артист - Маяк.mp3",
                    id: "local:tree:123",
                  },
                ],
                folders: [{ name: "Музыка", uri: "content://test" }],
              }
            : { files: [], folders: [], skipped: 0 };
        }
        if (cmd === "media_play") window.lastUrl = p.payload.streamUrl;
        if (cmd === "local_library")
          return ["Первый - Небо [123].mp3", "Тест - Земля [321].flac"];
        if (cmd === "find_local_track") return "/data/Music/Небо [123].mp3";
        if (cmd === "is_sync_server_running") return false;
        if (cmd === "media_get_status")
          return { positionMs: 2000, durationMs: 60000, isPlaying: true };
        if (cmd.startsWith("media_") || cmd.startsWith("plugin:")) return null;
        return [];
      },
    };
  }, online);
  try {
    await page.goto("http://localhost/");
    if (online) {
      await page.locator(".home-content").waitFor();

      await page.locator(".nav-tab").nth(2).click();
      const input = page.locator(".suggest-wrap input");
      await input.fill("ветер");
      await input.press("Enter");
      await page.locator(".row-track").first().waitFor();

      await page.locator(".row-track").first().click();
      await page.locator(".mobile-mini-player").click();
      await page.getByLabel("Опции трека").click();
      await page.locator(".sheet-content").waitFor();

      await page.getByText("Мои плейлисты", { exact: true }).click();
      await page.locator(".sheet-item").filter({ hasText: "Вечер" }).waitFor();
      await page.getByText("Назад к треку", { exact: false }).click();
      await page.getByText("Поделиться треком", { exact: true }).click();
      await page.locator(".share-sheet").waitFor();
      await page.getByText("Отправить ссылку Яндекс Музыки").click();
      assert((await page.evaluate(() => window.calls)).includes("share_link"));
      assert(
        !(await page.evaluate(() => window.calls)).includes("share_track"),
      );
    } else {
      await page.locator(".song").first().waitFor();

      await page.getByText("Подключить папку", { exact: true }).click();
      await page.locator(".song").filter({ hasText: "Маяк" }).click();
      await page.waitForFunction(
        () => window.lastUrl === "content://test/song",
      );
      await page.getByText("Отключить", { exact: true }).click();
      await page
        .locator(".song")
        .filter({ hasText: "Маяк" })
        .waitFor({ state: "detached" });
      assert.equal(await page.locator(".song").count(), 2);
      assert.equal(
        await page.evaluate(() => localStorage.getItem("mashiro.token")),
        null,
      );
      assert(!(await page.evaluate(() => window.calls)).includes("auth_login"));
      await page.locator(".song").first().click();
      await page.waitForFunction(() => window.lastUrl.startsWith("/data/"));
      await page.locator(".mobile-mini-player").click();
      await page.locator(".mobile-fs-player").waitFor();

      await page.evaluate(() =>
        window.dispatchEvent(
          new CustomEvent("media-spectrum", {
            detail: { levels: Array(24).fill(70) },
          }),
        ),
      );
      await page.locator(".spectrum i").first().waitFor();
      await page.getByLabel("Звук, таймер и текст").click();
      await page.locator(".tools").waitFor();

      await page.getByText("1.25×").click();
      await page.getByText("+100").click();
      assert(
        (await page.evaluate(() => window.calls)).includes(
          "media_set_playback_rate",
        ),
      );
      await page.locator(".tools .icon-btn").click();
      await page.getByLabel("Свернуть плеер").click();
      await page.getByText("Поиск", { exact: true }).last().click();
      await page.locator(".suggest-wrap input").fill("небо");
      await page.locator(".quick-match").first().waitFor();

      await page.locator(".nav-tab").last().click();
      await page
        .locator(".settings-nav-item")
        .filter({ hasText: "Интерфейс" })
        .click();
      await page.locator(".mobile-slots").waitFor();

      await page.locator(".mobile-slots select").first().selectOption("/local");
      assert(
        (await page.locator(".nav-tab").nth(1).innerText()).includes(
          "На телефоне",
        ),
      );

      assert.equal(await page.evaluate(() => window.migrated), "test");
      await page
        .locator(".settings-nav-item")
        .filter({ hasText: "Плеер" })
        .first()
        .click();
      await page.locator(".control-row").first().waitFor();
      await page.locator(".control-row").first().getByLabel("Правее").click();
      assert(
        (await page.locator(".control-row").first().innerText()).includes(
          "Предыдущий",
        ),
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      online
        ? "PASS catalog, playlists and sharing"
        : "PASS offline launch, migration, folders, playback controls, search and settings",
    );
  } finally {
    await browser.close();
  }
}
check(false)
  .then(() => check(true))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
