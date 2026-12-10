<script setup lang="ts">
import { ENGINE_TYPE_LIST_ID } from '@/features/shared/constants/engine-types'

defineProps<{
  modelValue: string
}>()

defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <input
    :value="modelValue"
    type="text"
    autocomplete="off"
    :list="ENGINE_TYPE_LIST_ID"
    placeholder="Выберите или введите"
    @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
  />
</template>
