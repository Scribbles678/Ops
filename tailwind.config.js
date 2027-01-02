/** @type {import('tailwindcss').Config} */
export default {
  content: [],
  // A finger has no hover: without this a pressed button on a tablet keeps its hover color.
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      // Abbott's Royal Blue (docs/README.md): the side menu, the sign-in page, the main button.
      // `dark` is the same blue under the mouse.
      colors: { abbott: { DEFAULT: '#2E4AED', dark: '#2339C4' } },
    },
  },
  plugins: [],
}

