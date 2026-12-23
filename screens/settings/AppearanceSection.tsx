import React from 'react';
import { Check } from 'lucide-react';
import accents from '../../theme/accents.json';
import { useSettings } from '../../context/HomePreferencesContext';
import { ACCENTS } from '../../utils/appSettings';
import { setTheme, useTheme, type Theme } from '../../utils/appearance';
import { SettingsChoice, SettingsHeading, SettingsHint, SettingsTitle } from '../../components/settings/ui';

const THEMES: { value: Theme; label: string }[] = [{ value: 'system', label: 'system' }, { value: 'light', label: 'light' }, { value: 'dark', label: 'dark' }];

export default function AppearanceSection() {
    const theme = useTheme();
    const [{ accent }, setSetting] = useSettings();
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
        <SettingsHeading>preview</SettingsHeading>
        <div className="set-preview" aria-hidden="true">
            <div>morning run<i className="is-done"><Check size={18} /></i></div>
            <div>buy groceries<i className="is-open" /></div>
            <span className="set-button is-filled">create</span>
        </div>
    </>;
}
