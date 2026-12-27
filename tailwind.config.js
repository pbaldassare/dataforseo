const v = (nome) => `hsl(var(--${nome}) / <alpha-value>)`;

/** @type {import("tailwindcss").Config} */
export default {
  content: ["./index.html", "./src/**/*.tsx"],
  theme: {
    extend: {
      fontFamily: { sans: ["Lexend", "system-ui", "sans-serif"] },
      colors: {
        background: v("background"), foreground: v("foreground"), card: v("card"), border: v("border"), input: v("input"), ring: v("primary"),
        primary: { DEFAULT: v("primary"), foreground: v("card") },
        muted: { DEFAULT: v("muted"), foreground: v("muted-foreground") },
        success: v("success"), warning: v("warning"), destructive: v("destructive"),
        rail: { DEFAULT: v("rail"), active: v("rail-active") },
      },
    },
  },
};
