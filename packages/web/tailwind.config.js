/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Palette terrain : contraste élevé, lisible en atelier.
        brand: {
          50: '#eef6ff',
          100: '#d9eaff',
          500: '#1f6feb',
          600: '#1a5fcc',
          700: '#164da6',
        },
      },
    },
  },
  plugins: [],
};
