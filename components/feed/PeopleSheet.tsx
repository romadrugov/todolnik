import React, { useEffect, useState } from 'react';
import { Eye, LoaderCircle, LogOut, Pencil, ShieldCheck, UserMinus, type LucideIcon } from 'lucide-react';
import { useStore } from '../../context/AppContext';
import type { List, ListCollaborator, ListRole } from '../../types';
import { feedTone } from '../../utils/listColors';
import { logger } from '../../utils/logger';
import Sheet from './Sheet';
import { showSnack } from './snackbar';
import { Chevron, Fold } from './ui';

const ROLES: { role: ListRole; name: string; icon: LucideIcon; can: string }[] = [
    { role: 'view', name: 'viewer', icon: Eye, can: 'only sees the tasks' },
    { role: 'edit', name: 'editor', icon: Pencil, can: 'adds, changes and deletes tasks' },
    { role: 'admin', name: 'admin', icon: ShieldCheck, can: 'adds and changes tasks, renames the list, but cannot delete tasks' },
];
const roleName = (role: ListRole) => ROLES.find(item => item.role === role)?.name ?? role;
const STATUS = { pending: 'has not answered the invite yet', declined: 'declined the invite', accepted: '' };
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const RolePicker = ({ label, value, onChange }: { label: string; value: ListRole; onChange: (role: ListRole) => void }) => <div className="fd-roles">
    <div className="fd-group" role="group" aria-label={label}>
        {ROLES.map(({ role, name, icon: Icon }) => <button key={role} type="button" aria-pressed={role === value} onClick={() => { if (role !== value) onChange(role); }}>
            <Icon size={18} aria-hidden="true" />{name}
        </button>)}
    </div>
    <p className="fd-note">{ROLES.find(item => item.role === value)?.can}</p>
</div>;

const Face = ({ name, picture }: { name: string; picture?: string }) => {
    const [failed, setFailed] = useState<string>();
    return <span className="fd-face fd-shape fd-num shape-cookie" aria-hidden="true">
        {picture && failed !== picture ? <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setFailed(picture)} />
            : <span className="user-text">{([...name.trim()][0] ?? '?').toUpperCase()}</span>}
    </span>;
};

/** Who sees a list. Its owner invites people, changes their roles and removes them; the others can leave. */
export default function PeopleSheet({ list, isOwner, onClose, onLeft }: { list: List; isOwner: boolean; onClose: () => void; onLeft: () => void }) {
    const { user, getListCollaborators, inviteUser, updateCollaboratorRole, removeCollaborator, leaveList } = useStore();
    const [people, setPeople] = useState<ListCollaborator[] | null>(null);
    const [email, setEmail] = useState('');
    const [role, setRole] = useState<ListRole>('view');
    const [openId, setOpenId] = useState<string | null>(null);
    /** What the second tap is awaited for: a person's id or 'leave'. */
    const [sure, setSure] = useState<string | null>(null);
    const [isBusy, setIsBusy] = useState(false);
    const [error, setError] = useState('');

    const fail = (what: string, reason: unknown) => {
        logger.error(what, reason, 'PeopleSheet');
        setError(reason instanceof Error && reason.message ? reason.message : `${what}. try again.`);
    };
    useEffect(() => {
        let isCurrent = true;
        getListCollaborators(list.id, list.ownerId ?? undefined).then(
            items => { if (isCurrent) setPeople(items); },
            reason => { if (isCurrent) { setPeople([]); fail('could not load the people', reason); } },
        );
        return () => { isCurrent = false; };
    }, [list.id, list.ownerId, getListCollaborators]);

    const address = email.trim();
    const invite = async () => {
        if (isBusy || !isEmail(address)) return;
        setIsBusy(true);
        setError('');
        try {
            await inviteUser(list.id, address, role);
            setEmail('');
            showSnack('invite sent');
            // The invite is out, even when the fresh list does not come.
            await getListCollaborators(list.id, list.ownerId ?? undefined).then(setPeople, reason => fail('could not load the people', reason));
        } catch (reason) { fail('could not send the invite', reason); }
        finally { setIsBusy(false); }
    };
    const patchRole = (userId: string, next: ListRole) => setPeople(current => current && current.map(item => item.userId === userId ? { ...item, role: next } : item));
    const changeRole = async (person: ListCollaborator, next: ListRole) => {
        setError('');
        patchRole(person.userId, next);
        try { await updateCollaboratorRole(list.id, person.userId, next); }
        catch (reason) { patchRole(person.userId, person.role); fail('could not change the role', reason); }
    };
    /** The first tap asks, the second one acts. */
    const twice = (id: string, action: () => Promise<void>, what: string) => async () => {
        if (sure !== id) { setSure(id); return; }
        if (isBusy) return;
        setIsBusy(true);
        setError('');
        try { await action(); } catch (reason) { fail(what, reason); }
        finally { setIsBusy(false); setSure(null); }
    };
    const remove = (person: ListCollaborator) => twice(person.userId, async () => {
        await removeCollaborator(list.id, person.userId);
        setPeople(current => current && current.filter(item => item.userId !== person.userId));
    }, 'could not remove the person');
    const leave = twice('leave', async () => { await leaveList(list.id); onLeft(); }, 'could not leave the list');

    const others = people?.filter(person => !(isOwner && person.userId === user?.id)) ?? [];
    const notice = error && <p className="fd-error" role="alert">{error}</p>;
    return <Sheet label="people & access" className={feedTone(list.color)} onClose={onClose} footer={() => isOwner ? <>
        {notice}
        <button type="button" className="fd-main" disabled={isBusy || !isEmail(address)} onClick={() => void invite()}>
            {isBusy && !sure ? 'one moment' : !address ? 'type an email to invite' : isEmail(address) ? 'send invite' : 'finish the email'}
        </button>
    </> : <>
        {notice}
        {sure === 'leave' && <p className="fd-note pb-3">the list will disappear from your lists. only a new invite brings it back.</p>}
        <div className="fd-group">
            {sure === 'leave' && <button type="button" disabled={isBusy} onClick={() => setSure(null)}>stay</button>}
            <button type="button" className="is-danger" disabled={isBusy} onClick={() => void leave()}><LogOut size={18} aria-hidden="true" />{sure === 'leave' ? 'leave for good?' : 'leave list'}</button>
        </div>
    </>}>{() => <>
        <div>
            <h2>people & access</h2>
            <p className="fd-note user-text break-words">{list.name}</p>
        </div>
        {isOwner && <>
            <h3>invite</h3>
            <input className="fd-field" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" aria-label="email" placeholder="email@example.com" value={email}
                onChange={event => { setEmail(event.target.value); setError(''); }}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void invite(); } }} />
            <RolePicker label="role of the invited person" value={role} onChange={setRole} />
            <h3>who has access</h3>
        </>}
        <div className="fd-persons">
            {isOwner && user && <div><div className="fd-person">
                <Face name={user.name || user.email || 'you'} picture={user.picture} />
                <span className="is-grow"><b className="user-text">{user.name || user.email || 'you'}</b><small>you</small></span><span className="fd-role">owner</span>
            </div></div>}
            {others.map(person => {
                const name = person.userName || person.userEmail || 'someone';
                const note = [person.userId === user?.id ? 'you' : isOwner && person.userName ? <span className="user-text">{person.userEmail}</span> : '', isOwner && !person.isOwner ? STATUS[person.status] : ''].filter(Boolean);
                const body = <>
                    <Face name={name} picture={person.userPicture} />
                    <span className="is-grow"><b className="user-text">{name}</b>{note.map((item, i) => <small key={i}>{item}</small>)}</span>
                    <span className="fd-role">{person.isOwner ? 'owner' : roleName(person.role)}</span>
                </>;
                if (!isOwner || person.isOwner) return <div key={person.id}><div className="fd-person">{body}</div></div>;
                const isOpen = openId === person.userId;
                return <div key={person.id} className={isOpen ? 'is-open' : ''}>
                    <button type="button" className="fd-person" aria-expanded={isOpen} onClick={() => { setOpenId(isOpen ? null : person.userId); setSure(null); }}>{body}<Chevron open={isOpen} size={20} /></button>
                    <Fold open={isOpen}><div className="fd-person-more">
                        <RolePicker label={`role of ${name}`} value={person.role} onChange={next => void changeRole(person, next)} />
                        <button type="button" className={`fd-remove ${sure === person.userId ? 'is-sure' : ''}`} disabled={isBusy} onClick={() => void remove(person)()}>
                            <UserMinus size={18} aria-hidden="true" />{sure === person.userId ? 'remove from this list?' : 'remove access'}
                        </button>
                    </div></Fold>
                </div>;
            })}
        </div>
        {!people ? <LoaderCircle size={24} className="mx-auto animate-spin" aria-label="loading" />
            : isOwner && others.length === 0 && <p className="fd-note text-center">only you see this list so far</p>}
    </>}</Sheet>;
}
