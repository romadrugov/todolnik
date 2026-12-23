declare const __TODOLNIK_APP_VERSION__: string;

/** From package.json at build time. */
export const APP_VERSION = typeof __TODOLNIK_APP_VERSION__ === 'string' ? __TODOLNIK_APP_VERSION__ : 'dev';
export const SUPPORT_EMAIL = 'support@todolnik.app';
export const PRIVACY_URL = '/privacy.html';
export const TERMS_URL = '/terms.html';

/** Shown in settings; keep only the latest release or two. */
export const WHATS_NEW = [
    'new settings: every section on its own screen, and a window on desktop',
    'six accent colors, shared between your devices',
    'the week can start on monday or sunday',
    'evening check-in with what is still open today',
    'weekly progress and running streaks',
    'export of all your data in one file',
];
