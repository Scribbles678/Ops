<!--
  The small ⓘ beside a Site Metrics tile or card title: UiHelpButton with that topic's
  rule and the period's own sums (utils/siteMetricsHelp.ts).
-->
<template>
  <UiHelpButton :title="help.title" :how="help.how" :numbers="numbers" />
</template>

<script setup lang="ts">
import type { SiteMetrics } from '~/utils/siteMetricsTypes'
import { SITE_METRICS_HELP, type HelpTopic } from '~/utils/siteMetricsHelp'

const props = defineProps<{ topic: HelpTopic; metrics: SiteMetrics }>()
const help = computed(() => SITE_METRICS_HELP[props.topic])
const numbers = computed(() => help.value.numbers?.(props.metrics) ?? [])
</script>
