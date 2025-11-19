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
          // Accent colors - vibrant green gradients
          primary: '#10b981',
          'primary-light': '#34d399',
          'primary-dark': '#059669',
          accent: '#14b8a6',
          'accent-light': '#5eead4',
          // Gold accents for poker theme
          gold: '#fbbf24',
          'gold-light': '#fcd34d',
          'gold-dark': '#f59e0b',
          // Purple accents
          purple: '#a855f7',
          'purple-light': '#c084fc',
          'purple-dark': '#9333ea',
          // Blue accents
          blue: '#3b82f6',
          'blue-light': '#60a5fa',
          'blue-dark': '#2563eb',
          // Pink accents
          pink: '#ec4899',
          'pink-light': '#f472b6',
          'pink-dark': '#db2777',
          // Text colors
          'text-primary': '#ffffff',
          'text-secondary': '#d1d5db',
          'text-muted': '#9ca3af',
          // Status colors
          green: '#10b981',
          'green-light': '#34d399',
          red: '#ef4444',
          'red-light': '#f87171',
          orange: '#f97316',
          'orange-light': '#fb923c',
          felt: '#0d2818',
          'felt-light': '#1a4d2e',
        },
      },
      backgroundImage: {
        'poker-gradient': 'linear-gradient(135deg, #000000 0%, #0a0a0a 50%, #1a1a1a 100%)',
        'primary-gradient': 'linear-gradient(135deg, #10b981 0%, #14b8a6 100%)',
        'gold-gradient': 'linear-gradient(135deg, #fbbf24 0%, #fcd34d 100%)',
        'purple-gradient': 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)',
        'blue-gradient': 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
        'rainbow-gradient': 'linear-gradient(135deg, #10b981 0%, #14b8a6 25%, #3b82f6 50%, #a855f7 75%, #ec4899 100%)',
        'felt-texture': 'radial-gradient(circle at 20% 50%, #0d2818 0%, #0a0a0a 100%)',
        'breefly-gradient': 'linear-gradient(180deg, #000000 0%, #0a0a0a 100%)',
      },
      boxShadow: {
        'poker-glow': '0 0 20px rgba(16, 185, 129, 0.3)',
        'poker-glow-strong': '0 0 30px rgba(16, 185, 129, 0.5)',
        'green-glow': '0 0 20px rgba(16, 185, 129, 0.4)',
        'primary-glow': '0 0 40px rgba(16, 185, 129, 0.4)',
        'gold-glow': '0 0 20px rgba(251, 191, 36, 0.4)',
        'purple-glow': '0 0 20px rgba(168, 85, 247, 0.4)',
        'blue-glow': '0 0 20px rgba(59, 130, 246, 0.4)',
        'pink-glow': '0 0 20px rgba(236, 72, 153, 0.4)',
        'rainbow-glow': '0 0 30px rgba(16, 185, 129, 0.3), 0 0 40px rgba(59, 130, 246, 0.2), 0 0 50px rgba(168, 85, 247, 0.2)',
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

