import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useStore } from '../context/AppContext';
import type { List, ListCollaborator, ListRole } from '../types';
import { migrateOldColorFormat, listColorOptions } from '../utils/listColors';
import { getScrollPosition } from '../utils/scrollPosition';

const EditListDialog: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    onSave: (name: string, color: string, textColor: string) => void;
    onDelete: () => void;
    onManageCollaborators: () => void;
    list: List | null;
    taskCount: number;
    isOwner: boolean;
}> = ({ isOpen, onClose, onSave, onDelete, onManageCollaborators, list, taskCount, isOwner }) => {
    const [listName, setListName] = useState('');
    const [selectedColor, setSelectedColor] = useState(listColorOptions[0]);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [initialName, setInitialName] = useState('');
    const [initialColor, setInitialColor] = useState(listColorOptions[0]);
    
    useEffect(() => {
        if (isOpen && list) {
            setListName(list.name);
            setInitialName(list.name);
            const currentColor = listColorOptions.find(c => c.color === list.color) || listColorOptions[0];
            setSelectedColor(currentColor);
            setInitialColor(currentColor);
            setShowDeleteConfirm(false);
        }
    }, [isOpen, list]);

    if (!isOpen || !list) return null;

    // Check if there are any changes
    const hasChanges = listName.trim() !== initialName || 
                      selectedColor.color !== initialColor.color ||
                      selectedColor.textColor !== initialColor.textColor;

    const handleSaveClick = () => {
        if (listName.trim() && hasChanges) {
            onSave(listName.trim(), selectedColor.color, selectedColor.textColor);
        }
    };

    const handleDeleteClick = () => {
        if (showDeleteConfirm) {
            onDelete();
        } else {
            setShowDeleteConfirm(true);
        }
    };

    const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget && !showDeleteConfirm) {
            onClose();
        }
    };

    return (
        <div 
            className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out"
            onClick={handleBackdropClick}
        >
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-6 animate-scale-in max-h-[90vh] overflow-y-auto">
                {/* Header */}
                <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">Edit list</h2>

                {/* List name input */}
                <div className="relative">
                    <input
                        type="text"
                        id="edit-list-name"
                        value={listName}
                        onChange={e => setListName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSaveClick()}
                        className="w-full pt-6 pb-2 px-4 bg-surface-variant-light/40 dark:bg-surface-variant-dark/40 rounded-t-lg border-b-2 border-on-surface-variant-light dark:border-on-surface-variant-dark focus:border-primary-light dark:focus:border-primary-dark outline-none text-on-surface-light dark:text-on-surface-dark peer"
                        placeholder=" "
                    />
                    <label htmlFor="edit-list-name" className={`absolute left-4 transition-all duration-200 pointer-events-none ${
                        listName.trim()
                            ? 'top-2 text-xs text-primary-light dark:text-primary-dark'
                            : 'top-1/2 -translate-y-1/2 text-base text-on-surface-variant-light dark:text-on-surface-variant-dark peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-xs peer-focus:text-primary-light dark:peer-focus:text-primary-dark'
                    }`}>List name</label>
                </div>

                {/* Color selection */}
                <div className="space-y-3">
                    <div className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark">
                        Choose color
                    </div>
                    <div className="grid grid-cols-6 gap-3">
                        {listColorOptions.map((colorOption) => (
                            <button
                                key={colorOption.color}
                                onClick={() => setSelectedColor(colorOption)}
                                className={`w-full aspect-square rounded-xl ${colorOption.color} border-2 transition-all ${
                                    selectedColor.color === colorOption.color
                                        ? 'border-primary-light dark:border-primary-dark ring-2 ring-primary-light/30 dark:ring-primary-dark/30 scale-110'
                                        : 'border-transparent hover:scale-105'
                                }`}
                                aria-label={`Select ${colorOption.color} color`}
                            >
                                {selectedColor.color === colorOption.color && (
                                    <div className="w-full h-full flex items-center justify-center">
                                        <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 ${colorOption.textColor}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                        </svg>
                                    </div>
                                )}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Preview */}
                <div className={`${selectedColor.color} rounded-2xl p-4 transition-all duration-200`}>
                    <div className="flex items-baseline">
                        <span className={`font-bold text-title-medium ${selectedColor.textColor}`}>
                            {listName.trim() || 'List name'}
                        </span>
                        <span className={`ml-2 text-sm font-normal ${selectedColor.textColor} opacity-70`}>
                            ({taskCount})
                        </span>
                    </div>
                </div>

                {!showDeleteConfirm ? (
                    <>
                        {/* Actions */}
                        <div className="flex justify-between items-center pt-2">
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={onManageCollaborators}
                                    className="p-2 rounded-full bg-surface-variant-light dark:bg-surface-variant-dark text-on-surface-variant-light dark:text-on-surface-variant-dark hover:opacity-90 transition-opacity"
                                    aria-label="Manage collaborators"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M18 9a3 3 0 11-6 0 3 3 0 016 0zM6 9a3 3 0 11-6 0 3 3 0 016 0zM3 20a4 4 0 018 0m6 0a4 4 0 00-6-3.465" />
                                    </svg>
                                </button>
                                {isOwner && (
                                    <button
                                        onClick={handleDeleteClick}
                                        className="p-2 rounded-full bg-error-container-light dark:bg-error-container-dark text-error-light dark:text-error-dark hover:opacity-90 transition-opacity"
                                        aria-label="Delete list"
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                        </svg>
                                    </button>
                                )}
                            </div>
                            <div className="flex space-x-3">
                                <button 
                                    onClick={onClose} 
                                    className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple"
                                >
                                    Cancel
                                </button>
                                <button 
                                    onClick={handleSaveClick} 
                                    disabled={!listName.trim() || !hasChanges} 
                                    className="px-6 py-2 rounded-full font-medium bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 disabled:opacity-50 transition-opacity ripple"
                                >
                                    Save
                                </button>
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="space-y-3 pt-2">
                        <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark text-center">
                            Are you sure you want to delete "{list.name}"? All tasks within this list will also be permanently removed. This action cannot be undone.
                        </p>
                        <div className="flex space-x-3">
                            <button
                                onClick={() => setShowDeleteConfirm(false)}
                                className="flex-1 px-4 py-3 rounded-xl bg-surface-variant-light dark:bg-surface-variant-dark text-on-surface-light dark:text-on-surface-dark font-medium hover:opacity-90 transition-opacity"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleDeleteClick}
                                className="flex-1 px-4 py-3 rounded-xl bg-error-light dark:bg-error-dark text-on-error-light dark:text-on-error-dark font-medium hover:opacity-90 transition-opacity"
                            >
                                Delete
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

const AddListDialog: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (name: string, color: string, textColor: string) => void;
}> = ({ isOpen, onClose, onConfirm }) => {
    const [listName, setListName] = useState('');
    const [selectedColor, setSelectedColor] = useState(listColorOptions[0]);
    const inputRef = useRef<HTMLInputElement>(null);
    
    useEffect(() => {
        if (isOpen) {
            setListName('');
            setSelectedColor(listColorOptions[0]);
        }
    }, [isOpen]);

    // Use useLayoutEffect for immediate focus before paint - critical for iOS Safari
    useLayoutEffect(() => {
        if (isOpen && inputRef.current) {
            // CRITICAL for iOS Safari: Focus immediately in layout phase
            // This runs synchronously before browser paint, which helps maintain keyboard
            inputRef.current.focus();
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;

        // CRITICAL for iOS Safari: Use multiple focus attempts to ensure keyboard opens
        // iOS Safari requires aggressive focus handling for programmatic focus
        const focusInput = () => {
            if (inputRef.current) {
                inputRef.current.focus();
            }
        };
        
        // Additional focus attempts for iOS Safari after initial layout focus
        requestAnimationFrame(() => {
            focusInput();
            setTimeout(() => {
                focusInput();
                // One more attempt for iOS Safari
                setTimeout(() => {
                    focusInput();
                }, 50);
            }, 0);
        });
    }, [isOpen]);

    if (!isOpen) return null;

    const handleConfirmClick = () => {
        if (listName.trim()) {
            onConfirm(listName.trim(), selectedColor.color, selectedColor.textColor);
        }
    };

    const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
            onClose();
        }
    };

    return (
        <div 
            className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out"
            onClick={handleBackdropClick}
        >
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-6 animate-scale-in max-h-[90vh] overflow-y-auto">
                {/* Header */}
                <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">Create new list</h2>

                {/* List name input */}
                <div className="relative">
                    <input
                        ref={inputRef}
                        type="text"
                        id="add-list-name"
                        value={listName}
                        onChange={e => setListName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleConfirmClick()}
                        className="w-full pt-6 pb-2 px-4 bg-surface-variant-light/40 dark:bg-surface-variant-dark/40 rounded-t-lg border-b-2 border-on-surface-variant-light dark:border-on-surface-variant-dark focus:border-primary-light dark:focus:border-primary-dark outline-none text-on-surface-light dark:text-on-surface-dark peer"
                        placeholder=" "
                    />
                    <label htmlFor="add-list-name" className={`absolute left-4 transition-all duration-200 pointer-events-none ${
                        listName.trim()
                            ? 'top-2 text-xs text-primary-light dark:text-primary-dark'
                            : 'top-1/2 -translate-y-1/2 text-base text-on-surface-variant-light dark:text-on-surface-variant-dark peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-xs peer-focus:text-primary-light dark:peer-focus:text-primary-dark'
                    }`}>List name</label>
                </div>

                {/* Color selection */}
                <div className="space-y-3">
                    <div className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark">
                        Choose color
                    </div>
                    <div className="grid grid-cols-6 gap-3">
                        {listColorOptions.map((colorOption) => (
                            <button
                                key={colorOption.color}
                                onClick={() => setSelectedColor(colorOption)}
                                className={`w-full aspect-square rounded-xl ${colorOption.color} border-2 transition-all ${
                                    selectedColor.color === colorOption.color
                                        ? 'border-primary-light dark:border-primary-dark ring-2 ring-primary-light/30 dark:ring-primary-dark/30 scale-110'
                                        : 'border-transparent hover:scale-105'
                                }`}
                                aria-label={`Select ${colorOption.color} color`}
                            >
                                {selectedColor.color === colorOption.color && (
                                    <div className="w-full h-full flex items-center justify-center">
                                        <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 ${colorOption.textColor}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                        </svg>
                                    </div>
                                )}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Preview */}
                <div className={`${selectedColor.color} rounded-2xl p-4 transition-all duration-200`}>
                    <div className="flex items-baseline">
                        <span className={`font-bold text-title-medium ${selectedColor.textColor}`}>
                            {listName.trim() || 'List name'}
                        </span>
                        <span className={`ml-2 text-sm font-normal ${selectedColor.textColor} opacity-70`}>
                            (0)
                        </span>
                    </div>
                </div>

                {/* Actions */}
                <div className="flex justify-end space-x-3 pt-2">
                    <button 
                        onClick={onClose} 
                        className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple"
                    >
                        Cancel
                    </button>
                    <button 
                        onClick={handleConfirmClick} 
                        disabled={!listName.trim()} 
                        className="px-6 py-2 rounded-full font-medium bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 disabled:opacity-50 transition-opacity ripple"
                    >
                        Create
                    </button>
                </div>
            </div>
        </div>
    );
};


interface ListsScreenProps {
    onSelectList: (listId: string) => void;
    onBack: () => void;
}

const ListsScreen: React.FC<ListsScreenProps> = ({ onSelectList, onBack }) => {
    const {
        lists,
        tasks,
        addList,
        updateList,
        deleteList,
        user,
        getListCollaborators,
        inviteUser,
        updateCollaboratorRole,
        removeCollaborator,
    } = useStore();
    const [listToEdit, setListToEdit] = useState<List | null>(null);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
    const [isCollabDialogOpen, setIsCollabDialogOpen] = useState(false);

    const sortedLists = [...lists].sort((a, b) => a.position - b.position);

    const handleEditList = (list: List) => {
        setListToEdit(list);
        setIsEditDialogOpen(true);
    };

    const handleSaveList = async (name: string, color: string, textColor: string) => {
        if (listToEdit) {
            try {
                await updateList({ ...listToEdit, name, color, textColor });
            } catch (error) {
                alert((error as Error)?.message || 'Failed to update list');
            }
        }
        setIsEditDialogOpen(false);
        setListToEdit(null);
    };

    const handleDeleteList = async () => {
        if (listToEdit) {
            try {
                await deleteList(listToEdit.id);
            } catch (error) {
                alert((error as Error)?.message || 'Failed to delete list');
            }
        }
        setIsEditDialogOpen(false);
        setListToEdit(null);
    };

    const isOwner = (list: List | null) =>
        !!list && !!user?.id && (list.ownerId === user.id || list.userId === user.id);
    
    const handleConfirmAdd = (name: string, color: string, textColor: string) => {
        addList({ name, color, textColor });
        setIsAddDialogOpen(false);
    };
    
    const getTaskCountForList = (listId: string) => {
        return tasks.filter(task => task.listId === listId).length;
    };
    
    const handleDialogClose = () => {
        setIsEditDialogOpen(false);
        setIsAddDialogOpen(false);
        setListToEdit(null);
    };

    // Restore scroll position when component mounts
    useEffect(() => {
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
    }, []);

    return (
        <div className="relative">
            <header className="sticky top-0 z-20 flex-shrink-0 flex items-center justify-between px-3 py-2 bg-surface-light dark:bg-surface-dark relative">
                <button onClick={onBack} className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple z-10 flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12l7.5-7.5M21 12H3" />
                    </svg>
                </button>
                <h1 className="absolute left-1/2 -translate-x-1/2 text-title-large font-medium text-on-surface-light dark:text-on-surface-dark">
                    Lists
                </h1>
            </header>
            <div className="px-4 pt-4">
                <div className="space-y-3 pb-24">
                    {sortedLists.length === 0 ? (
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
                                                Get started
                                            </p>
                                            <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                                Tap the "Create list" button below to create your first list. You can rename it, change its color, and add tasks to it.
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
                                    <span>Create list</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        sortedLists.map(list => {
                        // Migrate old color format to new one if needed
                        const migratedColors = migrateOldColorFormat(list.color, list.textColor);
                        const displayColor = migratedColors.color;
                        const displayTextColor = migratedColors.textColor;
                        const shared = user?.id ? (list.ownerId ? list.ownerId !== user.id : list.userId !== user.id) : false;
                        
                        return (
                        <div 
                            key={list.id} 
                            className={`relative p-4 rounded-2xl flex justify-between items-center transition-all duration-200 active:scale-[0.98] ${displayColor} ripple cursor-pointer`}
                            onClick={() => onSelectList(list.id)}
                        >
                           <div className="relative flex-grow flex items-baseline pr-2">
                                <span className={`font-bold text-title-medium ${displayTextColor}`}>{list.name}</span>
                                <span className={`ml-2 text-sm font-normal ${displayTextColor} opacity-70`}>({getTaskCountForList(list.id)})</span>
                                {shared && (
                                    <span className={`ml-2 text-xs font-medium px-2 py-0.5 rounded-full ${displayTextColor} opacity-80 border border-current/30`}>
                                        Shared
                                    </span>
                                )}
                           </div>
                            <div className="relative flex items-center">
                                <button 
                                    onClick={(e) => { 
                                        e.stopPropagation(); 
                                        handleEditList(list);
                                    }} 
                                    className={`${displayTextColor} rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center h-10 w-10 flex-shrink-0 opacity-90 hover:opacity-100 transition-opacity relative`}
                                    aria-label={`Edit ${list.name}`}
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.5L15.232 5.232z" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                    );
                    }))}
                    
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
                                        You've created your first list! Go to the Tasks tab to add tasks and start organizing your day.
                                    </p>
                                    <button
                                        onClick={() => {
                                            window.location.hash = '#tasks';
                                        }}
                                        className="w-full px-4 py-3 rounded-xl bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-medium hover:opacity-90 transition-opacity shadow-md shadow-primary-light/20 dark:shadow-primary-dark/20 flex items-center justify-center space-x-2"
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                                        </svg>
                                        <span>Go to Tasks</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
            {sortedLists.length > 0 && (
             <button
                onClick={() => setIsAddDialogOpen(true)}
                className="fixed bottom-24 right-6 h-14 px-4 bg-primary-container-light dark:bg-primary-container-dark rounded-2xl shadow-lg flex items-center space-x-3 text-on-primary-container-light dark:text-on-primary-container-dark transform active:scale-95 transition-transform z-10 ripple text-label-large"
                aria-label="Create new list"
            >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                </svg>
                <span>Create list</span>
            </button>
            )}
            <AddListDialog
                isOpen={isAddDialogOpen}
                onClose={handleDialogClose}
                onConfirm={handleConfirmAdd}
            />
            <EditListDialog
                isOpen={isEditDialogOpen}
                onClose={handleDialogClose}
                onSave={handleSaveList}
                onDelete={handleDeleteList}
                onManageCollaborators={() => setIsCollabDialogOpen(true)}
                list={listToEdit}
                taskCount={listToEdit ? getTaskCountForList(listToEdit.id) : 0}
                isOwner={isOwner(listToEdit)}
            />
            <ListCollaborationDialog
                isOpen={isCollabDialogOpen}
                list={listToEdit}
                onClose={() => setIsCollabDialogOpen(false)}
                isOwner={isOwner(listToEdit)}
                loadCollaborators={getListCollaborators}
                inviteUser={inviteUser}
                updateRole={updateCollaboratorRole}
                removeCollaborator={removeCollaborator}
            />
        </div>
    );
};

const ListCollaborationDialog: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    list: List | null;
    isOwner: boolean;
    loadCollaborators: (listId: string) => Promise<ListCollaborator[]>;
    inviteUser: (listId: string, email: string, role: ListRole) => Promise<ListCollaborator>;
    updateRole: (listId: string, userId: string, newRole: ListRole) => Promise<void>;
    removeCollaborator: (listId: string, userId: string) => Promise<void>;
}> = ({ isOpen, onClose, list, isOwner, loadCollaborators, inviteUser, updateRole, removeCollaborator }) => {
    const [email, setEmail] = useState('');
    const [role, setRole] = useState<ListRole>('view');
    const [items, setItems] = useState<ListCollaborator[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen || !list) return;
        setIsLoading(true);
        setError(null);
        loadCollaborators(list.id)
            .then(setItems)
            .catch((err) => setError(err?.message || 'Failed to load collaborators'))
            .finally(() => setIsLoading(false));
    }, [isOpen, list, loadCollaborators]);

    if (!isOpen || !list) return null;

    const handleInvite = async () => {
        if (!email.trim()) return;
        setIsLoading(true);
        setError(null);
        try {
            const invited = await inviteUser(list.id, email.trim(), role);
            setItems((prev) => {
                if (prev.some((c) => c.id === invited.id)) return prev;
                return [...prev, invited];
            });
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

    const handleRemove = async (userId: string) => {
        try {
            await removeCollaborator(list.id, userId);
            setItems((prev) => prev.filter((c) => c.userId !== userId));
        } catch (err: any) {
            setError(err?.message || 'Failed to remove collaborator');
        }
    };

    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out">
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-md w-full space-y-4 animate-scale-in max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between">
                    <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">Collaborators</h2>
                    <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                {isOwner && (
                    <div className="space-y-3">
                        <div className="text-title-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                            Invite by email
                        </div>
                        <div className="flex gap-2">
                            <input
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="email@example.com"
                                className="flex-1 px-3 py-2 rounded-xl bg-surface-variant-light/40 dark:bg-surface-variant-dark/40 text-on-surface-light dark:text-on-surface-dark outline-none"
                            />
                            <select
                                value={role}
                                onChange={(e) => setRole(e.target.value as ListRole)}
                                className="px-3 py-2 rounded-xl bg-surface-variant-light/40 dark:bg-surface-variant-dark/40 text-on-surface-light dark:text-on-surface-dark outline-none"
                            >
                                <option value="view">view</option>
                                <option value="admin">admin</option>
                                <option value="edit">edit</option>
                            </select>
                        </div>
                        <button
                            onClick={handleInvite}
                            className="w-full px-4 py-2 rounded-xl bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-medium"
                        >
                            Invite
                        </button>
                    </div>
                )}

                {error && (
                    <div className="text-body-small text-error-light dark:text-error-dark">{error}</div>
                )}

                <div className="space-y-2">
                    {isLoading && <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">Loading...</div>}
                    {!isLoading && items.length === 0 && (
                        <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                            No collaborators yet.
                        </div>
                    )}
                    {!isLoading && items.map((c) => (
                        <div key={c.id} className="flex items-center justify-between p-3 rounded-2xl bg-surface-container-low-light dark:bg-surface-container-low-dark">
                            <div className="flex flex-col">
                                <span className="text-body-medium text-on-surface-light dark:text-on-surface-dark">
                                    {c.userEmail || c.userName || c.userId}
                                </span>
                                <span className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                    {c.status}
                                </span>
                            </div>
                            <div className="flex items-center gap-2">
                                {isOwner ? (
                                    <select
                                        value={c.role}
                                        onChange={(e) => handleRoleChange(c.userId, e.target.value as ListRole)}
                                        className="px-2 py-1 rounded-lg bg-surface-variant-light/40 dark:bg-surface-variant-dark/40 text-on-surface-light dark:text-on-surface-dark"
                                    >
                                        <option value="view">view</option>
                                        <option value="admin">admin</option>
                                        <option value="edit">edit</option>
                                    </select>
                                ) : (
                                    <span className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">{c.role}</span>
                                )}
                                {isOwner && (
                                    <button onClick={() => handleRemove(c.userId)} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5">
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                        </svg>
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default ListsScreen;
