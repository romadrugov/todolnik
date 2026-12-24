import React, { useEffect, useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { useStore } from '../../context/AppContext';
import type { List, ListCollaborator, ListRole } from '../../types';
import { SettingsButton, SettingsConfirm, SettingsGroup, SettingsHeading, SettingsHint, SettingsRow, SettingsTitle } from '../../components/settings/ui';

export interface InvitesState {
    items: ListCollaborator[];
    failed: boolean;
    remove: (id: string) => void;
    reload: () => void;
}
const ROLE: Record<ListRole, string> = { view: 'view only', edit: 'can edit', admin: 'can edit tasks and the list' };
const INVITE_ROLE: Record<ListRole, string> = {
    view: 'you will be able to see tasks', edit: 'you will be able to edit tasks', admin: 'you will be able to edit tasks and the list itself',
};
export const splitSharedLists = (lists: List[], userId?: string) => {
    // A list just created offline has no owner yet.
    const mine = (list: List) => (list.ownerId ?? list.userId ?? userId) === userId;
    return { withMe: lists.filter(list => !mine(list)), byMe: lists.filter(list => mine(list) && list.isShared) };
};
const nameOf = (person?: ListCollaborator) => person?.userName || person?.userEmail;

function Invite({ invite, onDone }: { invite: ListCollaborator; onDone: () => void }) {
    const { acceptInvite, declineInvite, refreshUserData } = useStore();
    const [busy, setBusy] = useState(false);
    const [declining, setDeclining] = useState(false);
    const [failed, setFailed] = useState(false);
    const listName = invite.listName ?? 'a list';
    const run = async (action: () => Promise<void>) => {
        setBusy(true);
        setFailed(false);
        try { await action(); onDone(); }
        catch { setFailed(true); setBusy(false); }
    };
    if (declining) return <SettingsConfirm title="decline the invite?" text={<>you will not see <span className="user-text">«{listName}»</span>. you can be invited again later.</>}>
        <SettingsButton variant="text" disabled={busy} onClick={() => setDeclining(false)}>cancel</SettingsButton>
        <SettingsButton disabled={busy} onClick={() => void run(() => declineInvite(invite.id))}>decline</SettingsButton>
        {failed && <SettingsHint error>could not decline. please try again.</SettingsHint>}
    </SettingsConfirm>;
    return <div className="set-note set-invite">
        <span className="set-note-title"><span className="user-text">{invite.invitedByName ?? 'Someone'}</span> invites you to <span className="user-text">«{listName}»</span></span>
        <span className="set-sub" role={failed ? 'alert' : undefined}>{failed ? 'could not accept. please try again.' : INVITE_ROLE[invite.role]}</span>
        <div className="set-actions">
            <SettingsButton variant="text" disabled={busy} onClick={() => setDeclining(true)}>decline</SettingsButton>
            <SettingsButton disabled={busy} onClick={() => void run(async () => {
                await acceptInvite(invite.id);
                // The list itself may arrive a little later with the next sync.
                await refreshUserData([invite.listId]).catch(() => undefined);
            })}>{busy ? 'joining' : 'accept'}</SettingsButton>
        </div>
    </div>;
}

export default function SharedListsSection({ invites }: { invites: InvitesState }) {
    const { lists, user, getListCollaborators } = useStore();
    const { withMe, byMe } = useMemo(() => splitSharedLists(lists, user?.id), [lists, user?.id]);
    const [people, setPeople] = useState<Record<string, ListCollaborator[]>>({});
    const shared = [...withMe, ...byMe];
    const key = shared.map(list => list.id).join();

    useEffect(() => {
        let active = true;
        for (const list of shared) {
            getListCollaborators(list.id, list.ownerId ?? undefined).then(
                members => { if (active) setPeople(current => ({ ...current, [list.id]: members })); },
                () => undefined, // Names are optional; the list itself is already shown.
            );
        }
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    const received = (list: List) => {
        const members = people[list.id] ?? list.collaborators ?? [];
        const owner = nameOf(people[list.id]?.find(member => member.isOwner));
        const role = members.find(member => !member.isOwner && member.userId === user?.id)?.role;
        return <>{owner && <>from <span className="user-text">{owner}</span></>}{owner && role && ', '}{role && ROLE[role]}</>;
    };
    const given = (list: List) => {
        const members = (people[list.id] ?? []).filter(member => !member.isOwner && member.userId !== user?.id && member.status !== 'declined');
        return members.length > 0 && <span className="user-text">{members.map(member => (nameOf(member) ?? '…') + (member.status === 'pending' ? ' (invited)' : '')).join(', ')}</span>;
    };
    const group = (title: string, items: List[], subtitle: (list: List) => React.ReactNode) => items.length > 0 && <>
        <SettingsHeading>{title}</SettingsHeading>
        <SettingsGroup>
            {items.map(list => <SettingsRow key={list.id} icon={Users} tone="tertiary" title={<span className="user-text">{list.name}</span>} subtitle={subtitle(list)} />)}
        </SettingsGroup>
    </>;

    return <>
        <SettingsTitle>shared lists</SettingsTitle>
        {invites.items.map(invite => <Invite key={invite.id} invite={invite} onDone={() => invites.remove(invite.id)} />)}
        {invites.failed && <SettingsConfirm title="could not check for invites" text="look at your connection and try again.">
            <SettingsButton onClick={invites.reload}>try again</SettingsButton>
        </SettingsConfirm>}
        {group('shared with you', withMe, received)}
        {group('you share', byMe, given)}
        {shared.length === 0 && invites.items.length === 0 && <SettingsGroup>
            <SettingsRow icon={Users} tone="tertiary" title="no shared lists yet" subtitle="plan together: share a list with family or friends" />
        </SettingsGroup>}
        <SettingsHint>to share a list, open its menu and choose people & access.</SettingsHint>
    </>;
}
