import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1F2328',
        paper: '#F7F6F3',
        hairline: '#E3E0DA',
        rust: { DEFAULT: '#B8722E', hover: '#9C5F26' },
        moss: { DEFAULT: '#2E6F64', hover: '#255A51' },
        brick: { DEFAULT: '#B23B2E', hover: '#8F2F25' },
      },
      fontFamily: {
        heading: ['var(--font-heading)', 'serif'],
        sans: ['var(--font-sans)', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
