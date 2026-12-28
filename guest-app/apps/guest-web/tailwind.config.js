/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        stayx: {
          navy: '#102338',
          navyDark: '#0D1928',
          navySecondary: '#173A5E',
          sos: '#C92E2E',
          sosDark: '#A92222',
          sosSoft: '#FDF2F2',
          sosBorder: '#F5C2C2',
          bg: '#FFFFFF',
          surface: '#F5F6F7',
          surfaceHover: '#ECEFF2',
          border: '#E5E7EB',
          text: '#172333',
          muted: '#64748B',
          success: '#1E8E4E',
          successSoft: '#E8F7EE',
          info: '#2563EB',
          infoSoft: '#E8F1FD',
          warn: '#B45309',
          warnSoft: '#FEF7E6',
          warnBorder: '#F5D68E',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 3px rgba(16, 35, 56, 0.05), 0 1px 2px rgba(16, 35, 56, 0.03)',
        nav: '0 -2px 12px rgba(16, 35, 56, 0.06)',
        sheet: '0 -8px 32px rgba(16, 35, 56, 0.16)',
      },
    },
  },
  plugins: [],
};
