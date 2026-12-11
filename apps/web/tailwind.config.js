/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Design tokens from the 2nd redesign (2026-12-11) — warm paper,
        // near-black ink, one restrained teal accent. Same hex values as
        // the CSS variables in globals.css so the look is unchanged.
        paper: '#fafaf7',
        surface: '#ffffff',
        'surface-muted': '#f3f1ec',
        ink: '#1b1917',
        'ink-soft': '#44403c',
        muted: '#78716c',
        faint: '#a8a29a',
        line: '#e7e4dd',
        'line-soft': '#efede8',
        accent: '#0f766e',
        'accent-ink': '#115e59',
        'accent-bg': '#eef5f4',
        brand: '#0f766e',
        'brand-strong': '#115e59',
        'brand-bg': '#eef5f4',
        success: '#166534',
        'success-bg': '#eef4ee',
        warning: '#92400e',
        'warning-bg': '#faf3e8',
        danger: '#b42318',
        'danger-bg': '#fdf0ee',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          "'Segoe UI'",
          "'Noto Sans KR'",
          "'Apple SD Gothic Neo'",
          'sans-serif',
        ],
        mono: ['ui-monospace', "'SF Mono'", 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
