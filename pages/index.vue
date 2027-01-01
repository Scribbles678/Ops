<template>
  <div class="min-h-screen flex flex-col relative overflow-x-hidden overflow-y-auto bg-gray-50">
    <!-- The site you're working in (SitePill; a Super Admin changes site there) and
         Logout. In the page's flow on a phone, so they can't cover the title. -->
    <div class="flex items-center justify-end gap-2 px-4 pt-4 sm:absolute sm:right-4 sm:top-4 sm:z-10 sm:p-0">
      <SitePill />
      <button
        @click="handleLogout"
        class="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center"
      >
        <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
        </svg>
        Logout
      </button>
    </div>
    <div class="container mx-auto px-4 py-8 sm:py-10 flex-1 flex flex-col items-center justify-start">
      <!-- Header -->
      <div class="text-center mb-4 sm:mb-6 flex-shrink-0">
        <h1 class="text-2xl sm:text-3xl md:text-4xl font-bold text-gray-800 mb-2">
          Operations Staffing Planner
        </h1>
        <p class="text-sm sm:text-base md:text-lg text-gray-600">
          Distribution Center Schedule Management
        </p>
        <!-- For an account that works in more than one team (migration 027): every
             card below opens the team picked here. A Super Admin sees the current
             site's teams; the site pill above changes site. -->
        <TeamSwitcher variant="buttons" site-only class="mt-4 justify-center" />
      </div>

      <!-- Main Menu Buttons -->
      <div class="max-w-4xl w-full mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        <!-- Team Setup: employees, training, job functions, shifts, target hours -->
        <NuxtLink
          v-if="canLead(user)"
          to="/details"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-blue-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Team Setup</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              Employees, training, job functions, shifts, and target hours
            </p>
          </div>
        </NuxtLink>

        <!-- View/Edit Schedule Button -->
        <NuxtLink
          v-if="canSeeSchedule(user)"
          :to="`/schedule/${today}`"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-green-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">{{ viewOnly ? 'Schedule' : 'View/Edit Schedule' }}</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              {{ viewOnly ? 'Any day\'s schedule, and its hours by job' : "View and edit any schedule (today's, yesterday's, or archived)" }}
            </p>
          </div>
        </NuxtLink>

        <!-- The Schedule page's new look, on trial beside the old one (docs/SCHEDULE-PAGE.md). -->
        <NuxtLink
          v-if="canLead(user)"
          :to="`/schedule-new/${today}`"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-green-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-green-700" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 6h8M13 6h8M3 12h4M9 12h12M3 18h11M16 18h5" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Schedule, new look <UiBadge tone="info">Trying out</UiBadge></h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              The same schedule on a new page. What you save here is saved for real
            </p>
          </div>
        </NuxtLink>

        <!-- Make Tomorrow's Schedule Button -->
        <NuxtLink
          v-if="canLead(user)"
          to="/schedule/tomorrow"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-orange-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Create Schedule</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              Build or copy a day, targets and required assignments
            </p>
          </div>
        </NuxtLink>

        <!-- PTO Calendar Button -->
        <NuxtLink
          v-if="canLead(user)"
          to="/pto-calendar"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-teal-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-teal-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 11v4m0 0h-2m2 0h2" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">PTO Calendar</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              View time off and schedule change requests
            </p>
          </div>
        </NuxtLink>

        <!-- Employee Overview: one person's scheduled work, skills, attendance and
             (for admins) performance notes -->
        <NuxtLink
          v-if="canLead(user)"
          to="/employee-overview"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-indigo-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 21v-1a5 5 0 015-5h1" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 21v-4m3 4v-7m3 7v-2" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Employee Overview</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              One person's hours, skills, attendance, and review notes
            </p>
          </div>
        </NuxtLink>

        <!-- Staffing Outlook (docs/STAFFING-OUTLOOK.md): the days ahead that can't meet the
             Staffing Targets, and who's off. Team Leads and above. Hidden for now: see
             SHOW_STAFFING_OUTLOOK below. -->
        <NuxtLink
          v-if="SHOW_STAFFING_OUTLOOK && canSeeOutlook(user)"
          to="/staffing-outlook"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-teal-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-teal-700" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 17l6-6 4 4 8-8M14 7h7v7" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Staffing Outlook</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              Which days ahead are short, when, and who's off
            </p>
          </div>
        </NuxtLink>

        <!-- Site Metrics (docs/SITE-METRICS.md): staffing, absence, attrition and leave for
             every team at the site. Supervisors, Site Managers and Super Admins. -->
        <NuxtLink
          v-if="canViewSiteMetrics(user)"
          to="/site-metrics"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-cyan-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-cyan-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Site Metrics</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              Staffing, absence, turnover, and leave across every team at the site
            </p>
          </div>
        </NuxtLink>

        <!-- Supplies Management (docs/SUPPLIES.md): the site's supplies and vendors.
             Super Admins, and View only where ticked; a Supplies Coordinator lands there directly. -->
        <NuxtLink
          v-if="canSeeSupplies(user)"
          to="/supplies"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-violet-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Supplies Management</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              The site's supplies, weekly counts, orders and purchase requests
            </p>
          </div>
        </NuxtLink>

        <!-- Purchase requests (docs/SUPPLIES.md phase 6): Team Leads, Supervisors and Site
             Managers ask the site's Supplies Coordinator to buy something, follow their requests
             and see what's coming in. Super Admins ask from the Supplies page instead. -->
        <NuxtLink
          v-if="canLead(user) && !canUseSupplies(user)"
          to="/purchase-requests"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-violet-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Purchase requests</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              Ask the supplies coordinator to buy something, and see what's coming in
            </p>
          </div>
        </NuxtLink>

        <!-- Settings Button -->
        <NuxtLink
          to="/settings"
          class="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-xl transition-all transform hover:scale-105 cursor-pointer p-6 flex items-center justify-center"
        >
          <div class="flex flex-col items-center justify-center">
            <div class="bg-gray-100 rounded-full p-2 mb-2">
              <svg class="w-10 h-10 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <h2 class="text-sm md:text-base font-bold text-gray-800 mb-1 text-center">Settings</h2>
            <p class="text-xs text-gray-600 text-center px-2 leading-tight">
              {{ viewOnly ? 'Your account and password' : 'Account, request rules, and user management' }}
            </p>
          </div>
        </NuxtLink>
      </div>

      <!-- Display Mode Link -->
      <div v-if="canLead(user)" class="text-center mt-6 md:mt-8">
        <NuxtLink
          to="/display"
          class="inline-flex items-center px-6 py-3 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition"
        >
          <svg class="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          Open Display Mode (TV View)
        </NuxtLink>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { toLocalISO } from '~/utils/localDate'
import { canUseSupplies, canSeeSupplies, canSeeSchedule, canSeeOutlook, canViewSiteMetrics, canLead } from '~/utils/roles'

const { user, viewOnly, logout } = useAuth()

// Michael, Jan 1, 2027: not wanted on this page for now, but keep it. The page itself still
// works at /staffing-outlook; true brings the card back.
const SHOW_STAFFING_OUTLOOK = false

// Local calendar date, not UTC — from 7pm Central toISOString() already says tomorrow.
const today = computed(() => toLocalISO(new Date()))

const handleLogout = async () => {
  if (confirm('Are you sure you want to logout?')) {
    await logout()
  }
}

</script>

