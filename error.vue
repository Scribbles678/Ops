<!-- A page that isn't there, or a fault that stopped the whole page. Nuxt shows this instead of it. -->
<template>
  <main class="flex min-h-screen items-center justify-center bg-gray-50 px-4">
    <div class="panel w-full max-w-md p-6 text-center">
      <h1 class="text-xl font-bold text-gray-900">{{ missing ? "This page isn't here" : 'Something went wrong' }}</h1>
      <p class="mt-2 text-sm text-gray-700">{{ missing ? 'The address may be old or mistyped.' : 'Try again. If it keeps happening, tell your supervisor what you were doing.' }}</p>
      <div class="mt-5 flex flex-wrap justify-center gap-2">
        <button v-if="!missing" type="button" class="btn-line" @click="again">Try again</button>
        <button type="button" class="btn-main" @click="clearError({ redirect: '/' })">Home</button>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const missing = computed(() => props.error?.statusCode === 404)
useHead({ title: () => (missing.value ? 'Page not found' : 'Something went wrong') })
const again = () => window.location.reload()
</script>
