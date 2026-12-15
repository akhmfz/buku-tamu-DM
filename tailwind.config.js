/** @type {import('tailwindcss').Config} */
// The palette itself lives once as CSS variables in index.html (:root).
// Tailwind only maps utility names onto those variables.
module.exports = {
  content: ['./index.html'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Syne', 'sans-serif'],
        display: ['Syne', 'sans-serif'],
      },
      colors: {
        ink: 'rgb(var(--c-bg) / <alpha-value>)',
        raisin: 'rgb(var(--c-surface) / <alpha-value>)',
        silver: 'rgb(var(--c-muted) / <alpha-value>)',
        paper: 'rgb(var(--c-card) / <alpha-value>)',
        gold: 'rgb(var(--c-accent) / <alpha-value>)',
        accent: 'rgb(var(--c-primary) / <alpha-value>)',
        azure: 'rgb(var(--c-blue) / <alpha-value>)',
      },
      maxWidth: {
        shell: '1200px',
      },
    },
  },
};
