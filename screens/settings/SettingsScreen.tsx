import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bell, ChartNoAxesColumn, Cloud, House, Info, Palette, Users, X, type LucideIcon } from 'lucide-react';
import '../../components/settings/settings.css';
import AvatarCropModal from '../../components/AvatarCropModal';
import BarColor from '../../components/BarColor';
import EditorWindow from '../../components/EditorWindow';
import { CookieAvatar, SettingsGroup, SettingsRow } from '../../components/settings/ui';
import { useStore } from '../../context/AppContext';
import type { ListCollaborator } from '../../types';
import { APP_VERSION } from '../../utils/appInfo';
import { useAppSettings } from '../../utils/appSettings';
import { useTheme } from '../../utils/appearance';
import { getToday } from '../../utils/dateUtils';
import { getDayProgress } from '../../utils/dayProgress';
import { logger } from '../../utils/logger';
import { useNotificationSettings } from '../../utils/notificationSettings';
import AboutSection from './AboutSection';
import AccountSection from './AccountSection';
import AppearanceSection from './AppearanceSection';
import HomeSection from './HomeSection';
import NotificationsSection, { notificationsStatus, useNotificationAccess } from './NotificationsSection';
import ProgressSection from './ProgressSection';
import SharedListsSection, { splitSharedLists, type InvitesState } from './SharedListsSection';
import SyncSection, { syncTitle } from './SyncSection';

const SECTIONS = ['account', 'progress', 'sharing', 'appearance', 'home', 'notifications', 'sync', 'about'] as const;
export type SettingsSection = typeof SECTIONS[number];

/** The open section lives in the history entry: browser Back and reload work on phones. */
const readSection = (state: { settingsSection?: unknown } | null = window.history.state): SettingsSection | null =>
    SECTIONS.find(section => section === state?.settingsSection) ?? null;

function useInvites(userId: string | undefined): InvitesState {
    const { getUserInvites } = useStore();
    const [items, setItems] = useState<ListCollaborator[]>([]);
    const [failed, setFailed] = useState(false);
    const load = useRef(getUserInvites);
    load.current = getUserInvites;
    const reload = useCallback(() => {
        load.current().then(
            invites => { setItems(invites); setFailed(false); },
            error => { logger.warn('Failed to load invites', error, 'SettingsScreen'); setFailed(true); },
        );
    }, []);
    useEffect(() => { if (userId) reload(); }, [userId, reload]);
    const remove = useCallback((id: string) => setItems(current => current.filter(invite => invite.id !== id)), []);
    return { items, failed, remove, reload };
}

export default function SettingsScreen({ onBack, windowed }: { onBack: () => void; windowed: boolean }) {
    const store = useStore();
    const { user, tasks, lists, habits, defaultListId, uploadAvatar } = store;
    const [section, setSection] = useState(readSection);
    const [photo, setPhoto] = useState<string | null>(null);
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const theme = useTheme();
    const settings = useAppSettings();
    const notifications = useNotificationSettings();
    const [access] = useNotificationAccess();
    const invites = useInvites(user?.id);
    const root = useRef<HTMLDivElement>(null);
    // The window always shows a section, a phone starts with the list.
    const shown = section ?? (windowed ? 'account' : null);
    const date = getToday();
    const today = useMemo(() => getDayProgress(tasks, lists, habits, date, user?.id), [tasks, lists, habits, date, user?.id]);

    useEffect(() => {
        const onPopState = (event: PopStateEvent) => setSection(readSection(event.state));
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, []);
    // Keyboard and screen reader users continue from the new content.
    useEffect(() => { root.current?.focus({ preventScroll: true }); }, [windowed ? null : section, windowed]);

    const open = (next: SettingsSection) => {
        if (next === shown) return;
        const state = { ...window.history.state, settingsSection: next };
        if (windowed || section) window.history.replaceState(state, '');
        else window.history.pushState({ ...state, settingsPushed: true }, '');
        setSection(next);
    };
    const backToList = () => {
        if (window.history.state?.settingsPushed) window.history.back();
        else {
            window.history.replaceState({ ...window.history.state, settingsSection: null }, '');
            setSection(null);
        }
    };
    const savePhoto = async (blob: Blob) => {
        setPhoto(null);
        setUploadError(null);
        setUploading(true);
        try {
            const url = await uploadAvatar(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
            if (!url) setUploadError('could not upload the photo. please try again.');
        } catch (error) {
            logger.error('Avatar upload failed', error, 'SettingsScreen');
            setUploadError('could not upload the photo. please try again.');
        } finally { setUploading(false); }
    };

    const defaultList = lists.find(list => list.id === defaultListId)?.name;
    const shared = splitSharedLists(lists, user?.id);
    const sharedCount = shared.withMe.length + shared.byMe.length;
    const invite = invites.items[0];
    type Item = { id: SettingsSection; title: string; status: React.ReactNode; icon: LucideIcon; tone: 'primary' | 'secondary' | 'tertiary'; badge?: number };
    const groups: Item[][] = [[
        { id: 'progress', title: 'progress', icon: ChartNoAxesColumn, tone: 'tertiary', status: today.total ? `${today.completed} of ${today.total} done today` : 'nothing planned today' },
        { id: 'sharing', title: 'shared lists', icon: Users, tone: 'tertiary', badge: invites.items.length || undefined,
            status: invite ? <><span className="user-text">{invite.invitedByName ?? 'Someone'}</span> invites you</> : sharedCount ? `${sharedCount} list${sharedCount === 1 ? '' : 's'}` : 'none yet' },
    ], [
        { id: 'appearance', title: 'appearance', icon: Palette, tone: 'primary', status: `${theme} theme, ${settings.accent}` },
        { id: 'home', title: 'home & tasks', icon: House, tone: 'primary',
            status: <>{settings.unified ? 'one feed' : 'tabs'}{defaultList && <>, new tasks go to <span className="user-text">{defaultList}</span></>}</> },
        { id: 'notifications', title: 'notifications', icon: Bell, tone: 'primary', status: notificationsStatus(access, notifications) },
    ], [
        { id: 'sync', title: 'sync & data', icon: Cloud, tone: 'secondary', status: syncTitle(store), badge: store.failedSyncCount || undefined },
        { id: 'about', title: 'about', icon: Info, tone: 'secondary', status: `version ${APP_VERSION}` },
    ]];

    const content = shown && {
        account: () => <AccountSection uploading={uploading} uploadError={uploadError} onPickPhoto={setPhoto} onOpenExport={() => open('sync')} />,
        progress: () => <ProgressSection />,
        sharing: () => <SharedListsSection invites={invites} />,
        appearance: () => <AppearanceSection />,
        home: () => <HomeSection />,
        notifications: () => <NotificationsSection />,
        sync: () => <SyncSection />,
        about: () => <AboutSection />,
    }[shown]();
    const mode = windowed ? 'is-window' : '';

    return <EditorWindow windowed={windowed} label="settings" windowClassName="settings-window" onRequestClose={onBack}
        closeNestedLayer={() => { if (!photo) return false; setPhoto(null); return true; }}>
        <div ref={root} tabIndex={-1} className="settings">
            {!windowed && <BarColor color="var(--set-page)" />}
            {(windowed || !shown) && <nav key="list" className={`set-pane is-list ${mode}`} aria-label="settings">
                <div className="set-bar">
                    {!windowed && <button type="button" className="set-icon-button" aria-label="back" onClick={onBack}><ArrowLeft size={24} aria-hidden="true" /></button>}
                    <h1>settings</h1>
                </div>
                <button type="button" className="set-profile" aria-current={shown === 'account' ? 'page' : undefined} onClick={() => open('account')}>
                    <CookieAvatar name={user!.name || user!.email} picture={user!.picture} size={68} />
                    <span className="set-text"><span className="set-profile-name user-text">{user!.name}</span><span className="set-sub user-text">{user!.email}</span></span>
                </button>
                {groups.map(items => <SettingsGroup key={items[0].id}>
                    {items.map(item => <SettingsRow key={item.id} icon={item.icon} tone={item.tone} title={item.title} subtitle={item.status} selected={windowed && shown === item.id}
                        end={item.badge && <span className="set-badge">{item.badge}</span>} onClick={() => open(item.id)} />)}
                </SettingsGroup>)}
            </nav>}
            {content && <main key={shown} className={`set-pane is-detail ${mode}`}>
                {!windowed && <div className="set-bar"><button type="button" className="set-icon-button" aria-label="back to settings" onClick={backToList}><ArrowLeft size={24} aria-hidden="true" /></button></div>}
                <div className="set-section">{content}</div>
            </main>}
            {windowed && <button type="button" className="set-icon-button set-close" aria-label="close" onClick={onBack}><X size={24} aria-hidden="true" /></button>}
        </div>
        {photo && <AvatarCropModal imageSrc={photo} onCropComplete={blob => void savePhoto(blob)} onCancel={() => setPhoto(null)} />}
    </EditorWindow>;
}
