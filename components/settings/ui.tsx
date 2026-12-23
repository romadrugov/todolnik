import React from 'react';
import { Check, ChevronRight, type LucideIcon } from 'lucide-react';
import { COOKIE_CLIP, WAVE_WIDTH, wavePath } from './shapes';

/** Building blocks of the settings screens (Material 3 Expressive). Styles: settings.css. */

export const SettingsTitle = ({ children }: { children: React.ReactNode }) => <h2 className="set-title">{children}</h2>;
export const SettingsHeading = ({ children }: { children: React.ReactNode }) => <h3 className="set-heading">{children}</h3>;
export const SettingsHint = ({ children, error }: { children: React.ReactNode; error?: boolean }) =>
    <p className={`set-hint ${error ? 'is-error' : ''}`} role={error ? 'alert' : undefined}>{children}</p>;
/** Segmented list: small gaps, large outer corners. */
export const SettingsGroup = ({ children, label }: { children: React.ReactNode; label?: string }) =>
    <div className="set-group" role={label ? 'group' : undefined} aria-label={label}>{children}</div>;

interface RowProps {
    icon?: LucideIcon;
    /** Color role of the icon circle. */
    tone?: 'primary' | 'secondary' | 'tertiary' | 'error';
    title: React.ReactNode;
    subtitle?: React.ReactNode;
    /** Control or value on the right. */
    end?: React.ReactNode;
    selected?: boolean;
    danger?: boolean;
    disabled?: boolean;
    onClick?: () => void;
    href?: string;
    'aria-expanded'?: boolean;
}
export function SettingsRow({ icon: Icon, tone = 'secondary', title, subtitle, end, selected, danger, disabled, onClick, href, ...aria }: RowProps) {
    const body = <>
        {Icon && <span className={`set-icon is-${danger ? 'error' : tone}`}><Icon size={22} aria-hidden="true" /></span>}
        <span className="set-text">
            <span>{title}</span>
            {subtitle && <span className="set-sub">{subtitle}</span>}
        </span>
        {end && <span className="set-end">{end}</span>}
    </>;
    const className = `set-row ${selected ? 'is-selected' : ''} ${danger ? 'is-danger' : ''}`;
    if (href) return <a className={className} href={href} {...(href.startsWith('mailto:') ? {} : { target: '_blank', rel: 'noopener' })}>{body}</a>;
    if (onClick) return <button type="button" className={className} disabled={disabled} aria-current={selected ? 'page' : undefined} onClick={onClick} {...aria}>{body}</button>;
    return <div className={className}>{body}</div>;
}
export const RowArrow = ({ open }: { open?: boolean }) =>
    <ChevronRight size={20} aria-hidden="true" className={`set-arrow ${open ? 'is-open' : ''}`} />;

export const SettingsSwitch = ({ checked, onChange, label, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean }) => (
    <button type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled} className="set-switch" onClick={() => onChange(!checked)}>
        <span className="set-knob"><Check size={16} strokeWidth={3} aria-hidden="true" /></span>
    </button>
);

/** Connected button group: one of a few options, the selected one becomes round. */
export function SettingsChoice<T extends string>({ value, options, onChange, label, compact }: {
    value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; label: string; compact?: boolean;
}) {
    return <div className={`set-choice ${compact ? 'is-compact' : ''}`} role="group" aria-label={label}>
        {options.map(option => (
            <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
                {option.value === value && <Check size={18} aria-hidden="true" />}<span>{option.label}</span>
            </button>
        ))}
    </div>;
}

export const SettingsButton = ({ variant = 'filled', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'filled' | 'tonal' | 'text' | 'danger' }) =>
    <button type="button" className={`set-button is-${variant} ${className}`} {...props} />;

/** Question that replaces a dialog: it opens under the row that asked. */
export function SettingsConfirm({ title, text, children, danger }: { title: string; text: React.ReactNode; children: React.ReactNode; danger?: boolean }) {
    const note = React.useRef<HTMLDivElement>(null);
    // The question opens below its row and may land under the edge of the pane.
    React.useEffect(() => { note.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, []);
    return <div ref={note} className={`set-note ${danger ? 'is-danger' : ''}`} role="group" aria-label={title}>
        <span className="set-note-title">{title}</span>
        <span className="set-sub">{text}</span>
        <div className="set-actions">{children}</div>
    </div>;
}

export function CookieAvatar({ name, picture, size }: { name: string; picture?: string; size: number }) {
    const [failed, setFailed] = React.useState<string>();
    return <span className="set-avatar" style={{ width: size, height: size, clipPath: COOKIE_CLIP, fontSize: size * 0.42 }}>
        {picture && failed !== picture
            ? <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setFailed(picture)} />
            : <span className="user-text" aria-hidden="true">{(name.trim()[0] ?? '?').toUpperCase()}</span>}
    </span>;
}

export function WavyProgress({ value, label }: { value: number; label: string }) {
    const fraction = Math.max(0, Math.min(1, value));
    const end = 4 + fraction * (WAVE_WIDTH - 8);
    return <svg className="set-wave" viewBox={`0 0 ${WAVE_WIDTH} 24`} preserveAspectRatio="none" role="progressbar"
        aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}>
        {end + 10 < WAVE_WIDTH && <path className="set-wave-track" d={`M${fraction ? end + 10 : 4} 12H${WAVE_WIDTH - 4}`} />}
        {fraction > 0 && <path d={wavePath(end)} />}
    </svg>;
}
