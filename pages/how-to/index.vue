<!-- How-to guides: short guides to what this account can do, opened from your name in the side menu. docs/HOW-TO-GUIDES.md. -->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader title="How-to guides" subtitle="Pick what you want to do." />
      <div class="gap-6 lg:columns-2">
        <section v-for="g in groups" :key="g.title" class="mb-6 break-inside-avoid" :aria-label="g.title">
          <h2 class="mb-2 text-base font-semibold text-gray-900">{{ g.title }}</h2>
          <ul class="panel divide-y divide-gray-200 overflow-hidden">
            <li v-for="guide in g.guides" :key="guide.id">
              <NuxtLink :to="`/how-to/${guide.id}`" class="flex min-h-[48px] items-center gap-3 px-4 py-2 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
                <span class="min-w-0 flex-1 text-[15px] font-medium text-gray-900">{{ guide.title }}</span>
                <span class="shrink-0 text-[13px] text-gray-600">{{ guide.steps.length }} steps</span>
                <svg class="h-4 w-4 shrink-0 fill-none stroke-gray-600 stroke-2" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
              </NuxtLink>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { guidesFor } from '~/utils/howToGuides'

useHead({ title: 'How-to guides' })
const { user } = useAuth()
const groups = computed(() => guidesFor(user.value))
</script>
