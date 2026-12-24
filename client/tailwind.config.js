export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#0A192F', mid: '#1E3A5F' },
        emeraldAccent: '#10B981',
      },
      fontFamily: {
        sans: ['"Noto Sans Ethiopic"', 'Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
