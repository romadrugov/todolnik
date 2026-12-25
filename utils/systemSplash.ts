import { systemBars } from './barColor';
import { logger } from './logger';

/** The system splash of the Android app covers the page at first, see native/android/splash. */
let isUp = systemBars !== null;
let goAway = () => {};
/** Settles when the page can be seen. */
export const systemSplashGone = new Promise<void>(resolve => { goAway = () => { isUp = false; resolve(); }; });
export const isSystemSplashUp = () => isUp;

/** The system lets go of the page by itself after 6 seconds, so an answer later than that will not come. */
const LIMIT_MS = 7000;

/** Lets the system splash go once the first screen is in `root`. */
export function showPageAfterSplash(root: HTMLElement) {
    const plugin = systemBars;
    if (!plugin) return;
    const observer = new MutationObserver(() => {
        if (!root.childElementCount) return;
        observer.disconnect();
        setTimeout(goAway, LIMIT_MS);
        plugin.showPage().then(({ shift }) => {
            // The middle of the page is not the middle of the screen, where the system has its logo.
            document.documentElement.style.setProperty('--sp-shift', `${shift}px`);
        }).catch(error => logger.warn('The splash did not hear from the page', { error }, 'systemSplash')).finally(goAway);
    });
    observer.observe(root, { childList: true });
}
