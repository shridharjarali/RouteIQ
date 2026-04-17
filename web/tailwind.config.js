/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./web/src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./web/src/components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        base: "#05070c",
        slateGlow: "#c7d2e1",
        aqua: "#56e0ff",
      },
      fontFamily: {
        heading: ["Sora", "Avenir Next", "Segoe UI", "sans-serif"],
        body: ["'IBM Plex Sans'", "Avenir", "Helvetica Neue", "sans-serif"],
      },
      boxShadow: {
        soft: "0 10px 40px rgba(36, 116, 156, 0.28)",
      },
    },
  },
  plugins: [],
};
