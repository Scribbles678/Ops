<!-- Loading, or why it didn't load with Retry. The page shows its content itself once `state` is 'ready'. -->
<template>
  <p v-if="state === 'loading'" class="py-10 text-center text-sm text-gray-600" role="status">Loading…</p>
  <div v-else-if="state === 'error'" role="alert" class="form-error">
    <p>{{ message || "This didn't load." }}</p>
    <button type="button" class="btn-line mt-2" @click="emit('retry')">Try again</button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ state: 'loading' | 'error' | 'ready'; message?: string }>()
const emit = defineEmits<{ retry: [] }>()
</script>
