import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import palette from '../theme/dark-palette.json';
import tailwindConfig from '../tailwind.config';
import { listColorOptions } from './listColors';

function luminance(hex: string) {
  const rgb = hex.slice(1).match(/../g)!.map(v => parseInt(v, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x,y) => y-x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
const colors = palette.colors;
describe('Material 3 dark theme', () => {
  it('keeps dark theme CSS variables and Tailwind tokens synchronized with the generated color roles', () => {
    const html = readFileSync('index.html','utf8');
    const block = html.match(/\.dark\s*\{([\s\S]*?)\n\s*\}/)![1];
    const tailwindColors = tailwindConfig.theme!.extend!.colors as Record<string,string>;
    for (const [name, value] of Object.entries(colors)) {
      expect(block).toContain(`--color-${name}: ${value};`);
      expect(tailwindColors[name+'-dark']).toBe(value);
    }
  });
  it('meets 4.5:1 contrast for foreground and background roles', () => {
    for (const role of ['primary','secondary','tertiary','error','success','warning','info','streak'] as const) {
      expect(contrast(colors[role], colors[`on-${role}`])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors[`${role}-container`], colors[`on-${role}-container`])).toBeGreaterThanOrEqual(4.5);
    }
    for(const role of ['surface','surface-container-lowest','surface-container-low','surface-container','surface-container-high','surface-container-highest','surface-variant'] as const) {
      expect(contrast(colors[role], colors['on-surface'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors[role], colors['on-surface-variant'])).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(colors['heatmap-low'],colors['on-surface'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors['heatmap-high'],colors['on-primary'])).toBeGreaterThanOrEqual(4.5);
  });
  it('retains saved list and habit class identifiers while styling all eight custom colors with accessible dark pairs', () => {
    const css = readFileSync('index.css','utf8');
    const html = readFileSync('index.html','utf8');
    for(const [name, category] of Object.entries(palette.categories)) {
      expect(listColorOptions.some(option => option.color.includes(`dark:bg-${name}-700`))).toBe(true);
      expect(css).toContain(`:root.dark :is([class~="dark:bg-${name}-700"]`);
      expect(html).toContain(`--color-category-${name}-container: ${category.container};`);
      expect(html).toContain(`--color-category-${name}-on-container: ${category.onContainer};`);
      expect(contrast(category.container,category.onContainer)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('maintains increasing luminance across dark surface levels', () => {
    const levels = ['surface-container-lowest','surface','surface-container-low','surface-container','surface-container-high','surface-container-highest'] as const;
    for(let i=1;i<levels.length;i++) expect(luminance(colors[levels[i]])).toBeGreaterThan(luminance(colors[levels[i-1]]));
  });
});
