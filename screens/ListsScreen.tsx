import InitialDataState from '../components/InitialDataState';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../context/AppContext';
import type { List, ListCollaborator, ListRole } from '../types';

/** Format: something@something.something */
function isValidEmail(value: string): boolean {
    const t = value.trim();
    return t.length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t);
}
import { ArrowLeft, Pencil, Plus } from 'lucide-react';
import { badgeShape, People } from '../components/feed/ui';
import { isPlainDueSatisfiedByCompletions } from '../utils/dateUtils';
import ListEditor from '../components/editor/ListEditor';
import { feedTone } from '../utils/listColors';
import { getScrollPosition } from '../utils/scrollPosition';

interface ListsScreenProps {
    /** When set, open Edit list dialog for this list (e.g. after navigating from Tasks "Edit list") */
    openEditListId?: string | null;
    onConsumedEditListId?: () => void;
    onSelectList: (listId: string) => void;
    onBack: () => void;
    /** Only render edit/collab dialogs over current view (e.g. over Tasks), no list content */
    dialogOnly?: boolean;
    unified?: boolean;
    /** Desktop: the list editor is a window over the current screen. */
    windowed?: boolean;
}

const ListsScreen: React.FC<ListsScreenProps> = ({ onSelectList, onBack, openEditListId, onConsumedEditListId, dialogOnly, unified = false, windowed = false }) => {
    const {
        lists,
        tasks,
        initialDataStatus,
        user,
        getListCollaborators,
        getListRole,
        inviteUser,
        updateCollaboratorRole,
        removeCollaborator,
        leaveList,
        removeListFromView,
    } = useStore();
    const [listToEdit, setListToEdit] = useState<List | null>(null);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
    const [isCollabDialogOpen, setIsCollabDialogOpen] = useState(false);

    const sortedLists = [...lists].sort((a, b) => a.position - b.position);

    // When openEditListId is set (from Tasks "Edit list" or after navigating to Lists), open edit dialog
    useEffect(() => {
        if (!openEditListId || lists.length === 0) return;
        const list = lists.find((l) => l.id === openEditListId);
        if (list) {
            setListToEdit(list);
            setIsEditDialogOpen(true);
        }
        // When on Lists screen we consume the id so URL/state doesn't keep it; when dialogOnly we keep id until dialog closes
        if (!dialogOnly) onConsumedEditListId?.();
    }, [openEditListId, lists, onConsumedEditListId, dialogOnly]);

    const handleEditList = async (list: List) => {
        setListToEdit(list);
        const owner = isOwner(list);
        if (owner) {
            setIsEditDialogOpen(true);
            return;
        }
        if (!user?.id) {
            setIsEditDialogOpen(true);
            return;
        }
        try {
            const role = await getListRole(list.id, user.id);
            const canEditList = role === 'admin';
            if (canEditList) {
                setIsEditDialogOpen(true);
            } else {
                setIsCollabDialogOpen(true);
            }
        } catch {
            setIsCollabDialogOpen(true);
        }
    };

    const isOwner = (list: List | null) =>
        !!list && !!user?.id && (list.ownerId === user.id || list.userId === user.id);
    
    const getTaskCountForList = (listId: string) => {
        return tasks.filter(task => task.listId === listId).length;
    };
    const countOpenTasks = (listId: string) => tasks.filter(task =>
        task.listId === listId && (task.repeat || !isPlainDueSatisfiedByCompletions(task.dueDate, task.completedOn))).length;
    
    const handleDialogClose = () => {
        setIsEditDialogOpen(false);
        setIsAddDialogOpen(false);
        setListToEdit(null);
        onConsumedEditListId?.();
    };

    // Restore scroll position when component mounts (skip when dialogOnly — we're overlaying Tasks)
    useEffect(() => {
        if (dialogOnly) return;
        // Find the main scroll container (same as used in App.tsx)
        const mainElement = document.querySelector('main.flex-grow.overflow-y-auto') as HTMLElement;
        if (mainElement) {
            const savedPosition = getScrollPosition('lists');
            if (savedPosition) {
                // Use requestAnimationFrame to ensure DOM is ready
                requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                        const element = document.querySelector('main.flex-grow.overflow-y-auto') as HTMLElement;
                        if (element && savedPosition) {
                            element.scrollTop = savedPosition.scrollTop;
                            if (savedPosition.scrollLeft !== undefined) {
                                element.scrollLeft = savedPosition.scrollLeft;
                            }
                        }
                    });
                });
            }
        }
    }, [dialogOnly]);

    // Above everything else, whatever screen the editor was opened from.
    const dialogs = createPortal(
        <div className="relative z-40">
            {(isAddDialogOpen || (isEditDialogOpen && listToEdit)) && (
                <ListEditor
                    key={isAddDialogOpen ? 'new' : listToEdit!.id}
                    list={isAddDialogOpen ? null : lists.find(list => list.id === listToEdit!.id) ?? listToEdit}
                    taskCount={listToEdit ? getTaskCountForList(listToEdit.id) : 0}
                    isOwner={isAddDialogOpen || isOwner(listToEdit)}
                    windowed={windowed}
                    onDone={handleDialogClose}
                    onOpenPeople={() => setIsCollabDialogOpen(true)}
                    onClosePeople={isCollabDialogOpen ? () => setIsCollabDialogOpen(false) : undefined}
                />
            )}
            <ListCollaborationDialog
                isOpen={isCollabDialogOpen}
                list={listToEdit}
                onClose={() => setIsCollabDialogOpen(false)}
                isOwner={isOwner(listToEdit)}
                loadCollaborators={getListCollaborators}
                inviteUser={inviteUser}
                updateRole={updateCollaboratorRole}
                removeCollaborator={removeCollaborator}
                leaveList={leaveList}
                onLeftList={(listId) => {
                    removeListFromView(listId);
                    setIsCollabDialogOpen(false);
                    handleDialogClose();
                }}
            />
        </div>,
        document.body
    );
    // When opened from Tasks "Edit list", render only dialogs over the current view
    if (dialogOnly) return dialogs;

    return (
        <div className="relative">
            <header className="sticky top-0 z-20 flex items-center gap-1 px-2 py-2 bg-surface-light dark:bg-surface-dark">
                <button type="button" onClick={onBack} className="fd-icon" aria-label="back"><ArrowLeft size={24} aria-hidden="true" /></button>
                <h1 className="fd-title">lists</h1>
            </header>
            <div className="px-4 pt-2">
                <div className="space-y-3 pb-24">
                    {sortedLists.length === 0 && initialDataStatus !== 'ready' ? (
                        <InitialDataState status={initialDataStatus} />
                    ) : sortedLists.length === 0 ? (
                        // Empty state: No lists at all
                        <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                            <div className="relative mb-6">
                                <div className="w-20 h-20 rounded-full bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                                    </svg>
                                </div>
                            </div>
                            <h3 className="text-title-large font-semibold text-on-surface-light dark:text-on-surface-dark mb-2">
                                Create your first list
                            </h3>
                            <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark mb-6 max-w-sm">
                                Lists help you organize your tasks. Create different lists for work, personal, shopping, or any category you need.
                            </p>
                            <div className="space-y-3 w-full max-w-sm">
                                <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-2xl p-4 text-left">
                                    <div className="flex items-start space-x-3">
                                        <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center">
                                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                            </svg>
                                        </div>
                                        <div className="flex-1">
                                            <p className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark mb-1">
                                                Why use lists?
                                            </p>
                                            <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                                Organize tasks by project, category, or priority. Each list can have its own color to make it easy to identify at a glance.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                                <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-2xl p-4 text-left">
                                    <div className="flex items-start space-x-3">
                                        <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center">
                                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                                            </svg>
                                        </div>
                                        <div className="flex-1">
                                            <p className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark mb-1">
                                                get started
                                            </p>
                                            <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                                tap the &quot;create list&quot; button below to create your first list. you can rename it, change its color, and add tasks to it.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setIsAddDialogOpen(true)}
                                    className="w-full px-6 py-3 rounded-2xl bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-medium hover:opacity-90 transition-opacity shadow-lg shadow-primary-light/20 dark:shadow-primary-dark/20 flex items-center justify-center space-x-2"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                                    </svg>
                                    <span>create list</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="fd-lists">
                            {sortedLists.map((list, i) => {
                                const open = countOpenTasks(list.id);
                                const total = getTaskCountForList(list.id);
                                const people = (list.sharedWithAvatars ?? []).map(person => person.userId === user?.id ? { ...person, avatarUrl: user?.picture } : person);
                                return <section key={list.id} className={`${feedTone(list.color)} fd-list-card`} style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
                                    <span className={`fd-shape fd-num ${open ? badgeShape(list.id) : 'shape-burst'}`} aria-hidden="true">{open}</span>
                                    <button type="button" className="fd-icon" aria-label={`Edit ${list.name}`} onClick={() => handleEditList(list)}><Pencil size={20} aria-hidden="true" /></button>
                                    <h2><button type="button" className="fd-cover user-text" onClick={() => onSelectList(list.id)}><span>{list.name}</span></button></h2>
                                    <p className="fd-note flex items-center">
                                        {open ? `${open} open` : total ? 'all done' : 'no tasks yet'}
                                        {people.some(person => person.userId !== user?.id) && <People people={people} title="people with access" />}
                                    </p>
                                </section>;
                            })}
                            <button type="button" className="fd-list-card is-new" aria-label="create new list" onClick={() => setIsAddDialogOpen(true)}
                                style={{ animationDelay: `${Math.min(sortedLists.length, 8) * 45}ms` }}>
                                <span className="fd-shape shape-circle"><Plus size={32} aria-hidden="true" /></span>
                                <span className="text-lg font-medium">new list</span>
                            </button>
                        </div>
                    )}
                    
                    {/* Show hint to create first task if lists exist but no tasks */}
                    {sortedLists.length > 0 && tasks.length === 0 && (
                        <div className="mt-6 bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-2xl p-5 border-2 border-dashed border-primary-light/30 dark:border-primary-dark/30">
                            <div className="flex items-start space-x-4">
                                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                                    </svg>
                                </div>
                                <div className="flex-1">
                                    <h4 className="text-title-medium font-semibold text-on-surface-light dark:text-on-surface-dark mb-1">
                                        Great! Now create your first task
                                    </h4>
                                    <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark mb-4">
                                        You've created your first list! Go to {unified ? 'today' : 'the tasks tab'} to add tasks and start organizing your day.
                                    </p>
                                    <button
                                        onClick={onBack}
                                        className="w-full px-4 py-3 rounded-xl bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-medium hover:opacity-90 transition-opacity shadow-md shadow-primary-light/20 dark:shadow-primary-dark/20 flex items-center justify-center space-x-2"
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                                        </svg>
                                        <span>{unified ? 'go to today' : 'go to tasks'}</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
            {dialogs}
        </div>
    );
};

// Role icons (Heroicons outline) — no emoji in UI
const RoleIconView = ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
);
const RoleIconAdmin = ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
);
const RoleIconEdit = ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" />
    </svg>
);
const RoleIcon = ({ role, className }: { role: ListRole; className?: string }) => {
    if (role === 'view') return <RoleIconView className={className} />;
    if (role === 'admin') return <RoleIconAdmin className={className} />;
    return <RoleIconEdit className={className} />;
};

const ListCollaborationDialog: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    list: List | null;
    isOwner: boolean;
    loadCollaborators: (listId: string, ownerId?: string) => Promise<ListCollaborator[]>;
    inviteUser: (listId: string, email: string, role: ListRole) => Promise<ListCollaborator>;
    updateRole: (listId: string, userId: string, newRole: ListRole) => Promise<void>;
    removeCollaborator: (listId: string, userId: string) => Promise<void>;
    leaveList: (listId: string) => Promise<void>;
    onLeftList?: (listId: string) => void;
}> = ({ isOpen, onClose, list, isOwner, loadCollaborators, inviteUser, updateRole, removeCollaborator, leaveList, onLeftList }) => {
    const [email, setEmail] = useState('');
    const [role, setRole] = useState<ListRole>('view');
    const [items, setItems] = useState<ListCollaborator[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [removeConfirm, setRemoveConfirm] = useState<{ userId: string; label: string } | null>(null);
    const [leaveConfirm, setLeaveConfirm] = useState(false);
    // Custom role dropdowns (like TaskItem three-dots menu)
    const [inviteRoleMenuOpen, setInviteRoleMenuOpen] = useState(false);
    const [inviteRoleMenuPosition, setInviteRoleMenuPosition] = useState<{ top: number; left: number } | null>(null);
    const [participantRoleMenu, setParticipantRoleMenu] = useState<{ userId: string; top: number; left: number } | null>(null);
    const inviteRoleButtonRef = useRef<HTMLButtonElement>(null);
    const inviteEmailInputRef = useRef<HTMLInputElement>(null);
    const inviteRoleMenuRef = useRef<HTMLDivElement>(null);
    const participantRoleMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isOpen || !list) return;
        setIsLoading(true);
        setError(null);
        loadCollaborators(list.id, list.ownerId)
            .then(setItems)
            .catch((err) => setError(err?.message || 'Failed to load collaborators'))
            .finally(() => setIsLoading(false));
    }, [isOpen, list, loadCollaborators]);

    // Close role menus when dialog closes
    useEffect(() => {
        if (!isOpen) {
            setInviteRoleMenuOpen(false);
            setInviteRoleMenuPosition(null);
            setParticipantRoleMenu(null);
        }
    }, [isOpen]);

    // Close role menus on click outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (inviteRoleMenuOpen && inviteRoleMenuRef.current && !inviteRoleMenuRef.current.contains(target) &&
                inviteRoleButtonRef.current && !inviteRoleButtonRef.current.contains(target)) {
                setInviteRoleMenuOpen(false);
                setInviteRoleMenuPosition(null);
            }
            if (participantRoleMenu && participantRoleMenuRef.current && !participantRoleMenuRef.current.contains(target) &&
                !(target as HTMLElement).closest?.('[data-participant-role-button]')) {
                setParticipantRoleMenu(null);
            }
        };
        if (inviteRoleMenuOpen || participantRoleMenu) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [inviteRoleMenuOpen, participantRoleMenu]);

    // Update invite role menu position on scroll/resize
    useEffect(() => {
        if (!inviteRoleMenuOpen || !inviteRoleButtonRef.current || !inviteEmailInputRef.current) return;
        const update = () => {
            if (inviteRoleButtonRef.current && inviteEmailInputRef.current) {
                const btnRect = inviteRoleButtonRef.current.getBoundingClientRect();
                const inputLeft = inviteEmailInputRef.current.getBoundingClientRect().left;
                setInviteRoleMenuPosition({ top: btnRect.bottom + 4, left: inputLeft });
            }
        };
        window.addEventListener('scroll', update, true);
        window.addEventListener('resize', update);
        return () => {
            window.removeEventListener('scroll', update, true);
            window.removeEventListener('resize', update);
        };
    }, [inviteRoleMenuOpen]);

    if (!isOpen || !list) return null;

    const handleInvite = async () => {
        const trimmed = email.trim();
        if (!trimmed) return;
        if (!isValidEmail(trimmed)) {
            setError('Please enter a valid email address (e.g. name@example.com)');
            return;
        }
        setIsLoading(true);
        setError(null);
        try {
            await inviteUser(list.id, trimmed, role);
            const refreshed = await loadCollaborators(list.id, list.ownerId);
            setItems(refreshed);
            setEmail('');
        } catch (err: any) {
            setError(err?.message || 'Failed to invite user');
        } finally {
            setIsLoading(false);
        }
    };

    const handleRoleChange = async (userId: string, newRole: ListRole) => {
        try {
            await updateRole(list.id, userId, newRole);
            setItems((prev) => prev.map((c) => (c.userId === userId ? { ...c, role: newRole } : c)));
        } catch (err: any) {
            setError(err?.message || 'Failed to update role');
        }
    };

    const handleRemoveClick = (userId: string) => {
        const c = items.find((x) => x.userId === userId);
        setRemoveConfirm({ userId, label: c?.userEmail || c?.userName || c?.userId || 'this user' });
    };

    const handleRemoveConfirm = async () => {
        if (!removeConfirm) return;
        try {
            await removeCollaborator(list.id, removeConfirm.userId);
            setItems((prev) => prev.filter((c) => c.userId !== removeConfirm.userId));
            setRemoveConfirm(null);
        } catch (err: any) {
            setError(err?.message || 'Failed to remove collaborator');
        }
    };

    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out">
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-md w-full space-y-5 animate-scale-in max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between">
                    <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">
                        People & access
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors duration-200 cursor-pointer"
                        aria-label="Close"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                {isOwner && (
                    <div className="p-4 rounded-2xl bg-surface-container-low-light dark:bg-surface-container-low-dark space-y-3">
                        <span className="text-title-small text-on-surface-variant-light dark:text-on-surface-variant-dark block">
                            Invite by email
                        </span>
                        <label htmlFor="collab-invite-email" className="sr-only">email</label>
                        <div className="flex flex-col sm:flex-row gap-3">
                            <input
                                ref={inviteEmailInputRef}
                                id="collab-invite-email"
                                type="email"
                                value={email}
                                onChange={(e) => {
                                setEmail(e.target.value);
                                if (error) setError(null);
                            }}
                                placeholder="email@example.com"
                                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-outline-light/30 dark:border-outline-dark/30 bg-surface-light dark:bg-surface-dark text-on-surface-light dark:text-on-surface-dark placeholder:text-on-surface-variant-light/60 dark:placeholder:text-on-surface-variant-dark/60 outline-none focus:ring-2 focus:ring-primary-light dark:focus:ring-primary-dark focus:border-transparent transition-shadow duration-200"
                            />
                            <div className="flex items-center gap-2 sm:gap-0 sm:flex-row">
                                <span className="hidden sm:inline text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark shrink-0">role:</span>
                                <button
                                    ref={inviteRoleButtonRef}
                                    type="button"
                                    onClick={() => {
                                        if (inviteRoleButtonRef.current && inviteEmailInputRef.current) {
                                            const btnRect = inviteRoleButtonRef.current.getBoundingClientRect();
                                            const inputLeft = inviteEmailInputRef.current.getBoundingClientRect().left;
                                            setInviteRoleMenuPosition({ top: btnRect.bottom + 4, left: inputLeft });
                                            setInviteRoleMenuOpen((open) => !open);
                                            setParticipantRoleMenu(null);
                                        }
                                    }}
                                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-outline-light/30 dark:border-outline-dark/30 bg-surface-light dark:bg-surface-dark cursor-pointer min-w-[7rem] hover:bg-surface-variant-light/20 dark:hover:bg-surface-variant-dark/20 transition-colors"
                                    title="Viewer: view only · Editor: full edit · Admin: can add/complete tasks"
                                    aria-haspopup="listbox"
                                    aria-expanded={inviteRoleMenuOpen}
                                >
                                    <RoleIcon role={role} className="w-4 h-4 text-on-surface-variant-light dark:text-on-surface-variant-dark shrink-0" />
                                    <span className="text-body-medium text-on-surface-light dark:text-on-surface-dark flex-1 text-left">{role === 'view' ? 'Viewer' : role === 'admin' ? 'Admin' : 'Editor'}</span>
                                    <svg xmlns="http://www.w3.org/2000/svg" className={`h-4 w-4 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform ${inviteRoleMenuOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="m19 9-7 7-7-7" />
                                    </svg>
                                </button>
                                {inviteRoleMenuOpen && inviteRoleMenuPosition && createPortal(
                                    <div
                                        className="fixed rounded-xl shadow-xl ring-1 ring-black/10 dark:ring-white/10 w-36 py-1"
                                        style={{
                                            backgroundColor: 'var(--color-surface)',
                                            zIndex: 9999,
                                            top: `${inviteRoleMenuPosition.top}px`,
                                            left: `${inviteRoleMenuPosition.left}px`,
                                        }}
                                        ref={inviteRoleMenuRef}
                                        role="listbox"
                                    >
                                        {(['view', 'edit', 'admin'] as const).map((r) => (
                                            <button
                                                key={r}
                                                type="button"
                                                role="option"
                                                aria-selected={role === r}
                                                onClick={() => {
                                                    setRole(r);
                                                    setInviteRoleMenuOpen(false);
                                                    setInviteRoleMenuPosition(null);
                                                }}
                                                className="flex items-center gap-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                                            >
                                                <RoleIcon role={r} className="w-4 h-4 shrink-0" />
                                                <span>{r === 'view' ? 'Viewer' : r === 'admin' ? 'Admin' : 'Editor'}</span>
                                                {role === r && (
                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 ml-auto text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                    </svg>
                                                )}
                                            </button>
                                        ))}
                                    </div>,
                                    document.body
                                )}
                            </div>
                        </div>
                        <button
                            type="button"
                            data-no-bg-change
                            onClick={handleInvite}
                            disabled={!email.trim() || !isValidEmail(email.trim()) || isLoading}
                            className="w-full px-4 py-2.5 rounded-xl bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-medium hover:opacity-90 active:opacity-95 disabled:opacity-60 disabled:cursor-not-allowed transition-opacity duration-200 cursor-pointer flex items-center justify-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-primary-light dark:focus-visible:ring-primary-dark focus-visible:ring-offset-2 focus-visible:ring-offset-surface-light dark:focus-visible:ring-offset-surface-dark"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                            </svg>
                            Invite
                        </button>
                    </div>
                )}

                {error && (
                    <div className="px-3 py-2 rounded-xl bg-error-container-light/50 dark:bg-error-container-dark/50 text-body-small text-error-light dark:text-error-dark" role="alert">
                        {error}
                    </div>
                )}

                <div className="space-y-2">
                    <h3 className="text-title-small text-on-surface-variant-light dark:text-on-surface-variant-dark px-0.5">
                        People with access
                    </h3>
                    {isLoading && (
                        <div className="py-6 text-center text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                            Loading…
                        </div>
                    )}
                    {!isLoading && items.length === 0 && (
                        <div className="py-6 text-center text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark rounded-2xl bg-surface-container-low-light/50 dark:bg-surface-container-low-dark/50">
                            No one yet. Invite someone by email above.
                        </div>
                    )}
                    {!isLoading && items.map((c) => (
                        <div
                            key={c.id}
                            className="flex items-center gap-3 p-3 rounded-2xl bg-surface-container-low-light dark:bg-surface-container-low-dark transition-colors duration-200"
                        >
                            <div className="w-10 h-10 rounded-full overflow-hidden bg-surface-variant-light dark:bg-surface-variant-dark flex-shrink-0 ring-2 ring-surface-light dark:ring-surface-dark">
                                {c.userPicture ? (
                                    <img src={c.userPicture} alt="" className="w-full h-full object-cover" />
                                ) : (
                                    <span className="w-full h-full flex items-center justify-center text-body-medium font-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                        {(c.userName || c.userEmail || '?').slice(0, 1).toUpperCase()}
                                    </span>
                                )}
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-body-medium text-on-surface-light dark:text-on-surface-dark truncate">
                                    <span className="user-text">{c.userName || c.userEmail || c.userId}</span>
                                </p>
                                {isOwner && (
                                    <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                        {c.isOwner ? 'Owner' : c.status === 'accepted' ? 'Accepted' : c.status}
                                    </p>
                                )}
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                                {c.isOwner ? (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-variant-light/60 dark:bg-surface-variant-dark/60 text-body-small font-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                        Owner
                                    </span>
                                ) : isOwner ? (
                                    <>
                                        <button
                                            type="button"
                                            data-participant-role-button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (participantRoleMenu?.userId === c.userId) {
                                                    setParticipantRoleMenu(null);
                                                    return;
                                                }
                                                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                                setParticipantRoleMenu({ userId: c.userId, top: rect.bottom + 4, left: rect.right - 140 });
                                                setInviteRoleMenuOpen(false);
                                                setInviteRoleMenuPosition(null);
                                            }}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-outline-light/40 dark:border-outline-dark/40 bg-surface-light dark:bg-surface-dark cursor-pointer hover:bg-surface-variant-light/30 dark:hover:bg-surface-variant-dark/30 transition-colors duration-200"
                                            aria-label="Access role"
                                            aria-haspopup="listbox"
                                            aria-expanded={participantRoleMenu?.userId === c.userId}
                                        >
                                            <RoleIcon role={c.role} className="w-4 h-4 shrink-0" />
                                            <span className="text-body-small">{c.role === 'view' ? 'Viewer' : c.role === 'admin' ? 'Admin' : 'Editor'}</span>
                                            <svg xmlns="http://www.w3.org/2000/svg" className={`h-3.5 w-3.5 opacity-70 transition-transform ${participantRoleMenu?.userId === c.userId ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m19 9-7 7-7-7" />
                                            </svg>
                                        </button>
                                        {participantRoleMenu?.userId === c.userId && participantRoleMenu && createPortal(
                                            <div
                                                className="fixed rounded-xl shadow-xl ring-1 ring-black/10 dark:ring-white/10 w-36 py-1"
                                                style={{
                                                    backgroundColor: 'var(--color-surface)',
                                                    zIndex: 9999,
                                                    top: `${participantRoleMenu.top}px`,
                                                    left: `${participantRoleMenu.left}px`,
                                                }}
                                                ref={participantRoleMenuRef}
                                                role="listbox"
                                            >
                                                {(['view', 'edit', 'admin'] as const).map((r) => (
                                                    <button
                                                        key={r}
                                                        type="button"
                                                        role="option"
                                                        aria-selected={c.role === r}
                                                        onClick={() => {
                                                            handleRoleChange(c.userId, r);
                                                            setParticipantRoleMenu(null);
                                                        }}
                                                        className="flex items-center gap-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                                                    >
                                                        <RoleIcon role={r} className="w-4 h-4 shrink-0" />
                                                        <span>{r === 'view' ? 'Viewer' : r === 'admin' ? 'Admin' : 'Editor'}</span>
                                                        {c.role === r && (
                                                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 ml-auto text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                            </svg>
                                                        )}
                                                    </button>
                                                ))}
                                            </div>,
                                            document.body
                                        )}
                                    </>
                                ) : (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-variant-light/50 dark:bg-surface-variant-dark/50 text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark" title={c.role === 'view' ? 'viewer: view only' : c.role === 'admin' ? 'admin: can add and complete tasks' : 'editor: full edit'}>
                                        <RoleIcon role={c.role} className="w-4 h-4" />
                                        {c.role === 'view' ? 'viewer' : c.role === 'admin' ? 'admin' : 'editor'}
                                    </span>
                                )}
                                {isOwner && !c.isOwner && (
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveClick(c.userId)}
                                        className="p-2 rounded-full hover:bg-error-container-light/50 dark:hover:bg-error-container-dark/50 text-on-surface-variant-light dark:text-on-surface-variant-dark hover:text-error-light dark:hover:text-error-dark transition-colors duration-200 cursor-pointer"
                                        aria-label="remove access"
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                        </svg>
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>

                {!isOwner && list && (
                    <div className="pt-4 border-t border-outline-light/20 dark:border-outline-dark/20">
                        <button
                            type="button"
                            onClick={() => setLeaveConfirm(true)}
                            className="w-full px-4 py-2.5 rounded-xl text-body-medium font-medium text-error-light dark:text-error-dark bg-error-container-light/50 dark:bg-error-container-dark/50 hover:opacity-90 transition-opacity duration-200 cursor-pointer"
                        >
                            leave list
                        </button>
                    </div>
                )}
            </div>
            {leaveConfirm && list && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
                    <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4">
                        <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">leave list?</h2>
                        <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                            list «<span className="user-text">{list.name}</span>» will disappear from your lists. you can only get access again with a new invite.
                        </p>
                        <div className="flex justify-end gap-3 pt-2">
                            <button type="button" onClick={() => setLeaveConfirm(false)} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors duration-200 cursor-pointer">
                                cancel
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    try {
                                        await leaveList(list.id);
                                        onLeftList?.(list.id);
                                        setLeaveConfirm(false);
                                        onClose();
                                    } catch (err: unknown) {
                                        setError((err as Error)?.message || 'Failed to leave list');
                                    }
                                }}
                                className="px-4 py-2 rounded-full font-medium bg-error-light dark:bg-error-dark text-on-error-light dark:text-on-error-dark hover:opacity-90 transition-opacity duration-200 cursor-pointer"
                            >
                                leave
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {removeConfirm && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
                    <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4">
                        <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">remove access?</h2>
                        <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                            <span className="user-text">{removeConfirm.label}</span> will lose access to this list. this cannot be undone.
                        </p>
                        <div className="flex justify-end gap-3 pt-2">
                            <button type="button" onClick={() => setRemoveConfirm(null)} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors duration-200 cursor-pointer">
                                cancel
                            </button>
                            <button type="button" onClick={handleRemoveConfirm} className="px-4 py-2 rounded-full font-medium bg-error-light dark:bg-error-dark text-on-error-light dark:text-on-error-dark hover:opacity-90 transition-opacity duration-200 cursor-pointer">
                                remove
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ListsScreen;
