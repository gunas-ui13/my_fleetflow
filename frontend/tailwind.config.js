/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        fleetNavy: "#1A365D",
        fleetBlue: "#2B6CB0",
        fleetAccent: "#319795",
      }
    },
  },
  plugins: [],
}