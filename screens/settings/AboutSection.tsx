import React, { useState } from 'react';
import { ExternalLink, FileText, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { APP_VERSION, PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL, WHATS_NEW } from '../../utils/appInfo';
import { RowArrow, SettingsGroup, SettingsRow, SettingsTitle } from '../../components/settings/ui';

const logoUrl = new URL('../../icons/Logo.png', import.meta.url).href;
const outside = <ExternalLink size={18} aria-hidden="true" />;

export default function AboutSection() {
    const [news, setNews] = useState(false);
    return <>
        <SettingsTitle>about</SettingsTitle>
        <div className="set-hero">
            <img className="set-logo" src={logoUrl} alt="" />
            <span className="set-hero-title">todolnik</span>
            <span className="set-sub">version {APP_VERSION}</span>
        </div>
        <SettingsGroup>
            <SettingsRow icon={Sparkles} tone="tertiary" title="what's new" aria-expanded={news} end={<RowArrow open={news} />} onClick={() => setNews(!news)} />
            {news && <ul className="set-row set-news" style={{ display: 'block' }}>{WHATS_NEW.map(item => <li key={item}>{item}</li>)}</ul>}
            <SettingsRow icon={Send} tone="tertiary" title="send feedback" subtitle={SUPPORT_EMAIL}
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Todolnik ${APP_VERSION}`)}`} />
        </SettingsGroup>
        <SettingsGroup>
            <SettingsRow icon={ShieldCheck} title="privacy policy" href={PRIVACY_URL} end={outside} />
            <SettingsRow icon={FileText} title="terms of service" href={TERMS_URL} end={outside} />
        </SettingsGroup>
    </>;
}
