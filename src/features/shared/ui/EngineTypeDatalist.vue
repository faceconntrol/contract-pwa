<script setup lang="ts">
import { ENGINE_TYPE_LIST_ID, ENGINE_TYPES } from '@/features/shared/constants/engine-types'
</script>

<template>
  <datalist :id="ENGINE_TYPE_LIST_ID">
    <option v-for="item in ENGINE_TYPES" :key="item" :value="item" />
  </datalist>
</template>
