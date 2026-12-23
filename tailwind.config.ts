import type { Config } from 'tailwindcss';
import { buildListColorSafelist } from './utils/listColors';
import darkPalette from './theme/dark-palette.json';
import { ACCENT_ROLES, accentColor, accentStyles } from './theme/accentStyles';
import plugin from 'tailwindcss/plugin';

export default {
  content: [
    './index.html',
    './App.tsx',
    './index.tsx',
    './components/**/*.{js,ts,jsx,tsx}',
    './screens/**/*.{js,ts,jsx,tsx}',
    './context/**/*.{js,ts,jsx,tsx}',
    './landing/**/*.{js,ts,jsx,tsx}',
  ],
  safelist: buildListColorSafelist(),
  darkMode: 'class',
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      colors: {
        'error-light': '#B3261E',
        'on-error-light': '#FFFFFF',
        'error-container-light': '#F9DEDC',
        'on-error-container-light': '#410E0B',
        'shadow-light': '#000000',

        ...Object.fromEntries(Object.entries(darkPalette.colors).map(([role, value]) => [role + '-dark', value])),
        // Values live in theme/accents.json; violet is the default.
        ...Object.fromEntries(ACCENT_ROLES.flatMap(role => (['light', 'dark'] as const).map(mode => [`${role}-${mode}`, accentColor(role, mode)]))),
      },
      fontSize: {
        'display-large': ['3.5625rem', { lineHeight: '4rem', fontWeight: '400' }],
        'display-medium': ['2.8125rem', { lineHeight: '3.25rem', fontWeight: '400' }],
        'display-small': ['2.25rem', { lineHeight: '2.75rem', fontWeight: '400' }],
        'headline-large': ['2rem', { lineHeight: '2.5rem', fontWeight: '400' }],
        'headline-medium': ['1.75rem', { lineHeight: '2.25rem', fontWeight: '400' }],
        'headline-small': ['1.5rem', { lineHeight: '2rem', fontWeight: '400' }],
        'title-large': ['1.375rem', { lineHeight: '1.75rem', fontWeight: '500' }],
        'title-medium': ['1rem', { lineHeight: '1.5rem', fontWeight: '500' }],
        'title-small': ['0.875rem', { lineHeight: '1.25rem', fontWeight: '500' }],
        'body-large': ['1rem', { lineHeight: '1.5rem', fontWeight: '400' }],
        'body-medium': ['0.875rem', { lineHeight: '1.25rem', fontWeight: '400' }],
        'body-small': ['0.75rem', { lineHeight: '1rem', fontWeight: '400' }],
        'label-large': ['0.875rem', { lineHeight: '1.25rem', fontWeight: '500' }],
        'label-medium': ['0.75rem', { lineHeight: '1rem', fontWeight: '500' }],
        'label-small': ['0.6875rem', { lineHeight: '1rem', fontWeight: '500' }],
      },
    },
  },
  plugins: [plugin(({ addBase }) => addBase(accentStyles()))],
} satisfies Config;
