<!-- Supplies → Supplies (docs/SUPPLIES.md): where every supply stands, how each is set up, and who sells them. -->
<template>
  <section aria-label="Supplies">
    <UiSegments v-model="view" class="mb-3" :options="VIEWS" label="View" />
    <SuppliesStatusList v-if="view === 'stock'" ref="shown" v-model="filters" />
    <SuppliesSetupList v-else-if="view === 'setup'" ref="shown" v-model="filters" :site-name="siteName" @vendors="view = 'vendors'" />
    <SuppliesVendorsTab v-else ref="shown" />
  </section>
</template>

<script setup lang="ts">
import type { ListFilters } from '~/components/supplies/ListFilters.vue'

/** siteName: for the download's file name. */
defineProps<{ siteName?: string }>()

const VIEWS = [{ key: 'stock', label: 'Stock' }, { key: 'setup', label: 'Setup' }, { key: 'vendors', label: 'Vendors' }]
const route = useRoute()
const router = useRouter()
const fromAddress = () => VIEWS.find((v) => v.key === route.query.view)?.key ?? 'stock'
const view = ref(fromAddress())
watch(view, (key) => { if (key !== fromAddress()) router.replace({ query: { ...route.query, view: key } }) })
// Another tab's ?view= isn't ours: this one stays mounted behind it.
watch(() => [route.query.tab, route.query.view], () => { if (route.query.tab === 'supplies') view.value = fromAddress() })

const filters = ref<ListFilters>({ find: '', vendor: '', status: '', category: '', sort: 'urgent' })
const shown = ref<{ load: () => Promise<void> } | null>(null)
defineExpose({ load: () => shown.value?.load() })
</script>
