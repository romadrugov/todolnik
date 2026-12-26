// Draws the app icons from theme/logo.json into public/.
// Run: npm i --no-save sharp && node scripts/generate-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const logo = JSON.parse(readFileSync(new URL('../theme/logo.json', import.meta.url), 'utf8'));
const { background, visible, width } = logo.icon;
const strips = Object.entries(logo.strips);
const gradients = palette => strips.map(([name, { gradient: { from, to, stops } }]) =>
  `<linearGradient id="${name}" gradientUnits="userSpaceOnUse" x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}">${stops.map((stop, i) => `<stop offset="${stop}" stop-color="${palette[name][i]}"/>`).join('')}</linearGradient>`).join('');

const shapes = strips.map(([name, { shape }]) => `<path fill="url(#${name})" d="${shape}"/>`).join('');

/** `part` is how much of the icon's width the logo takes, `radius` rounds the corners (of 512). */
function icon(part, radius) {
  const scale = part, shift = 256 * (1 - part);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs>${gradients(logo.palettes.onViolet)}</defs><rect width="512" height="512" rx="${radius}" fill="${background}"/><g transform="translate(${shift} ${shift}) scale(${scale})">${shapes}</g></svg>\n`;
}

/** The browser tab icon has no background, so its colors have to read on light and dark tabs alike. */
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs>${gradients(logo.palettes.onAny)}</defs>${shapes}</svg>\n`;

const file = name => new URL(`../public/${name}`, import.meta.url).pathname;
const png = (svg, size, name) => sharp(Buffer.from(svg), { density: 288 }).resize(size, size).png({ compressionLevel: 9 }).toFile(file(name));
const rounded = icon(width / visible, 128);
writeFileSync(file('icon.svg'), rounded);
await Promise.all([
  png(rounded, 512, 'icon-512.png'), png(rounded, 512, 'icon.png'), png(rounded, 192, 'icon-192.png'),
  png(favicon, 32, 'favicon-32.png'), png(favicon, 192, 'favicon-192.png'),
  // The system cuts these two to its own shape. For a maskable icon only the middle 80% is sure to stay.
  png(icon(.58, 0), 512, 'icon-maskable-512.png'), png(icon(width / visible, 0), 180, 'apple-touch-icon.png'),
]);
