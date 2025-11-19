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
          // Skyline-inspired dark theme
          dark: '#0a0a0a',
          darker: '#000000',
          'dark-blue': '#0f0f0f',
          'dark-purple': '#1a1a1a',
          // Accent colors - blue/teal gradients (Skyline style)
          primary: '#0ea5e9',
          'primary-light': '#38bdf8',
          'primary-dark': '#0284c7',
          accent: '#06b6d4',
          'accent-light': '#22d3ee',
          // Gold accents for poker theme
          gold: '#fbbf24',
          'gold-light': '#fcd34d',
          'gold-dark': '#f59e0b',
          // Text colors
          'text-primary': '#ffffff',
          'text-secondary': '#d1d5db',
          'text-muted': '#9ca3af',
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
        'poker-gradient': 'linear-gradient(135deg, #000000 0%, #0a0a0a 50%, #1a1a1a 100%)',
        'primary-gradient': 'linear-gradient(135deg, #0ea5e9 0%, #06b6d4 100%)',
        'gold-gradient': 'linear-gradient(135deg, #fbbf24 0%, #fcd34d 100%)',
        'felt-texture': 'radial-gradient(circle at 20% 50%, #0d2818 0%, #0a0a0a 100%)',
        'breefly-gradient': 'linear-gradient(180deg, #000000 0%, #0a0a0a 100%)',
      },
      boxShadow: {
        'poker-glow': '0 0 20px rgba(14, 165, 233, 0.3)',
        'poker-glow-strong': '0 0 30px rgba(14, 165, 233, 0.5)',
        'green-glow': '0 0 20px rgba(16, 185, 129, 0.4)',
        'primary-glow': '0 0 40px rgba(14, 165, 233, 0.4)',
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

