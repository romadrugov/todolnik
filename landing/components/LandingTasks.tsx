import React, { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import Confetti from '../../components/Confetti';
import TaskItem from '../../components/TaskItem';
import QuickAddTaskItem from '../../components/QuickAddTaskItem';
import { Task, List } from '../../types';
import { getToday } from '../../utils/dateUtils';

// Simplified Demo Implementation of TaskList logic
const DemoTaskList = () => {
    const today = getToday();
    const [isAdding, setIsAdding] = useState(false);
    const [quickAddKey, setQuickAddKey] = useState(0);
    const [showConfetti, setShowConfetti] = useState(false);
    const [showCompleted] = useState(true);

    // Drag & Drop state
    const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
    const dragTask = useRef<Task | null>(null);

    // Mock List
    const demoList: List = {
        id: 'demo-list-routine',
        name: 'Routine',
        color: 'bg-emerald-100 dark:bg-emerald-900/30',
        textColor: 'text-emerald-900 dark:text-emerald-100',
        position: 0
    };

    // Mock Tasks
    const [tasks, setTasks] = useState<Task[]>([
        {
            id: 't1',
            title: 'Trim fingernails',
            userId: 'demo', listId: 'demo-list-routine',
            completedOn: [],
            dueDate: today, repeat: null, position: 0, images: [], subtasks: []
        },
        {
            id: 't2',
            title: 'Track expenses',
            userId: 'demo', listId: 'demo-list-routine',
            completedOn: [],
            dueDate: today, repeat: null, position: 1, images: [], subtasks: []
        },
        {
            id: 't3',
            title: 'Take pill',
            details: 'after dinner',
            userId: 'demo', listId: 'demo-list-routine',
            completedOn: [],
            dueDate: today, repeat: null, position: 2, images: [], subtasks: []
        },
        {
            id: 't4',
            title: 'Drink protein shake',
            userId: 'demo', listId: 'demo-list-routine',
            completedOn: [today],
            dueDate: today, repeat: null, position: 3, images: [], subtasks: []
        },
        {
            id: 't5',
            title: 'Shower',
            userId: 'demo', listId: 'demo-list-routine',
            completedOn: [today],
            dueDate: today, repeat: null, position: 4, images: [], subtasks: []
        },
    ]);

    const handleToggle = (taskId: string) => {
        setTasks(prev => prev.map(t => {
            if (t.id === taskId) {
                const isCompleted = t.completedOn.includes(today);
                if (!isCompleted) {
                    setShowConfetti(true);
                    setTimeout(() => setShowConfetti(false), 2000);
                    return { ...t, completedOn: [...t.completedOn, today] };
                } else {
                    return { ...t, completedOn: t.completedOn.filter(d => d !== today) };
                }
            }
            return t;
        }));
    };

    const handleDelete = (taskId: string) => {
        setTasks(prev => prev.filter(t => t.id !== taskId));
    };

    const handleQuickAdd = async (title: string) => {
        const newTask: Task = {
            id: `new-${Date.now()}`,
            title,
            userId: 'demo',
            listId: demoList.id,
            completedOn: [],
            dueDate: today,
            repeat: null,
            position: tasks.length,
            images: [],
            subtasks: []
        };
        setTasks(prev => [...prev, newTask]);
        setQuickAddKey(prev => prev + 1);
    };

    // --- Drag and Drop Handlers ---

    const handleDragStart = (e: React.DragEvent<HTMLDivElement>, task: Task) => {
        // Prevent starting a drag from interactive elements like buttons
        if ((e.target as HTMLElement).closest('button')) {
            e.preventDefault();
            return;
        }
        e.stopPropagation();
        dragTask.current = task;
        setDraggedTaskId(task.id);

        // Settings for iOS / Standard Drag
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', task.id);
        try {
            e.dataTransfer.setData('application/json', JSON.stringify({ type: 'task', id: task.id }));
        } catch (err) { }

        // Custom Ghost Image
        const dragGhost = e.currentTarget.cloneNode(true) as HTMLElement;
        dragGhost.style.width = `${e.currentTarget.offsetWidth}px`;
        dragGhost.style.position = 'absolute';
        dragGhost.style.top = '0';
        dragGhost.style.left = '-9999px';
        dragGhost.style.pointerEvents = 'none';

        dragGhost.classList.add('shadow-2xl', 'rounded-xl', 'bg-surface-light', 'dark:bg-surface-dark', 'scale-105');
        dragGhost.classList.remove('opacity-40');

        dragGhost.style.paddingLeft = '16px';
        dragGhost.style.paddingRight = '16px';
        dragGhost.style.paddingTop = '12px';
        dragGhost.style.paddingBottom = '12px';
        dragGhost.style.boxSizing = 'border-box';

        document.body.appendChild(dragGhost);

        const rect = e.currentTarget.getBoundingClientRect();
        e.dataTransfer.setDragImage(dragGhost, e.clientX - rect.left, e.clientY - rect.top);

        setTimeout(() => dragGhost.remove(), 0);
    };

    const handleDragEnter = (e: React.DragEvent<HTMLDivElement>, targetTask: Task) => {
        e.preventDefault();
        e.stopPropagation();

        if (!dragTask.current || dragTask.current.id === targetTask.id) return;

        // Prevent dragging between active/completed groups for specific logic match (optional, but good for UI stability)
        const draggedCompleted = dragTask.current.completedOn.includes(today);
        const targetCompleted = targetTask.completedOn.includes(today);

        if (draggedCompleted !== targetCompleted) return;

        // Perform reordering in state
        // We'll operate on the *sorted* list perspective but update the actual tasks array
        const currentTasks = [...tasks];

        // Simple swap logic based on IDs
        const draggedIndex = currentTasks.findIndex(t => t.id === dragTask.current?.id);
        const targetIndex = currentTasks.findIndex(t => t.id === targetTask.id);

        if (draggedIndex === -1 || targetIndex === -1) return;

        // Swap position values or just move in array?
        // App logic sorts by 'position'. Let's swap the array items and update positions.
        const [draggedItem] = currentTasks.splice(draggedIndex, 1);
        currentTasks.splice(targetIndex, 0, draggedItem);

        // Update positions to reflect new array order
        const updatedTasks = currentTasks.map((t, index) => ({
            ...t,
            position: index
        }));

        setTasks(updatedTasks);
    };

    const handleDragEnd = () => {
        dragTask.current = null;
        setDraggedTaskId(null);
        // In a real app we would save to backend here
    };

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
    };

    // --- End Drag and Drop Handlers ---

    // Counts
    const completedCount = tasks.filter(t => t.completedOn.includes(today)).length;

    // Sort logic (matched with drag logic: position based)
    // Note: In real app, we sort not-completed then completed. 
    // For drag-n-drop to work naturally in the UI, we just render in array order 
    // BUT filtered by completion status sections.

    // Split tasks for rendering
    // We filter `tasks` by completion, preserving their relative order (which is position based in our state)
    const activeTasks = tasks.filter(t => !t.completedOn.includes(today));
    const finishedTasks = tasks.filter(t => t.completedOn.includes(today));

    // Props for TaskItem
    const commonTaskProps = {
        onEdit: () => { }, // No-op
        onDelete: handleDelete,
        currentDate: today,
        draggable: true,
        onDragEnd: handleDragEnd,
        onDrop: handleDrop
    };

    return (
        <div className={`rounded-2xl transition-all duration-300 ${demoList.color} relative overflow-hidden shadow-xl`}>
            {/* Header */}
            <div className="p-4 flex justify-between items-center cursor-default select-none">
                <div className="flex-grow flex items-center pr-2">
                    <span className={`user-text font-bold text-title-medium ${demoList.textColor}`}>{demoList.name}</span>
                    <span className={`ml-2 text-sm font-normal ${demoList.textColor} opacity-70`}>({completedCount}/{tasks.length})</span>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                        onClick={(e) => { e.stopPropagation(); setIsAdding(true); }}
                        className={`${demoList.textColor} rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center h-10 w-10 flex-shrink-0 opacity-90 hover:opacity-100 transition-opacity`}
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" /></svg>
                    </button>
                </div>
            </div>

            {/* Content - Always expanded in demo */}
            <div className={`overflow-hidden transition-all duration-300 ease-in-out max-h-[1000px] opacity-100`}>
                <div className="px-4 pb-2 pt-0">
                    <div className="divide-y divide-outline-light/20 dark:divide-outline-dark/20">
                        {/* Uncompleted Tasks */}
                        {activeTasks.map(task => (
                            <TaskItem
                                key={task.id}
                                task={task}
                                onToggle={handleToggle}
                                isBeingDragged={draggedTaskId === task.id}
                                onDragStart={(e) => handleDragStart(e, task)}
                                onDragEnter={(e) => handleDragEnter(e, task)}
                                {...commonTaskProps}
                            />
                        ))}

                        {/* Quick Add */}
                        {isAdding && (
                            <QuickAddTaskItem
                                key={quickAddKey}
                                onSave={handleQuickAdd}
                                onDone={() => setIsAdding(false)}
                            />
                        )}

                        {/* Completed Tasks */}
                        {showCompleted && finishedTasks.map(task => (
                            <TaskItem
                                key={task.id}
                                task={task}
                                onToggle={handleToggle}
                                isBeingDragged={draggedTaskId === task.id}
                                onDragStart={(e) => handleDragStart(e, task)}
                                onDragEnter={(e) => handleDragEnter(e, task)}
                                {...commonTaskProps}
                            />
                        ))}
                    </div>
                </div>
            </div>

            {/* Confetti container specific to this card */}
            <div className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-hidden z-10">
                {showConfetti && <Confetti />}
            </div>
        </div>
    );
};


const LandingTasks = () => {
    return (
        <section id="tasks-demo" className="py-24 bg-surface-light dark:bg-surface-dark relative overflow-hidden">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid lg:grid-cols-2 gap-16 items-center">

                    {/* Content */}
                    <motion.div
                        initial={{ opacity: 0, x: -20 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.5 }}
                    >
                        <h2 className="text-3xl md:text-5xl font-bold text-on-surface-light dark:text-on-surface-dark mb-6">
                            Tasks that clarify,<br />
                            <span className="text-secondary-light dark:text-secondary-dark">not clutter.</span>
                        </h2>
                        <p className="text-lg text-on-surface-light/70 dark:text-on-surface-dark/70 mb-8 leading-relaxed">
                            Organize your day with a task manager designed for focus.
                            Group tasks by lists, set priorities, and attach images to give context to your to-dos.
                            It's simple enough for groceries, yet powerful enough for projects.
                        </p>

                        <ul className="space-y-4">
                            {[
                                "Smart Lists & Tags",
                                "Rich Media Attachments",
                                "Priority Levels",
                                "Subtasks for breaking it down"
                            ].map((item, idx) => (
                                <li key={idx} className="flex items-center gap-3 text-on-surface-light/80 dark:text-on-surface-dark/80">
                                    <div className="w-6 h-6 rounded-full bg-secondary-light/20 dark:bg-secondary-dark/20 flex items-center justify-center text-secondary-light dark:text-secondary-dark">
                                        <Check className="w-4 h-4" />
                                    </div>
                                    {item}
                                </li>
                            ))}
                        </ul>
                    </motion.div>

                    {/* Interactive Demo */}
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.5, delay: 0.2 }}
                        className="relative"
                    >
                        {/* Decorative background */}
                        <div className="absolute inset-0 bg-gradient-to-tr from-emerald-400/20 to-teal-300/20 dark:from-emerald-600/20 dark:to-teal-500/20 transform rotate-3 rounded-3xl blur-xl" />

                        {/* The Demo List Component */}
                        <DemoTaskList />

                    </motion.div>
                </div>
            </div>
        </section>
    );
};

export default LandingTasks;
