import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        poker: {
          // Breefly-inspired dark theme
          dark: '#0a0e27',
          darker: '#050815',
          'dark-blue': '#0f172a',
          'dark-purple': '#1e1b4b',
          // Accent colors - blue/purple gradients
          primary: '#6366f1',
          'primary-light': '#818cf8',
          'primary-dark': '#4f46e5',
          accent: '#8b5cf6',
          'accent-light': '#a78bfa',
          // Gold accents for poker theme
          gold: '#fbbf24',
          'gold-light': '#fcd34d',
          'gold-dark': '#f59e0b',
          // Text colors
          'text-primary': '#f8fafc',
          'text-secondary': '#cbd5e1',
          'text-muted': '#94a3b8',
          // Status colors
          green: '#10b981',
          'green-light': '#34d399',
          red: '#ef4444',
          'red-light': '#f87171',
          felt: '#0d2818',
          'felt-light': '#1a4d2e',
        },
      },
      backgroundImage: {
        'poker-gradient': 'linear-gradient(135deg, #0a0e27 0%, #1e1b4b 50%, #0a0e27 100%)',
        'primary-gradient': 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
        'gold-gradient': 'linear-gradient(135deg, #fbbf24 0%, #fcd34d 100%)',
        'felt-texture': 'radial-gradient(circle at 20% 50%, #0d2818 0%, #0a0e27 100%)',
        'breefly-gradient': 'linear-gradient(180deg, #0a0e27 0%, #1e1b4b 100%)',
      },
      boxShadow: {
        'poker-glow': '0 0 20px rgba(99, 102, 241, 0.3)',
        'poker-glow-strong': '0 0 30px rgba(99, 102, 241, 0.5)',
        'green-glow': '0 0 20px rgba(16, 185, 129, 0.4)',
        'primary-glow': '0 0 40px rgba(99, 102, 241, 0.4)',
      },
      animation: {
        'shimmer': 'shimmer 2s linear infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-1000px 0' },
          '100%': { backgroundPosition: '1000px 0' },
        },
        glow: {
          '0%': { opacity: '0.5' },
          '100%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
export default config

