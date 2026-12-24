import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../../context/AppContext';
import { useDesktopLayout } from '../../utils/useDesktopLayout';
import { feedTone } from '../../utils/listColors';
import { logger } from '../../utils/logger';
import ListEditor from '../editor/ListEditor';
import { taskFormOf, taskOfForm } from '../editor/taskForm';
import { Eater } from '../feed/DotEater';
import { showParty } from '../feed/snackbar';
import HabitIdeas from './HabitIdeas';
import ListStarter from './ListStarter';
import { LIST_IDEAS, useCreateLists, type HabitIdea } from './starters';

/** The eater of the day's progress and his menu: picked lists turn into bites, and he goes through them once they are created. */
const Lane = ({ picked, isEaten }: { picked: readonly string[]; isEaten: boolean }) => <div className={`st-lane ${isEaten ? 'is-eaten' : ''}`} aria-hidden="true">
    {LIST_IDEAS.map(({ name, shape, color }, i) => <i key={name} className={`${feedTone(color)} fd-shape ${picked.includes(name) ? `is-on ${shape}` : 'shape-circle'}`} style={{ '--i': i } as React.CSSProperties} />)}
    <i className="fd-shape shape-cookie st-last" />
    <span><Eater /></span>
</div>;

/** The home screen while there is nothing in it yet: a few lists, then the first task or habit. */
export default function FirstRun({ date, onAddTask, onAddHabit }: {
    date: string; onAddTask: () => void;
    /** Absent where habits live on a screen of their own. */
    onAddHabit?: (idea?: HabitIdea) => void;
}) {
    const { lists, user, addTask, defaultListId } = useStore();
    const isWindowed = useDesktopLayout();
    const { isCreating, create } = useCreateLists();
    const [picked, setPicked] = useState<string[]>([]);
    const [isNaming, setIsNaming] = useState(false);
    const [error, setError] = useState('');
    const [title, setTitle] = useState('');
    const [listId, setListId] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    // In the lists of other people one may have no right to add anything.
    const own = lists.filter(list => list.ownerId === user?.id || list.userId === user?.id).sort((a, b) => a.position - b.position);
    const hasLists = own.length > 0 && !isCreating;
    const target = own.find(list => list.id === listId) ?? own.find(list => list.id === defaultListId) ?? own[0];

    const createLists = async () => {
        setError('');
        try {
            await create(LIST_IDEAS.filter(idea => picked.includes(idea.name)));
        } catch (reason) {
            logger.error('Failed to create the first lists', reason, 'FirstRun');
            setError('not all lists were created. try again.');
        }
    };
    const saveTask = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!title.trim() || !target || isSaving) return;
        setIsSaving(true);
        setError('');
        try {
            const form = { ...taskFormOf({ dueDate: date }), title };
            await addTask(taskOfForm(form, target.id, form, null));
            showParty(feedTone(target.color).split(' ')[1]);
        } catch (reason) {
            logger.error('Failed to add the first task', reason, 'FirstRun');
            setError('the task was not saved. try again.');
            setIsSaving(false);
        }
    };

    return <div className="st-first">
        <section className="fd-tone tone-primary st-hero">
            <h2 className="fd-title">{hasLists ? 'now the first task' : 'let’s fill your day'}</h2>
            <p>{hasLists ? 'something small is a good start' : 'pick a few lists for your tasks. they are easy to rename later'}</p>
            <Lane picked={hasLists ? own.map(list => list.name) : picked} isEaten={hasLists} />
        </section>
        {hasLists ? <form className={`${feedTone(target.color)} st-task`} onSubmit={saveTask}>
            <div className="st-input">
                <input className="user-text" aria-label="first task" placeholder="what needs to be done?" value={title} maxLength={500} enterKeyHint="done" onChange={event => setTitle(event.target.value)} />
                <button type="submit" className="fd-icon" aria-label="add task" disabled={!title.trim() || isSaving}><ArrowUp size={24} aria-hidden="true" /></button>
            </div>
            <div className="st-targets" role="group" aria-label="list">
                {own.map(list => <button key={list.id} type="button" className={`${feedTone(list.color)} st-target`} aria-pressed={list.id === target.id} onClick={() => setListId(list.id)}>
                    <span className="fd-shape shape-cookie" aria-hidden="true" /><span className="user-text">{list.name}</span>
                </button>)}
            </div>
            <button type="button" className="st-more" onClick={onAddTask}><SlidersHorizontal size={18} aria-hidden="true" />with a date, repeat or reminder</button>
            {error && <p className="st-error" role="alert">{error}</p>}
        </form> : <ListStarter picked={picked} isCreating={isCreating} error={error} onOwn={() => setIsNaming(true)} onCreate={createLists}
            onToggle={name => setPicked(current => current.includes(name) ? current.filter(item => item !== name) : [...current, name])} />}
        {onAddHabit && <section className="st-section">
            <h3>or start with a habit</h3>
            <HabitIdeas onPick={onAddHabit} />
        </section>}
        {isNaming && createPortal(<div className="relative z-40">
            <ListEditor list={null} taskCount={0} isOwner windowed={isWindowed} onDone={() => setIsNaming(false)} onOpenPeople={() => {}} />
        </div>, document.body)}
    </div>;
}
