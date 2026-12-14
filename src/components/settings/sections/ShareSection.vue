<template>
  <section class="settings-group">
    <div class="settings-group-head">
      <h2>Публикация треков</h2>
      <p>Публикация MP3 создаёт общедоступную ссылку. Аудио отправляется только по кнопке загрузки в меню трека. Для обычной ссылки Яндекс Музыки ключ не нужен.</p>
    </div>
    <q-input v-model="server" label="Адрес Mashiro Share" :disable="busy" @update:model-value="token = ''" />
    <q-input v-model="token" label="Ключ сервера" type="password" :disable="busy" />
    <div class="row q-gutter-sm q-mt-md">
      <button class="btn-solid" :disabled="busy" @click="save">Сохранить</button>
      <button class="btn" :disabled="busy" @click="token = ''; save()">Удалить ключ</button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Notify } from "quasar";
import { readPublisher, savePublisher, defaultServer } from "@/lib/share";
const server = ref(defaultServer);
const token = ref("");
const busy = ref(true);
onMounted(async () => {
  try {
    const saved = await readPublisher();
    server.value = saved.server;
    token.value = saved.token;
  } catch {
    Notify.create({ message: "Не удалось прочитать параметры публикации" });
  } finally { busy.value = false; }
});
async function save() {
  busy.value = true;
  try {
    await savePublisher(server.value, token.value);
    Notify.create({ message: "Настройки публикации сохранены" });
  } catch {
    Notify.create({ message: "Проверьте HTTPS-адрес и доступ к хранилищу" });
  } finally { busy.value = false; }
}
</script>
