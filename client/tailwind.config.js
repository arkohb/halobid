/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#241C0E",        // deep cocoa text
        cream: "#F7F1E3",      // page background
        panel: "#FFFDF6",      // card surface
        line: "#E4D6B4",       // hairline borders
        sand: "#6B5E42",       // muted text
        gold: "#C9A227",       // brand gold (buttons, accents)
        goldBright: "#8F6E14", // deep gold for text on light bg
        kenteRed: "#B3402E",
        kenteGreen: "#2E7D5B",
        sold: "#B3402E",
        live: "#2E7D5B",
      },
      fontFamily: {
        display: ["Fraunces", "serif"],
        body: ["Archivo", "sans-serif"],
        mono: ["'IBM Plex Mono'", "monospace"],
      },
      boxShadow: { glow: "0 10px 40px rgba(201,162,39,.22)" },
    },
  },
  plugins: [],
};
