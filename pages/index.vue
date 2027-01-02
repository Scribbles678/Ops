<!--
  Home: only a background, which each person picks for themselves from their name in the side
  menu (components/home/HomeBackground.vue). No greeting, cards or numbers (Michael, Jan 2027).
-->
<template>
  <div class="relative h-[calc(100dvh-56px)] overflow-hidden sm:h-dvh">
    <h1 class="sr-only">Home</h1>
    <HomeScene :scene="look.scene" :color="look.color" :paused="look.paused" />
  </div>
</template>

<script setup lang="ts">
import HomeScene from '~/components/home/HomeScene.vue'

useHead({ title: 'Home' })
const { look } = useHomeLook()
</script>
