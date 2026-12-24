/**
 * List Color Utilities
 * Functions for migrating and working with list colors
 */

/**
 * Migrate old color formats to new high-contrast ones (for backward compatibility)
 * Preserves legacy dark classes for compatibility with older clients.
 * The web theme resolves these classes to generated tonal colors in index.css.
 */
export const migrateOldColorFormat = (color: string, textColor: string): { color: string; textColor: string } => {
    // Map old low-contrast dark mode colors to new high-contrast ones with white text
    const colorMigrations: Record<string, { color: string; textColor: string }> = {
        'bg-green-100 dark:bg-green-900/50': { color: 'bg-green-100 dark:bg-green-700', textColor: 'text-green-900 dark:text-white' },
        'bg-yellow-100 dark:bg-yellow-900/50': { color: 'bg-amber-100 dark:bg-amber-700', textColor: 'text-amber-900 dark:text-white' },
        'bg-blue-100 dark:bg-blue-900/50': { color: 'bg-blue-100 dark:bg-blue-700', textColor: 'text-blue-900 dark:text-white' },
        'bg-indigo-100 dark:bg-indigo-900/50': { color: 'bg-indigo-100 dark:bg-indigo-700', textColor: 'text-indigo-900 dark:text-white' },
        'bg-pink-100 dark:bg-pink-900/50': { color: 'bg-pink-100 dark:bg-pink-700', textColor: 'text-pink-900 dark:text-white' },
        'bg-rose-100 dark:bg-rose-900/50': { color: 'bg-rose-100 dark:bg-rose-700', textColor: 'text-rose-900 dark:text-white' },
        'bg-orange-100 dark:bg-orange-900/50': { color: 'bg-orange-100 dark:bg-orange-700', textColor: 'text-orange-900 dark:text-white' },
        'bg-teal-100 dark:bg-teal-900/50': { color: 'bg-teal-100 dark:bg-teal-700', textColor: 'text-teal-900 dark:text-white' },
    };
    
    if (colorMigrations[color]) {
        return colorMigrations[color];
    }
    
    // For Material You 3 container colors in dark mode, use white text for better contrast
    if (color.includes('secondary-container')) {
        return { color, textColor: 'text-on-secondary-container-light dark:text-white' };
    }
    if (color.includes('tertiary-container')) {
        return { color, textColor: 'text-on-tertiary-container-light dark:text-white' };
    }
    if (color.includes('primary-container')) {
        return { color, textColor: 'text-on-primary-container-light dark:text-white' };
    }
    if (color.includes('error-container')) {
        return { color, textColor: 'text-on-error-container-light dark:text-white' };
    }
    
    // For all custom colors (green, amber, blue, etc.), ensure white text in dark mode
    const customColorPatterns = ['green', 'amber', 'blue', 'indigo', 'pink', 'rose', 'orange', 'teal', 'yellow'];
    for (const pattern of customColorPatterns) {
        if (color.includes(pattern) && !color.includes('container')) {
            // Extract the light theme text color and replace dark theme with white
            const parts = textColor.split(' dark:');
            const lightTextColor = parts[0];
            // Always use white text in dark mode for custom colors
            return { color, textColor: `${lightTextColor} dark:text-white` };
        }
    }
    
    return { color, textColor };
};

/**
 * Persisted color identifiers for lists and habits. Keep these values stable;
 * index.css maps the dark variants to Material tonal containers and paired text.
 */
export const listColorOptions = [
    { color: 'bg-primary-container-light dark:bg-primary-container-dark', textColor: 'text-on-primary-container-light dark:text-white' },
    { color: 'bg-secondary-container-light dark:bg-secondary-container-dark', textColor: 'text-on-secondary-container-light dark:text-white' },
    { color: 'bg-tertiary-container-light dark:bg-tertiary-container-dark', textColor: 'text-on-tertiary-container-light dark:text-white' },
    { color: 'bg-error-container-light dark:bg-error-container-dark', textColor: 'text-on-error-container-light dark:text-white' },
    // Green - using more vibrant colors for better contrast in dark mode, white text for all
    { color: 'bg-green-100 dark:bg-green-700', textColor: 'text-green-900 dark:text-white' },
    // Yellow/Amber - using more vibrant colors, white text in dark mode
    { color: 'bg-amber-100 dark:bg-amber-700', textColor: 'text-amber-900 dark:text-white' },
    // Blue - using more vibrant colors, white text in dark mode
    { color: 'bg-blue-100 dark:bg-blue-700', textColor: 'text-blue-900 dark:text-white' },
    // Indigo - using more vibrant colors, white text in dark mode
    { color: 'bg-indigo-100 dark:bg-indigo-700', textColor: 'text-indigo-900 dark:text-white' },
    // Pink - using more vibrant colors, white text in dark mode
    { color: 'bg-pink-100 dark:bg-pink-700', textColor: 'text-pink-900 dark:text-white' },
    // Rose - using more vibrant colors, white text in dark mode
    { color: 'bg-rose-100 dark:bg-rose-700', textColor: 'text-rose-900 dark:text-white' },
    // Orange - using more vibrant colors, white text in dark mode
    { color: 'bg-orange-100 dark:bg-orange-700', textColor: 'text-orange-900 dark:text-white' },
    // Teal - using more vibrant colors, white text in dark mode
    { color: 'bg-teal-100 dark:bg-teal-700', textColor: 'text-teal-900 dark:text-white' },
];

/** Classes for painting a saved color. Some saved colors reuse Material roles;
 * `list-tone` pins those roles inside the card, so the app accent does not repaint lists and habits. */
export const listTone = (color: string): string => color.includes('-container') ? `${color} list-tone` : color;

const FEED_TONES: [string, string][] = [
    ['secondary-container', 'slate'], ['tertiary-container', 'mauve'], ['error-container', 'red'],
    ['green', 'green'], ['amber', 'amber'], ['yellow', 'amber'], ['blue', 'blue'], ['indigo', 'indigo'],
    ['pink', 'pink'], ['rose', 'rose'], ['orange', 'orange'], ['teal', 'teal'],
];
/** Classes of the tonal palette (components/feed/generated.css) for a saved list or habit color. */
export const feedTone = (color: string): string =>
    `fd-tone tone-${FEED_TONES.find(([part]) => color.includes(part))?.[1] ?? 'violet'}`;

/** The color a new list or habit starts with: the one that matches the accent of the app. */
export const accentListColor = (accent: string) => listColorOptions.find(option => feedTone(option.color) === `fd-tone tone-${accent}`) ?? listColorOptions[0];

const addClassTokens = (tokens: Set<string>, classString: string) => {
    for (const token of classString.split(/\s+/)) {
        if (token) tokens.add(token);
    }
};

/**
 * Tailwind safelist for list/habit colors stored in DB and applied at runtime.
 * Play CDN generated these on the fly; local JIT only emits classes found in source.
 */
export const buildListColorSafelist = (): string[] => {
    const tokens = new Set<string>();

    const addColorPair = (color: string, textColor: string) => {
        addClassTokens(tokens, color);
        addClassTokens(tokens, textColor);
        for (const token of color.split(/\s+/)) {
            if (token.startsWith('bg-')) {
                tokens.add(token.replace(/^bg-/, 'ring-'));
            }
        }
    };

    for (const option of listColorOptions) {
        addColorPair(option.color, option.textColor);
    }

    // `utils/` is not scanned for class names, so the class from listTone is kept here too.
    tokens.add('list-tone');

    return [...tokens];
};

