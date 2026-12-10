<script setup lang="ts">
import { ref } from 'vue'
import { hasStsData, type StsFields } from '@/features/shared/lib/parse-sts'

const emit = defineEmits<{
  recognized: [fields: StsFields]
}>()

const busy = ref(false)
const message = ref('')
const error = ref('')
const inputRef = ref<HTMLInputElement | null>(null)

function openPicker(): void {
  inputRef.value?.click()
}

async function onFilesSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (files.length === 0) return

  busy.value = true
  error.value = ''
  message.value = ''
  try {
    const { recognizeStsImages } = await import('@/features/shared/lib/recognize-sts')
    const fields = await recognizeStsImages(files)
    if (!hasStsData(fields)) {
      error.value = 'Не удалось прочитать СТС. Снимите бланк ближе, без бликов, и повторите.'
      return
    }
    emit('recognized', fields)
    message.value = 'Данные подставлены из СТС. Проверьте поля.'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Не удалось распознать СТС'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="sts-scan">
    <button type="button" class="ghost" :disabled="busy" @click="openPicker">
      {{ busy ? 'Распознаю СТС…' : 'Сканировать СТС' }}
    </button>
    <input
      ref="inputRef"
      class="sts-file"
      type="file"
      accept="image/*"
      multiple
      @change="onFilesSelected"
    />
    <span class="hint">
      Фото лицевой стороны. Для собственника и номера свидетельства добавьте оборот. Снимок на сервер не отправляется.
    </span>
    <p v-if="message" class="hint ok">{{ message }}</p>
    <p v-if="error" class="banner error">{{ error }}</p>
  </div>
</template>

<style scoped>
.sts-scan {
  display: grid;
  gap: 6px;
  min-width: 0;
  margin-bottom: 12px;
}

.sts-file {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}

.hint.ok {
  color: #0f6e56;
}
</style>
