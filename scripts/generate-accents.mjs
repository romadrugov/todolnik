// Regenerates theme/accents.json: Material 3 Tonal Spot roles for every accent color.
// Violet is the hand-tuned default and is copied as is, so the default look never shifts.
// Run: npm i --no-save @material/material-color-utilities@0.3.0 && node scripts/generate-accents.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import * as m from '@material/material-color-utilities';

const file = new URL('../theme/accents.json', import.meta.url);
const current = JSON.parse(readFileSync(file, 'utf8'));
const roles = Object.keys(current.violet.light);
const camel = role => role.replace(/-(.)/g, (_, c) => c.toUpperCase());
const hex = argb => m.hexFromArgb(argb).toUpperCase();

for (const [name, seed] of Object.entries(current.seeds)) {
  if (name === 'violet') continue;
  current[name] = Object.fromEntries([['light', false], ['dark', true]].map(([mode, dark]) => {
    const scheme = new m.SchemeTonalSpot(m.Hct.fromInt(m.argbFromHex(seed)), dark, 0);
    const colors = Object.fromEntries(roles.map(role => [role, hex(m.MaterialDynamicColors[camel(role)].getArgb(scheme))]));
    // The same tones as the violet heatmap in theme/dark-palette.json.
    if (dark) Object.assign(colors, { 'heatmap-low': hex(scheme.primaryPalette.tone(22)), 'heatmap-high': hex(scheme.primaryPalette.tone(70)) });
    return [mode, colors];
  }));
}
writeFileSync(file, JSON.stringify(current, null, 2) + '\n');
