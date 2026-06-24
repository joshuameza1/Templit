import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0a0a0c',
        panel: '#141417',
        card: '#1a1a1f',
        'card-2': '#222228',
        line: '#2a2a31',
        ink: '#e7e7ea',
        'ink-dim': '#8b8b94',
        accent: '#c084fc',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
