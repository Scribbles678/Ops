<template>
  <div>
    <!-- Every page, the site and team being worked in, and your account: beside every page. -->
    <SideMenu><NuxtPage /></SideMenu>
    <!-- Non-blocking "Saved" / "Couldn't save" notices for every page (useToast). -->
    <AppToasts />
    <!-- "Your session ended — sign in again", over whatever page was open
         (plugins/session.client.ts raises it on any 401). -->
    <SessionEndedModal />
  </div>
</template>

<script setup lang="ts">
import { APP_NAME } from '~/utils/appName'

// Every page names itself (useHead); the browser tab reads "PTO Calendar · Operations Hub".
useHead({ titleTemplate: (page) => (page && page !== APP_NAME ? `${page} · ${APP_NAME}` : APP_NAME) })
</script>
