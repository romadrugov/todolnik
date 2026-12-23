/** Material 3 Expressive shapes, computed once instead of shipped as assets. */
const LOBES = 9, DEPTH = 0.055, POINTS = 120;

/** "Cookie" outline as a CSS clip-path; percentages scale with the element. */
export const COOKIE_CLIP = `polygon(${Array.from({ length: POINTS }, (_, i) => {
    const angle = (i / POINTS) * 2 * Math.PI;
    const radius = 50 * (1 - DEPTH + DEPTH * Math.cos(LOBES * angle));
    return `${(50 + radius * Math.cos(angle)).toFixed(2)}% ${(50 + radius * Math.sin(angle)).toFixed(2)}%`;
}).join(',')})`;

export const WAVE_WIDTH = 320;
const WAVE_START = 4, WAVE_LENGTH = 20, WAVE_HEIGHT = 5;
/** Sine line from the left edge to `end`, for the wavy progress indicator. */
export function wavePath(end: number): string {
    const points: string[] = [];
    for (let x = WAVE_START; x <= end; x += 1) {
        points.push(`${x} ${(12 - WAVE_HEIGHT * Math.sin(((x - WAVE_START) / WAVE_LENGTH) * 2 * Math.PI)).toFixed(2)}`);
    }
    return points.length > 1 ? `M${points.join('L')}` : '';
}
