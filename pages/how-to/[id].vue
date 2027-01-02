<!-- One how-to guide. An address that isn't one, or one this account has no use for, goes to the list. -->
<template>
  <div class="min-h-screen bg-gray-50">
    <div v-if="guide" class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader :title="guide.title" :back="{ to: '/how-to', label: 'How-to guides' }">
        <template v-if="guide.page" #side><NuxtLink :to="guide.page.to" class="btn-line shrink-0">Open {{ guide.page.name }}</NuxtLink></template>
      </UiPageHeader>
      <HowToPlayer :id="guide.id" :key="guide.id" :steps="guide.steps" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { guidesFor } from '~/utils/howToGuides'

const { user } = useAuth()
const route = useRoute()
const guide = computed(() => guidesFor(user.value).flatMap((g) => g.guides).find((g) => g.id === route.params.id))
useHead({ title: () => guide.value?.title ?? 'How-to guides' })
if (!guide.value) navigateTo('/how-to', { replace: true })
</script>
