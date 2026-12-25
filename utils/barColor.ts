import { Capacitor, registerPlugin } from '@capacitor/core';
import { logger } from './logger';

/** Colors of the system bars. The status bar takes the color of what is under it: the screen, a full-screen
 * editor, the settings, the shade of a sheet. Every such layer marks itself with components/BarColor. */
type Rgb = [number, number, number];

/** `rgb()`, `rgba()` and `color(srgb …)`: all that a browser returns for a computed color. */
export function parseColor(text: string): { rgb: Rgb; alpha: number } | null {
    const numbers = /^(rgba?|color)\(/.test(text) ? text.match(/-?\d*\.?\d+(e-?\d+)?/g)?.map(Number) : null;
    if (!numbers || numbers.length < 3) return null;
    const scale = text.startsWith('color(') ? 255 : 1;
    const [r, g, b, alpha = 1] = numbers;
    return { rgb: [r * scale, g * scale, b * scale], alpha };
}

const toHex = (rgb: Rgb) => `#${rgb.map(part => Math.round(Math.max(0, Math.min(255, part))).toString(16).padStart(2, '0')).join('')}`;

/** Lays the colors over one another, the lowest first. */
export function blendColors(colors: string[]): string | null {
    const result = colors.reduce<Rgb | null>((under, text) => {
        const color = parseColor(text);
        if (!color) return under;
        if (!under) return color.alpha === 1 ? color.rgb : null;
        return color.rgb.map((part, i) => part * color.alpha + under[i] * (1 - color.alpha)) as Rgb;
    }, null);
    return result && toHex(result);
}

const systemBars = Capacitor.getPlatform() === 'android'
    ? registerPlugin<{ setColors(colors: { top: string; bottom: string }): Promise<void>; showPage(): Promise<void> }>('TodolnikSystemBars') : null;
let sent = '';
/** Android does not read theme-color: the bars get their colors from native/android/system-bars. */
function sendToAndroid(top: string, bottom: string) {
    if (!systemBars || sent === top + bottom) return;
    sent = top + bottom;
    systemBars.setColors({ top, bottom }).catch(error => logger.warn('The system bars did not take the color', { error }, 'barColor'));
}

/** Lets the system splash of the Android app go once the first screen is in `root`. */
export function showPageAfterSplash(root: HTMLElement) {
    if (!systemBars) return;
    const observer = new MutationObserver(() => {
        if (!root.childElementCount) return;
        observer.disconnect();
        systemBars.showPage().catch(error => logger.warn('The splash did not hear from the page', { error }, 'barColor'));
    });
    observer.observe(root, { childList: true });
}

/** The layers stand in the page in the order they cover each other. */
export function updateBarColor() {
    const layers = [...document.querySelectorAll<HTMLElement>('[data-bar-color]')].map(layer => getComputedStyle(layer));
    const top = blendColors(layers.map(style => style.backgroundColor))
        ?? getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim();
    if (top) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', top);
    if (top) sendToAndroid(top, blendColors(layers.map(style => style.color)) ?? top);
}

let isPlanned = false;
/** After the current render, when the layers that go have left the page. */
export function planBarColor() {
    if (isPlanned) return;
    isPlanned = true;
    queueMicrotask(() => { isPlanned = false; updateBarColor(); });
}
