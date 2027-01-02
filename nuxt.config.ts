import { APP_NAME } from './utils/appName'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: [
    '@nuxtjs/tailwindcss',
  ],

  ssr: false, // Avoids "instance unavailable" with useState during Nitro SSR

  tailwindcss: {
    cssPath: '~/assets/css/main.css',
    configPath: 'tailwind.config.js',
  },

  app: {
    head: {
      title: APP_NAME,
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        // Its name under the icon on a phone's home screen; otherwise it would be the page's.
        { name: 'apple-mobile-web-app-title', content: APP_NAME },
      ],
      link: [
        // Browsers keep a tab icon for weeks: a new drawing needs a new number here.
        { rel: 'icon', href: '/favicon.ico?v=2', sizes: '32x32' },
        { rel: 'icon', href: '/favicon.svg?v=2', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },

  runtimeConfig: {
    // Server-only secrets (never exposed to client)
    databaseUrl: process.env.DATABASE_URL || '',
    jwtSecret: process.env.JWT_SECRET || '',
    appUrl: process.env.APP_URL || 'http://localhost:3000',
    public: {
      appName: APP_NAME,
    },
  },

  nitro: {
    experimental: {
      wasm: true,
    },
  },
})
