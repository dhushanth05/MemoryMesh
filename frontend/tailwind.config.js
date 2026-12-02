/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "var(--bg)",
        surface: "var(--surface)",
        "surface-2": "var(--surface-2)",
        ink: "var(--ink)",
        "ink-muted": "var(--ink-muted)",
        rule: "var(--rule)",
        accent: "var(--accent)",
        "accent-ink": "var(--accent-ink)",
        status: {
          current: "#2F7D4F",
          historical: "#8A8F98",
          rejected: "#B42318",
          disputed: "#C77700",
          revalidation: "#A68A00",
        },
        decision: {
          replace: "#1D4ED8",
          modify: "#7C3AED",
          coexist: "#0F766E",
          reject: "#B42318",
          disputed: "#C77700",
          reinforce: "#2F7D4F",
        },
      },
      fontFamily: {
        serif: ['"Fraunces"', "Georgia", "Cambria", "serif"],
        sans: ['"Inter"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        ledger: "10px",
      },
    },
  },
  plugins: [],
};
