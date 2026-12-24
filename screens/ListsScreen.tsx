import InitialDataState from '../components/InitialDataState';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../context/AppContext';
import type { List } from '../types';
import { ArrowLeft, ArrowRight, Pencil, Plus } from 'lucide-react';
import PeopleSheet from '../components/feed/PeopleSheet';
import { badgeShape, People } from '../components/feed/ui';
import { isPlainDueSatisfiedByCompletions } from '../utils/dateUtils';
import ListStarter from '../components/start/ListStarter';
import { LIST_IDEAS, useCreateLists } from '../components/start/starters';
import { logger } from '../utils/logger';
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
        getListRole,
        removeListFromView,
    } = useStore();
    const [listToEdit, setListToEdit] = useState<List | null>(null);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
    const [isCollabDialogOpen, setIsCollabDialogOpen] = useState(false);

    const { isCreating, create } = useCreateLists();
    const [picked, setPicked] = useState<string[]>([]);
    const [createError, setCreateError] = useState('');
    const createPicked = async () => {
        setCreateError('');
        try {
            await create(LIST_IDEAS.filter(idea => picked.includes(idea.name)));
        } catch (reason) {
            logger.error('Failed to create the first lists', reason, 'ListsScreen');
            setCreateError('not all lists were created. try again.');
        }
    };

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
            {isCollabDialogOpen && listToEdit && <PeopleSheet list={listToEdit} isOwner={isOwner(listToEdit)} onClose={() => setIsCollabDialogOpen(false)}
                onLeft={() => {
                    removeListFromView(listToEdit.id);
                    setIsCollabDialogOpen(false);
                    handleDialogClose();
                }} />}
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
                    ) : sortedLists.length === 0 || isCreating ? (
                        <div className="st-empty-lists">
                            <p>a list gathers tasks of one kind and gives them its color. pick a few to start with</p>
                            <ListStarter isLarge picked={picked} isCreating={isCreating} error={createError} onOwn={() => setIsAddDialogOpen(true)} onCreate={createPicked}
                                onToggle={name => setPicked(current => current.includes(name) ? current.filter(item => item !== name) : [...current, name])} />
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
                    
                    {sortedLists.length > 0 && !isCreating && tasks.length === 0 && (
                        <div className="fd-tone tone-primary st-next">
                            <p>now the first task</p>
                            <button type="button" className="fd-pill is-on" onClick={onBack}>{unified ? 'go to today' : 'go to tasks'}<ArrowRight size={20} aria-hidden="true" /></button>
                        </div>
                    )}
                </div>
            </div>
            {dialogs}
        </div>
    );
};

export default ListsScreen;
