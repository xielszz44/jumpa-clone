/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "var(--ink)",
        cream: "var(--cream)",
        brand: {
          DEFAULT: "#E8590C",
          50: "#FFF4ED",
          100: "#FFE3D1",
          200: "#FFC6A6",
          300: "#FFA070",
          400: "#FF7A3D",
          500: "#E8590C",
          600: "#C94809",
          700: "#9F3807",
        },
      },
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        soft: "0 1px 2px rgba(26,22,20,0.04), 0 8px 24px -8px rgba(26,22,20,0.12)",
        float: "0 12px 32px -12px rgba(232,89,12,0.45)",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "pop": {
          "0%": { opacity: "0", transform: "scale(0.96)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        "sheet-up": {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
      },
      animation: {
        "fade-up": "fade-up 0.28s cubic-bezier(0.22,1,0.36,1) both",
        pop: "pop 0.22s cubic-bezier(0.22,1,0.36,1) both",
        "sheet-up": "sheet-up 0.26s cubic-bezier(0.22,1,0.36,1) both",
        "fade-in": "fade-in 0.2s ease-out both",
      },
    },
  },
  plugins: [],
};
