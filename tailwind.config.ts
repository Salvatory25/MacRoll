import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#635BFF',
          50: '#F4F3FF',
          100: '#EBE9FE',
          200: '#D9D6FE',
          300: '#B8B2FF',
          400: '#8E86FF',
          500: '#635BFF',
          600: '#5347E8',
          700: '#4338CA',
        },
        navy: {
          DEFAULT: '#111322',
          50: '#F2F1FF',
          100: '#E5E3FF',
          200: '#C7C5E8',
          300: '#9A9CC2',
          400: '#6D7199',
          500: '#44486D',
          600: '#272A42',
          700: '#1A1D33',
          800: '#111322',
          900: '#090A14',
        },
        emeraldBrand: {
          DEFAULT: '#16A36A',
          50: '#ECFDF5',
          100: '#D1FAE5',
          500: '#16A36A',
          600: '#128857',
          700: '#0E6D46',
        },
        surface: '#FFFFFF',
        canvas: '#F8F9FD',
        ink: '#181B2B',
        mutedInk: '#646982',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 2px 12px -2px rgba(17, 19, 34, 0.04), 0 1px 3px 0 rgba(99, 91, 255, 0.05)',
        elevated: '0 20px 45px -12px rgba(99, 91, 255, 0.14), 0 8px 20px -8px rgba(17, 19, 34, 0.06)',
        glow: '0 18px 40px -10px rgba(99, 91, 255, 0.35)',
      },
    },
  },
  plugins: [],
};

export default config;
