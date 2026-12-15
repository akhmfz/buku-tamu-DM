/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Syne', 'sans-serif'],
        display: ['Syne', 'sans-serif'],
      },
      colors: {
        ink: '#161719',
        raisin: '#202128',
        silver: '#8B8E99',
        paper: '#FFFFFF',
        gold: '#C9A227',
      },
      maxWidth: {
        shell: '1200px',
      },
    },
  },
};
