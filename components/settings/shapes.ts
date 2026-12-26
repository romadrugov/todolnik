/** Material 3 Expressive shapes, computed once instead of shipped as assets. */
const LOBES = 9, DEPTH = 0.055, POINTS = 120;

/** "Cookie" outline as a CSS clip-path; percentages scale with the element. */
export const COOKIE_CLIP = `polygon(${Array.from({ length: POINTS }, (_, i) => {
    const angle = (i / POINTS) * 2 * Math.PI;
    const radius = 50 * (1 - DEPTH + DEPTH * Math.cos(LOBES * angle));
    return `${(50 + radius * Math.cos(angle)).toFixed(2)}% ${(50 + radius * Math.sin(angle)).toFixed(2)}%`;
}).join(',')})`;
