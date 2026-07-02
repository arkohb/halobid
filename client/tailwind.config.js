/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#16130D",
        panel: "#221C12",
        line: "#3A3222",
        cream: "#F6EFDF",
        sand: "#CFC3A6",
        gold: "#C9A227",
        goldBright: "#E9C763",
        sold: "#C24632",
        live: "#3AA675",
      },
      fontFamily: {
        display: ["Fraunces", "serif"],
        body: ["Archivo", "sans-serif"],
        mono: ["'IBM Plex Mono'", "monospace"],
      },
      boxShadow: { glow: "0 0 40px rgba(233,199,99,.25)" },
    },
  },
  plugins: [],
};
