import accents from './accents.json';

type Palette = Record<string, string>;
const palettes = accents as unknown as Record<string, { light: Palette; dark: Palette }>;
const channels = (hex: string) => hex.slice(1).match(/../g)!.map(v => parseInt(v, 16)).join(' ');

/** Tailwind color that follows the accent and still supports opacity modifiers (`bg-primary-light/20`). */
export const accentColor = (role: string, mode: 'light' | 'dark') => `rgb(var(--${mode}-${role}) / <alpha-value>)`;

/** `primary-light` and `primary-dark` are independent classes, so both sets of channels are always defined. */
const channelVars = (name: string, roles = Object.keys(palettes[name].dark)) => Object.fromEntries(
    (['light', 'dark'] as const).flatMap(mode => roles
        .filter(role => palettes[name][mode][role])
        .map(role => [`--${mode}-${role}`, channels(palettes[name][mode][role])])));
const colorVars = (palette: Palette, roles = Object.keys(palette)) =>
    Object.fromEntries(roles.map(role => [`--color-${role}`, palette[role]]));

/** Saved list and habit colors reuse these roles; `.list-tone` keeps them violet-based under any accent. */
const CONTAINER_ROLES = ['primary', 'secondary', 'tertiary'].flatMap(role => [`${role}-container`, `on-${role}-container`]);

/** Default channels plus overrides for `html[data-accent]`. The attribute is absent for the default violet. */
export function accentStyles(): Record<string, Palette> {
    const styles: Record<string, Palette> = {
        ':root': channelVars('violet'),
        '.list-tone': { ...channelVars('violet', CONTAINER_ROLES), ...colorVars(palettes.violet.light, CONTAINER_ROLES) },
        '.dark .list-tone': colorVars(palettes.violet.dark, CONTAINER_ROLES),
    };
    for (const name of Object.keys(accents.seeds)) {
        if (name === 'violet') continue;
        styles[`html[data-accent="${name}"]`] = {
            ...channelVars(name),
            ...colorVars(palettes[name].light),
            '--color-chart-primary': 'var(--color-primary)',
            '--color-chart-strong': 'var(--color-primary)',
            '--color-chart-track': 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
        };
        styles[`html.dark[data-accent="${name}"]`] = {
            ...colorVars(palettes[name].dark),
            '--color-chart-track': 'color-mix(in srgb, var(--color-primary) 18%, transparent)',
        };
    }
    return styles;
}

/** Roles that change with the accent; error, status and category colors do not. */
export const ACCENT_ROLES = Object.keys(palettes.violet.light);
export const defaultRoleColor = (role: string, mode: 'light' | 'dark') => palettes.violet[mode][role];
