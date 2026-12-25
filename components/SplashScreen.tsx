import React, { useEffect, useState } from 'react';
import BarColor from './BarColor';
import Logo from './Logo';
import { motionAllowed } from './feed/motion';
import './splash.css';

/** As long as the entrance in splash.css. */
const INTRO_MS = 1300;
const SEEN_KEY = 'todolnik.splashSeen';

const isApp = () => !!(window as { Capacitor?: { isNativePlatform?(): boolean } }).Capacitor?.isNativePlatform?.();

/** The logo unrolls once per tab, so that a reload does not wait for it. In the Android app the system splash has
 * already done it. */
function takeIntro(): boolean {
    if (isApp() || !motionAllowed()) return false;
    try {
        if (sessionStorage.getItem(SEEN_KEY)) return false;
        sessionStorage.setItem(SEEN_KEY, '1');
        return true;
    } catch { return false; }
}
let intro: boolean | undefined;
const hasIntro = () => intro ??= takeIntro();

/** Whether to show the splash: while the app loads, and until the logo that has started to unroll is complete. */
export function useSplash(isLoading: boolean): boolean {
    const [isPlaying, setIsPlaying] = useState(() => isLoading && hasIntro());
    useEffect(() => {
        if (!isPlaying) return;
        const timer = setTimeout(() => { intro = false; setIsPlaying(false); }, INTRO_MS);
        return () => clearTimeout(timer);
    }, [isPlaying]);
    return isLoading || isPlaying;
}

export default function SplashScreen() {
    const isDark = document.documentElement.classList.contains('dark');
    return <div className={`sp-screen ${hasIntro() ? 'is-intro' : ''} ${isApp() ? 'is-app' : ''}`} role="status" aria-label="loading">
        <BarColor color="var(--sp-back)" />
        <i className="shape-cookie" /><i className="shape-clover" /><i className="shape-sunny" />
        <Logo className="sp-logo" palette={isDark ? 'original' : 'onLight'} isUnrolling={hasIntro()} isShining />
        <p className="fd-title sp-name">todolnik</p>
    </div>;
}
