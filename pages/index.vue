<!-- Home: the app's name, then every page this account may open, in groups. The bar above says where you're working. -->
<template>
  <main class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-[1120px] space-y-6 px-4 py-5 sm:px-6 sm:py-8">
      <header class="text-center sm:pb-2">
        <h1 class="text-2xl font-bold text-gray-900 sm:text-4xl">{{ APP_NAME }}</h1>
        <p class="mt-1 text-sm text-gray-600 sm:mt-2 sm:text-lg">{{ APP_TAGLINE }}</p>
      </header>
      <section v-for="g in groups" :key="g.title" :aria-labelledby="`home-${g.title}`">
        <h2 :id="`home-${g.title}`" class="mb-2.5 text-[15px] font-semibold text-gray-700">{{ g.title }}</h2>
        <div class="grid gap-2.5 sm:grid-cols-2 sm:gap-4 md:grid-cols-3">
          <NuxtLink
            v-for="c in g.cards"
            :key="c.to"
            :to="c.to"
            class="panel flex items-center gap-3 p-3 shadow-sm sm:min-h-[clamp(160px,19vh,300px)] sm:flex-col sm:justify-center sm:text-center hover:border-blue-400 hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:p-4"
          >
            <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full sm:h-16 sm:w-16" :class="c.color">
              <svg class="h-6 w-6 sm:h-9 sm:w-9" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="ICONS[c.icon]" /></svg>
            </span>
            <span class="min-w-0">
              <span class="block text-[15px] font-semibold text-gray-900 sm:text-lg">{{ c.name }}</span>
              <span class="block text-[13px] leading-snug text-gray-600 sm:text-sm">{{ c.note }}</span>
            </span>
          </NuxtLink>
        </div>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { APP_NAME, APP_TAGLINE } from '~/utils/appName'
import { toLocalISO } from '~/utils/localDate'
import { canUseSupplies, canSeeSupplies, canSeeSchedule, canSeeOutlook, canViewSiteMetrics, canLead } from '~/utils/roles'

useHead({ title: 'Home' })

const ICONS = {
  team: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z',
  schedule: 'M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01',
  create: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  pto: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z M12 11v4m0 0h-2m2 0h2',
  person: 'M16 7a4 4 0 11-8 0 4 4 0 018 0z M6 21v-1a5 5 0 015-5h1 M15 21v-4m3 4v-7m3 7v-2',
  outlook: 'M3 17l6-6 4 4 8-8M14 7h7v7',
  metrics: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  supplies: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  cart: 'M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z',
  settings: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z',
  display: 'M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'
}
interface Card { show: boolean; to: string; name: string; note: string; icon: keyof typeof ICONS; color: string }

const { user, viewOnly } = useAuth()

// Michael, Jan 1, 2027: not wanted on this page for now, but keep it. The page itself still
// works at /staffing-outlook; true brings the card back.
const SHOW_STAFFING_OUTLOOK = false

// Local calendar date, not UTC — from 7pm Central toISOString() already says tomorrow.
const today = toLocalISO(new Date())

// A card is called what its page is called, in as few words.
const groups = computed(() => {
  const u = user.value, lead = canLead(u)
  const all: { title: string; cards: Card[] }[] = [
    {
      title: 'Schedule',
      cards: [
        { show: canSeeSchedule(u), to: `/schedule/${today}`, name: 'Schedule', note: viewOnly.value ? "Any day's schedule, and its hours by job" : 'Any day: who is on what, attendance', icon: 'schedule', color: 'bg-green-100 text-green-800' },
        { show: lead, to: '/schedule/tomorrow', name: 'Create Schedule', note: 'Build or copy a day, and its targets', icon: 'create', color: 'bg-orange-100 text-orange-800' },
        { show: lead, to: '/pto-calendar', name: 'PTO Calendar', note: 'Time off, and requests to approve', icon: 'pto', color: 'bg-teal-100 text-teal-800' },
        { show: SHOW_STAFFING_OUTLOOK && canSeeOutlook(u), to: '/staffing-outlook', name: 'Staffing Outlook', note: 'Which days ahead are short', icon: 'outlook', color: 'bg-teal-100 text-teal-800' },
      ],
    },
    {
      title: viewOnly.value ? 'Account' : 'Team',
      cards: [
        { show: lead, to: '/details', name: 'Team Setup', note: 'People, training, jobs and shifts', icon: 'team', color: 'bg-blue-100 text-blue-800' },
        { show: lead, to: '/employee-overview', name: 'Employee Overview', note: 'Hours, skills, attendance and notes', icon: 'person', color: 'bg-indigo-100 text-indigo-800' },
        { show: true, to: '/settings', name: viewOnly.value ? 'My account' : 'Settings', note: viewOnly.value ? 'Your details and password' : 'Your account, request rules and users', icon: 'settings', color: 'bg-gray-200 text-gray-800' },
      ],
    },
    {
      title: 'Site',
      cards: [
        { show: canViewSiteMetrics(u), to: '/site-metrics', name: 'Site Metrics', note: 'Staffing, absence, turnover and leave', icon: 'metrics', color: 'bg-cyan-100 text-cyan-800' },
        { show: canSeeSupplies(u), to: '/supplies', name: 'Supplies', note: 'Stock, weekly counts and orders', icon: 'supplies', color: 'bg-violet-100 text-violet-800' },
        // Team Leads ask the Supplies Coordinator for things; supervisors ask from the Supplies page.
        { show: lead && !canUseSupplies(u), to: '/purchase-requests', name: 'Purchase requests', note: "Ask for supplies, and see what's coming in", icon: 'cart', color: 'bg-violet-100 text-violet-800' },
        { show: lead, to: '/display', name: 'Display board', note: "Today's schedule, for the TV or wall iPad", icon: 'display', color: 'bg-slate-200 text-slate-800' },
      ],
    },
  ]
  return all.map((g) => ({ ...g, cards: g.cards.filter((c) => c.show) })).filter((g) => g.cards.length)
    // View only: what they came for first, their account last.
    .sort((a, b) => Number(a.title === 'Account') - Number(b.title === 'Account'))
})
</script>
