import React from 'react';
import { Check, Sparkles } from 'lucide-react';
import accents from '../../theme/accents.json';
import { useSettings } from '../../context/HomePreferencesContext';
import { ACCENTS } from '../../utils/appSettings';
import { setTheme, useTheme, type Theme } from '../../utils/appearance';
import { SettingsChoice, SettingsGroup, SettingsHeading, SettingsHint, SettingsRow, SettingsSwitch, SettingsTitle } from '../../components/settings/ui';

const THEMES: { value: Theme; label: string }[] = [{ value: 'system', label: 'system' }, { value: 'light', label: 'light' }, { value: 'dark', label: 'dark' }];

const DENSITIES = [{ value: 'cozy', label: 'cozy' }, { value: 'compact', label: 'compact' }] as const;
/** Tiny drawings of both looks: [x, y, width, height, color role]. */
const LOOKS = [
    { value: 'color', text: 'cards in their own colors', shapes: [[0, 0, 120, 22, 'primary-container'], [0, 26, 58, 50, 'tertiary-container'], [62, 26, 58, 50, 'secondary-container']] },
    { value: 'calm', text: 'neutral cards, color in details', shapes: [[0, 0, 120, 22, 'surface-container-highest'], [6, 6, 10, 10, 'primary'], [0, 26, 58, 50, 'surface-container-highest'], [21, 43, 16, 16, 'tertiary'], [62, 26, 58, 50, 'surface-container-highest'], [83, 43, 16, 16, 'secondary']] },
] as const;

export default function AppearanceSection() {
    const theme = useTheme();
    const [{ accent, look, density, motion }, setSetting] = useSettings();
    return <>
        <SettingsTitle>appearance</SettingsTitle>
        <SettingsHeading>theme</SettingsHeading>
        <SettingsChoice label="theme" value={theme} options={THEMES} onChange={setTheme} />
        <SettingsHint>{theme === 'system' ? 'follows your device.' : `always ${theme} on this device.`}</SettingsHint>
        <SettingsHeading>color</SettingsHeading>
        <div className="set-swatches" role="group" aria-label="color">
            {ACCENTS.map(name => <button key={name} type="button" className="set-swatch" aria-label={name} title={name} aria-pressed={name === accent}
                style={{
                    '--swatch-light': accents[name].light.primary, '--container-light': accents[name].light['primary-container'],
                    '--swatch-dark': accents[name].dark.primary, '--container-dark': accents[name].dark['primary-container'],
                } as React.CSSProperties}
                onClick={() => setSetting('accent', name)}>
                <span>{name === accent && <Check size={16} strokeWidth={3} aria-hidden="true" />}</span>
            </button>)}
        </div>
        <SettingsHint>the same on all your devices. colors of lists and habits stay as they are.</SettingsHint>
        <SettingsHeading>lists and habits</SettingsHeading>
        <div className="set-cards" role="group" aria-label="lists and habits">
            {LOOKS.map(option => <button key={option.value} type="button" className="set-layout" aria-pressed={look === option.value} onClick={() => setSetting('look', option.value)}>
                <svg viewBox="0 0 120 76" preserveAspectRatio="none" aria-hidden="true">
                    {option.shapes.map(([x, y, width, height, role]) => <rect key={`${x}-${y}`} x={x} y={y} width={width} height={height} rx={6} fill={`var(--color-${role})`} />)}
                </svg>
                <span>{option.value}</span><span className="set-sub">{option.text}</span>
            </button>)}
        </div>
        <SettingsHeading>size</SettingsHeading>
        <SettingsChoice label="size" value={density} options={DENSITIES} onChange={value => setSetting('density', value)} />
        <SettingsHint>{density === 'compact' ? 'smaller rows without details: more fits on the screen.' : 'roomy rows with details.'}</SettingsHint>
        <SettingsHeading>motion</SettingsHeading>
        <SettingsGroup>
            <SettingsRow icon={Sparkles} tone="primary" title="animations" subtitle="waves, smooth moves and celebrations"
                end={<SettingsSwitch label="animations" checked={motion} onChange={value => setSetting('motion', value)} />} />
        </SettingsGroup>
        <SettingsHeading>preview</SettingsHeading>
        <div className="set-preview" aria-hidden="true">
            <div>morning run<i className="is-done"><Check size={18} /></i></div>
            <div>buy groceries<i className="is-open" /></div>
            <span className="set-button is-filled">create</span>
        </div>
    </>;
}
