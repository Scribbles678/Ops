<!-- The sign-in pages' frame: the logo, the app's name, and a white box for the form. -->
<template>
  <main class="flex min-h-screen items-center justify-center bg-[#2E4AED] px-4 py-8">
    <div class="w-full max-w-md">
      <div class="mb-6 text-center">
        <img src="/abbott_full_logo.png" alt="Abbott" class="mx-auto mb-4 h-auto max-h-14 object-contain" />
        <h1 class="text-2xl font-bold text-white sm:text-3xl">{{ APP_NAME }}</h1>
        <p class="mt-1 text-sm text-white sm:text-base">{{ APP_TAGLINE }}</p>
      </div>
      <div class="rounded-xl bg-white p-6 shadow-xl sm:p-8">
        <h2 class="mb-4 text-lg font-semibold text-gray-900">{{ title }}</h2>
        <slot />
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { APP_NAME, APP_TAGLINE } from '~/utils/appName'

defineProps<{ title: string }>()
</script>
