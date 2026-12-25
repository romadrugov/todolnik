import React, { useEffect, useState } from 'react';
import BarColor from './BarColor';
import Logo from './Logo';
import { motionAllowed } from './feed/motion';
import { isSystemSplashUp, systemSplashGone } from '../utils/systemSplash';
import './splash.css';

/** As long as the entrances in splash.css, with a moment to see the whole picture in the app. */
const INTRO_MS = 1300, APP_INTRO_MS = 1100;
const SEEN_KEY = 'todolnik.splashSeen';

const isApp = () => !!(window as { Capacitor?: { isNativePlatform?(): boolean } }).Capacitor?.isNativePlatform?.();

/** The entrance plays once per tab, so that a reload does not wait for it. In the Android app the system splash
 * unrolls the logo, and only the shapes and the name come in here, once that splash is gone. */
function takeIntro(): boolean {
    if (!motionAllowed()) return false;
    try {
        if (sessionStorage.getItem(SEEN_KEY)) return false;
        sessionStorage.setItem(SEEN_KEY, '1');
        return true;
    } catch { return false; }
}
let intro: boolean | undefined;
const hasIntro = () => intro ??= takeIntro();

/** Whether to show the splash: while the app loads, and until the entrance that has started is complete. */
export function useSplash(isLoading: boolean): boolean {
    const [isPlaying, setIsPlaying] = useState(() => isLoading && hasIntro());
    useEffect(() => {
        if (!isPlaying) return;
        let timer: ReturnType<typeof setTimeout> | undefined, isOver = false;
        const play = (time: number) => {
            if (!isOver) timer = setTimeout(() => { intro = false; setIsPlaying(false); }, time);
        };
        // A slow phone needs a while to draw the first frame with the shapes, which must not count.
        if (isSystemSplashUp()) systemSplashGone.then(() => requestAnimationFrame(() => requestAnimationFrame(() => play(APP_INTRO_MS))));
        else play(INTRO_MS);
        return () => { isOver = true; clearTimeout(timer); };
    }, [isPlaying]);
    return isLoading || isPlaying;
}

export default function SplashScreen() {
    const [isWaiting, setIsWaiting] = useState(isSystemSplashUp);
    useEffect(() => { if (isWaiting) systemSplashGone.then(() => setIsWaiting(false)); }, [isWaiting]);
    const isDark = document.documentElement.classList.contains('dark');
    return <div className={`sp-screen ${hasIntro() ? 'is-intro' : ''} ${isApp() ? 'is-app' : ''} ${isWaiting ? 'is-waiting' : ''}`} role="status" aria-label="loading">
        <BarColor color="var(--sp-back)" />
        <i className="shape-cookie" /><i className="shape-clover" /><i className="shape-sunny" />
        <Logo className="sp-logo" palette={isDark ? 'original' : 'onLight'} isUnrolling={hasIntro() && !isApp()} isShining />
        <p className="fd-title sp-name">todolnik</p>
    </div>;
}
