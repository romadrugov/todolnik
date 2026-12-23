import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, LogOut, Pencil, Trash2 } from 'lucide-react';
import { useStore } from '../../context/AppContext';
import { CookieAvatar, SettingsButton, SettingsConfirm, SettingsGroup, SettingsHint, SettingsRow, SettingsTitle } from '../../components/settings/ui';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

interface Props {
    uploading: boolean;
    uploadError: string | null;
    onPickPhoto: (dataUrl: string) => void;
    onOpenExport: () => void;
}
export default function AccountSection({ uploading, uploadError, onPickPhoto, onOpenExport }: Props) {
    const { user, updateUser, logout, isLoggingOut, deleteAccount, pendingChanges, failedSyncCount } = useStore();
    const [draft, setDraft] = useState<string | null>(null);
    const [asking, setAsking] = useState<'signOut' | 'delete' | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const nameInput = useRef<HTMLInputElement>(null);
    const cancelled = useRef(false);
    const unsent = pendingChanges + failedSyncCount;

    const saveName = async () => {
        const name = draft?.trim();
        if (!cancelled.current && name && name !== user!.name) await updateUser({ full_name: name });
        cancelled.current = false;
        setDraft(null);
    };
    const pickPhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (!file.type.startsWith('image/')) return setError('please choose an image.');
        if (file.size > MAX_PHOTO_BYTES) return setError('the photo must be smaller than 5 MB.');
        setError(null);
        const reader = new FileReader();
        reader.onload = () => onPickPhoto(reader.result as string);
        reader.readAsDataURL(file);
    };
    const removeAccount = async () => {
        setDeleting(true);
        setError(null);
        const result = await deleteAccount();
        // On success the whole screen is replaced by the sign-in page.
        if (result.error) { setError(result.error.message); setDeleting(false); }
    };

    return <>
        <SettingsTitle>account</SettingsTitle>
        <div className="set-hero">
            <CookieAvatar name={user!.name || user!.email} picture={user!.picture} size={112} />
            <SettingsButton variant="tonal" disabled={uploading} onClick={() => fileInput.current?.click()}>
                {uploading ? <Loader2 size={18} className="set-spin" aria-hidden="true" /> : <ImagePlus size={18} aria-hidden="true" />}
                {uploading ? 'uploading' : 'change photo'}
            </SettingsButton>
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={pickPhoto} />
        </div>
        {(error || uploadError) && <SettingsHint error>{error || uploadError}</SettingsHint>}
        <SettingsGroup>
            <label className="set-row set-field">
                <span className="set-text">
                    <span className="set-sub">name</span>
                    <input ref={nameInput} aria-label="name" autoComplete="name" maxLength={80} value={draft ?? user!.name}
                        // Escape cancels the edit instead of closing the settings window.
                        data-editor-layer={draft !== null || undefined}
                        onChange={event => setDraft(event.target.value)} onBlur={() => void saveName()}
                        onKeyDown={event => {
                            if (event.key === 'Enter') nameInput.current?.blur();
                            if (event.key === 'Escape' && draft !== null) {
                                event.stopPropagation();
                                cancelled.current = true;
                                nameInput.current?.blur();
                            }
                        }} />
                </span>
                <span className="set-end"><Pencil size={20} aria-hidden="true" /></span>
            </label>
            <SettingsRow title={<span className="user-text">{user!.email}</span>} subtitle="signed in with google" />
        </SettingsGroup>
        <SettingsGroup>
            <SettingsRow icon={LogOut} title="sign out" subtitle="your data stays in the cloud" aria-expanded={asking === 'signOut'}
                onClick={() => setAsking(asking === 'signOut' ? null : 'signOut')} />
        </SettingsGroup>
        {asking === 'signOut' && <SettingsConfirm title="sign out on this device?"
            text={unsent > 0 ? `${unsent} change${unsent === 1 ? ' is' : 's are'} not in the cloud yet. they stay on this device and will be sent after you sign in here again.` : 'everything is saved in the cloud, nothing will be lost.'}>
            <SettingsButton variant="text" onClick={() => setAsking(null)}>cancel</SettingsButton>
            <SettingsButton disabled={isLoggingOut} onClick={() => void logout()}>{isLoggingOut ? 'signing out' : 'sign out'}</SettingsButton>
        </SettingsConfirm>}
        <SettingsGroup>
            <SettingsRow danger icon={Trash2} title="delete account" subtitle="permanently removes tasks, habits and photos" aria-expanded={asking === 'delete'}
                onClick={() => setAsking(asking === 'delete' ? null : 'delete')} />
        </SettingsGroup>
        {asking === 'delete' && <SettingsConfirm danger title="delete account forever?"
            text="this cannot be undone. lists you own will disappear for everyone you share them with. export your data first if you want a copy.">
            <SettingsButton variant="text" disabled={deleting} onClick={() => setAsking(null)}>cancel</SettingsButton>
            <SettingsButton variant="text" disabled={deleting} onClick={onOpenExport}>export first</SettingsButton>
            <SettingsButton variant="danger" disabled={deleting} onClick={() => void removeAccount()}>{deleting ? 'deleting' : 'delete forever'}</SettingsButton>
        </SettingsConfirm>}
    </>;
}
