import React, { useState, useEffect, useRef, useMemo } from 'react';
// import type { View } from '../types'; // Зарезервировано на будущее
import { useStore } from '../context/AppContext';
import { saveScrollPosition, getScrollPosition } from '../utils/scrollPosition';
import { logger } from '../utils/logger';
import { getToday, getAvoidHabitCurrentStreak } from '../utils/dateUtils';
import AvatarCropModal from '../components/AvatarCropModal';
import FormSwitch from '../components/FormSwitch';
import HealthConnectSettings from '../components/HealthConnectSettings';
import type { ListCollaborator } from '../types';

const appLogoUrl = new URL('../icons/Logo.png', import.meta.url).href;

interface ProfileScreenProps {
  onBack: () => void;
  unified?: boolean;
  onUnifiedChange?: (value: boolean) => void;
  habitsFirst?: boolean;
  onHabitsFirstChange?: (value: boolean) => void;
}

// Logged-in view is a top-level component so it is not
// remounted on every context change (avoids scroll/visual flicker).
const LoggedInView: React.FC<Omit<ProfileScreenProps, 'onBack'>> = ({ unified, onUnifiedChange, habitsFirst, onHabitsFirstChange }) => {
  const {
    user,
    logout,
    lists,
    defaultListId,
    setDefaultListId,
    updateUser,
    uploadAvatar,
    isLoggingOut,
    tasks,
    habits,
    getUserInvites,
    acceptInvite,
    declineInvite,
    refreshUserData,
    failedSyncCount,
    pendingChanges,
    retryFailedSyncOperations,
  } = useStore();

    const [isEditingName, setIsEditingName] = useState(false);
    const [newName, setNewName] = useState(user?.name || '');
    const [isUploading, setIsUploading] = useState(false);
    const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'system');
    const [isDefaultListSelectorOpen, setIsDefaultListSelectorOpen] = useState(false);
    const [isThemeSelectorOpen, setIsThemeSelectorOpen] = useState(false);
    const [imageToCrop, setImageToCrop] = useState<string | null>(null);
    const [invites, setInvites] = useState<ListCollaborator[]>([]);
    const [invitesLoading, setInvitesLoading] = useState(false);
    const [invitesError, setInvitesError] = useState<string | null>(null);
    const [declineConfirm, setDeclineConfirm] = useState<{ inviteId: string; listName: string } | null>(null);
    const [defaultListName, setDefaultListName] = useState<string>('None');
    const [isRetryingSync, setIsRetryingSync] = useState(false);

    const avatarInputRef = useRef<HTMLInputElement>(null);
    const defaultListSelectorRef = useRef<HTMLDivElement>(null);
    const themeSelectorRef = useRef<HTMLDivElement>(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    // Calculate statistics
    const stats = useMemo(() => {
        const today = getToday();
        
        const tasksCompletedToday = tasks.filter(task => 
            task.completedOn.includes(today)
        ).length;
        
        const totalTasks = tasks.length;
        const activeLists = lists.length;
        const activeHabits = habits.length;
        
        // Calculate habits completed today
        const habitsCompletedToday = habits.filter(habit => {
            if (habit.completedOn.includes(today)) {
                // For yes_no approach or simple habits
                if (!habit.approach || habit.approach === 'yes_no') {
                    return true;
                }
                // For goal approach - check if goal is met
                if (habit.approach === 'goal' && habit.goalTarget && habit.currentProgress?.[today]) {
                    return habit.currentProgress[today] >= habit.goalTarget;
                }
            }
            return false;
        }).length;
        
        // Longest streak: for avoid habits use max(stored bestStreak, current streak)
        // so the profile stays correct even when user hasn't toggled the habit (stored bestStreak updates only on toggle)
        const bestStreak = habits
            .filter(h => h.type === 'avoid')
            .reduce((max, habit) => {
                const current = getAvoidHabitCurrentStreak(habit.startDate, habit.completedOn, today);
                const effective = Math.max(habit.bestStreak || 0, current);
                return Math.max(max, effective);
            }, 0);
        
        // Calculate total completed tasks (all time)
        const totalCompletedTasks = tasks.reduce((sum, task) => 
            sum + task.completedOn.length, 0
        );
        
        return {
            tasksCompletedToday,
            totalTasks,
            activeLists,
            activeHabits,
            habitsCompletedToday,
            bestStreak,
            totalCompletedTasks
        };
    }, [tasks, habits, lists]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (defaultListSelectorRef.current && !defaultListSelectorRef.current.contains(event.target as Node)) {
                setIsDefaultListSelectorOpen(false);
            }
            if (themeSelectorRef.current && !themeSelectorRef.current.contains(event.target as Node)) {
                setIsThemeSelectorOpen(false);
            }
        };
        if (isDefaultListSelectorOpen || isThemeSelectorOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isDefaultListSelectorOpen, isThemeSelectorOpen]);

    // Keep a stable display name for Default List to avoid visual flicker
    // when lists briefly change or async updates race with user selection.
    useEffect(() => {
        if (defaultListId) {
            const list = lists.find(l => l.id === defaultListId);
            if (list?.name) {
                setDefaultListName(list.name);
            }
        } else {
            setDefaultListName('None');
        }
    }, [defaultListId, lists]);

    useEffect(() => {
        const loadInvites = async () => {
            setInvitesLoading(true);
            setInvitesError(null);
            try {
                const data = await getUserInvites();
                setInvites(data);
            } catch (err: any) {
                setInvitesError(err?.message || 'Failed to load invites');
            } finally {
                setInvitesLoading(false);
            }
        };
        if (user) {
            loadInvites();
        }
    }, [user, getUserInvites]);

    useEffect(() => {
        const themeColorMeta = document.querySelector('meta[name="theme-color"]');
        
        const applyTheme = (isDark: boolean) => {
            if (isDark) {
                document.documentElement.classList.add('dark');
                if (themeColorMeta) {
                    themeColorMeta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim()); // surface-dark
                }
            } else {
                document.documentElement.classList.remove('dark');
                if (themeColorMeta) {
                    themeColorMeta.setAttribute('content', '#FFFBFE'); // surface-light
                }
            }
        };

        localStorage.setItem('theme', theme);
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        
        const systemThemeListener = (e: MediaQueryListEvent) => applyTheme(e.matches);

        if (theme === 'dark') {
            applyTheme(true);
        } else if (theme === 'light') {
            applyTheme(false);
        } else { // system
            applyTheme(mediaQuery.matches);
            mediaQuery.addEventListener('change', systemThemeListener);
        }

        return () => {
            mediaQuery.removeEventListener('change', systemThemeListener);
        };
    }, [theme]);

    // Save and restore scroll position for profile screen
    useEffect(() => {
        const viewKey = 'profile';
        
        // Restore scroll position on mount
        const savedPosition = getScrollPosition(viewKey);
        if (savedPosition && scrollContainerRef.current) {
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    if (scrollContainerRef.current) {
                        scrollContainerRef.current.scrollTop = savedPosition.scrollTop;
                        if (savedPosition.scrollLeft !== undefined) {
                            scrollContainerRef.current.scrollLeft = savedPosition.scrollLeft;
                        }
                    }
                });
            });
        }

        // Save scroll position on scroll (with debounce)
        let scrollTimeout: number | null = null;
        const handleScroll = () => {
            if (scrollTimeout !== null) {
                clearTimeout(scrollTimeout);
            }
            scrollTimeout = window.setTimeout(() => {
                if (scrollContainerRef.current) {
                    saveScrollPosition(viewKey, {
                        scrollTop: scrollContainerRef.current.scrollTop,
                        scrollLeft: scrollContainerRef.current.scrollLeft || 0,
                    });
                }
            }, 100);
        };

        const container = scrollContainerRef.current;
        if (container) {
            container.addEventListener('scroll', handleScroll, { passive: true });
        }

        return () => {
            if (container) {
                container.removeEventListener('scroll', handleScroll);
            }
            if (scrollTimeout !== null) {
                clearTimeout(scrollTimeout);
            }
        };
    }, []);
    
    const handleNameSave = async () => {
        if (newName.trim() && newName.trim() !== user?.name) {
            await updateUser({ full_name: newName.trim() });
        }
        setIsEditingName(false);
    };

    const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Check file size (max 5MB)
        if (file.size > 5 * 1024 * 1024) {
            alert('Image size must be less than 5MB');
            e.target.value = '';
            return;
        }

        // Check file type
        if (!file.type.startsWith('image/')) {
            alert('Please select an image file');
            e.target.value = '';
            return;
        }

        // Read the file and open crop modal
        const reader = new FileReader();
        reader.onload = () => {
            setImageToCrop(reader.result as string);
        };
        reader.readAsDataURL(file);

        // Reset file input
        e.target.value = '';
    };

    const handleCropComplete = async (croppedBlob: Blob) => {
        setIsUploading(true);
        setImageToCrop(null);

        try {
            logger.debug('ProfileScreen: Starting avatar upload', undefined, 'ProfileScreen');
            
            // Convert blob to file
            const croppedFile = new File([croppedBlob], 'avatar.jpg', { type: 'image/jpeg' });
            
            // uploadAvatar теперь автоматически обновляет custom_avatar_url и локальное состояние
            const url = await uploadAvatar(croppedFile);
            if (!url) {
                logger.error('ProfileScreen: Failed to upload avatar', undefined, 'ProfileScreen');
                alert('Не удалось загрузить аватарку. Попробуйте ещё раз.');
            } else {
                logger.debug('ProfileScreen: Avatar uploaded successfully', url, 'ProfileScreen');
            }
        } catch (error) {
            logger.error('ProfileScreen: Avatar upload error', error, 'ProfileScreen');
            alert('Ошибка при загрузке аватарки. Попробуйте ещё раз.');
        } finally {
            setIsUploading(false);
        }
    };

    const handleCropCancel = () => {
        setImageToCrop(null);
    };

    const handleDeclineConfirm = async () => {
        if (!declineConfirm) return;
        try {
            await declineInvite(declineConfirm.inviteId);
            setInvites((prev) => prev.filter((i) => i.id !== declineConfirm.inviteId));
        } finally {
            setDeclineConfirm(null);
        }
    };

    return (
        <div ref={scrollContainerRef} className="flex-grow flex flex-col bg-background-light dark:bg-background-dark overflow-y-auto">
            <div className="flex flex-col space-y-6 p-4 pb-8">
                {/* Profile Section - Large Hero Card */}
                <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary-container-light to-primary-light/20 dark:from-primary-container-dark dark:to-primary-dark/20 p-6 shadow-lg">
                    <div className="flex items-center space-x-4 mb-6">
                        <div className="relative flex-shrink-0">
                            <div className="w-20 h-20 rounded-full ring-4 ring-primary-light/20 dark:ring-primary-dark/20 overflow-hidden bg-surface-container-high-light dark:bg-surface-container-high-dark">
                                <img 
                                    key={`${user!.picture}-${user!.id}`} 
                                    src={user!.picture} 
                                    alt="Profile" 
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                        logger.error('Failed to load avatar image', user!.picture, 'ProfileScreen');
                                        // Fallback на дефолтный аватар
                                        const target = e.target as HTMLImageElement;
                                        if (!target.src.includes('ui-avatars.com')) {
                                            target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(user!.name || user!.email)}&background=random`;
                                        }
                                    }}
                                />
                            </div>
                            <button 
                                onClick={() => avatarInputRef.current?.click()} 
                                disabled={isUploading} 
                                className="absolute -bottom-1 -right-1 w-8 h-8 bg-primary-light dark:bg-primary-dark rounded-full flex items-center justify-center text-on-primary-light dark:text-on-primary-dark shadow-lg border-2 border-surface-light dark:border-surface-dark hover:scale-110 transition-transform disabled:opacity-50 disabled:hover:scale-100"
                            >
                                {isUploading ? (
                                    <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                    </svg>
                                ) : (
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
                                    </svg>
                                )}
                            </button>
                            <input type="file" ref={avatarInputRef} onChange={handleAvatarUpload} accept="image/*" hidden />
                        </div>
                        <div className="flex-grow min-w-0">
                            {isEditingName ? (
                                <div className="flex items-center space-x-2">
                                    <input 
                                        type="text" 
                                        value={newName} 
                                        onChange={e => setNewName(e.target.value)} 
                                        autoFocus 
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') handleNameSave();
                                            if (e.key === 'Escape') setIsEditingName(false);
                                        }} 
                                        onBlur={handleNameSave} 
                                        className="flex-1 text-headline-small font-bold text-on-primary-container-light dark:text-on-primary-container-dark bg-white/20 dark:bg-black/20 backdrop-blur-sm rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-light dark:focus:ring-primary-dark border-2 border-transparent focus:border-primary-light/50 dark:focus:border-primary-dark/50"
                                    />
                                    <button 
                                        onClick={handleNameSave} 
                                        className="p-2 rounded-full bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark hover:opacity-90 transition-opacity"
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                                        </svg>
                                    </button>
                                </div>
                            ) : (
                                <div className="flex items-center group">
                                    <h2 className="text-headline-small font-bold text-on-primary-container-light dark:text-on-primary-container-dark truncate user-text">
                                        {user!.name}
                                    </h2>
                                    <button 
                                        onClick={() => setIsEditingName(true)} 
                                        className="ml-2 p-1.5 rounded-full text-on-primary-container-light/70 dark:text-on-primary-container-dark/70 opacity-0 group-hover:opacity-100 hover:bg-white/10 dark:hover:bg-black/10 transition-all"
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
                                        </svg>
                                    </button>
                                </div>
                            )}
                            <p className="user-text text-body-medium text-on-primary-container-light/80 dark:text-on-primary-container-dark/80 truncate mt-1">
                                {user!.email}
                            </p>
                        </div>
                    </div>

                    {/* Statistics Grid */}
                    <div className="grid grid-cols-3 gap-3">
                        <div className="bg-white/10 dark:bg-black/10 backdrop-blur-sm rounded-2xl p-3 text-center">
                            <div className="text-2xl font-bold text-on-primary-container-light dark:text-on-primary-container-dark">
                                {stats.tasksCompletedToday}
                            </div>
                            <div className="text-label-small text-on-primary-container-light/70 dark:text-on-primary-container-dark/70 mt-1">
                                Tasks Today
                            </div>
                        </div>
                        <div className="bg-white/10 dark:bg-black/10 backdrop-blur-sm rounded-2xl p-3 text-center">
                            <div className="text-2xl font-bold text-on-primary-container-light dark:text-on-primary-container-dark">
                                {stats.habitsCompletedToday}
                            </div>
                            <div className="text-label-small text-on-primary-container-light/70 dark:text-on-primary-container-dark/70 mt-1">
                                Habits Today
                            </div>
                        </div>
                        <div className="bg-white/10 dark:bg-black/10 backdrop-blur-sm rounded-2xl p-3 text-center">
                            <div className="text-2xl font-bold text-on-primary-container-light dark:text-on-primary-container-dark">
                                {stats.bestStreak}
                            </div>
                            <div className="text-label-small text-on-primary-container-light/70 dark:text-on-primary-container-dark/70 mt-1">
                                Best Streak
                            </div>
                        </div>
                    </div>
                </div>

                {/* Quick Stats Cards */}
                <div className="grid grid-cols-2 gap-3">
                    <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-2xl p-4 shadow-sm">
                        <div className="flex items-center justify-between mb-2">
                            <div className="w-10 h-10 rounded-full bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                </svg>
                            </div>
                            <div className="text-right">
                                <div className="text-2xl font-bold text-on-surface-light dark:text-on-surface-dark">
                                    {stats.totalTasks}
                                </div>
                            </div>
                        </div>
                        <div className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                            Total Tasks
                        </div>
                        <div className="text-label-small text-on-surface-variant-light/60 dark:text-on-surface-variant-dark/60 mt-1">
                            {stats.totalCompletedTasks} completed
                        </div>
                    </div>
                    
                    <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-2xl p-4 shadow-sm">
                        <div className="flex items-center justify-between mb-2">
                            <div className="w-10 h-10 rounded-full bg-tertiary-container-light dark:bg-tertiary-container-dark flex items-center justify-center">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-tertiary-light dark:text-tertiary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                                </svg>
                            </div>
                            <div className="text-right">
                                <div className="text-2xl font-bold text-on-surface-light dark:text-on-surface-dark">
                                    {stats.activeHabits}
                                </div>
                            </div>
                        </div>
                        <div className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                            Active Habits
                        </div>
                        <div className="text-label-small text-on-surface-variant-light/60 dark:text-on-surface-variant-dark/60 mt-1">
                            {stats.habitsCompletedToday} done today
                        </div>
                    </div>
                </div>

                {(failedSyncCount > 0 || pendingChanges > 0) && (
                    <div className="space-y-3">
                        <h3 className="text-title-medium font-semibold text-on-surface-light dark:text-on-surface-dark px-2">
                            Sync
                        </h3>
                        <div className="bg-error-container-light/30 dark:bg-error-container-dark/30 border border-error-light/20 dark:border-error-dark/20 rounded-3xl p-4 shadow-sm space-y-3">
                            <p className="text-body-medium text-on-surface-light dark:text-on-surface-dark">
                                {failedSyncCount > 0
                                    ? `${failedSyncCount} change${failedSyncCount === 1 ? '' : 's'} could not sync and need attention.`
                                    : `${pendingChanges} change${pendingChanges === 1 ? '' : 's'} waiting to sync.`}
                            </p>
                            {failedSyncCount > 0 && (
                                <button
                                    type="button"
                                    disabled={isRetryingSync}
                                    onClick={async () => {
                                        setIsRetryingSync(true);
                                        try {
                                            await retryFailedSyncOperations();
                                        } finally {
                                            setIsRetryingSync(false);
                                        }
                                    }}
                                    className="w-full rounded-2xl bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark py-3 text-label-large font-medium disabled:opacity-50"
                                >
                                    {isRetryingSync ? 'Retrying…' : 'Retry failed changes'}
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* Invites Section */}
                <div className="space-y-3">
                    <h3 className="text-title-medium font-semibold text-on-surface-light dark:text-on-surface-dark px-2">Invites</h3>
                    <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-3xl p-4 shadow-sm space-y-3">
                        {invitesLoading && (
                            <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                Loading invites...
                            </div>
                        )}
                        {!invitesLoading && invitesError && (
                            <div className="text-body-small text-error-light dark:text-error-dark">{invitesError}</div>
                        )}
                        {!invitesLoading && !invitesError && invites.length === 0 && (
                            <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                No pending invites.
                            </div>
                        )}
                        {!invitesLoading && !invitesError && invites.map((invite) => {
                            const listName = invite.listName ?? lists.find((l) => l.id === invite.listId)?.name ?? `List ${invite.listId.slice(0, 6)}…`;
                            return (
                                <div key={invite.id} className="flex items-center justify-between p-3 rounded-2xl bg-surface-light dark:bg-surface-dark border border-outline-light/10 dark:border-outline-dark/10">
                                    <div className="flex flex-col">
                                        <span className="text-body-medium text-on-surface-light dark:text-on-surface-dark">
                                            {listName}
                                        </span>
                                        <span className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                            Role: {invite.role}
                                            {invite.invitedByName && ` · Invited by ${invite.invitedByName}`}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={async () => {
                                                await acceptInvite(invite.id);
                                                setInvites((prev) => prev.filter((i) => i.id !== invite.id));
                                                await refreshUserData([invite.listId]);
                                            }}
                                            className="px-3 py-1.5 rounded-full bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark text-body-small"
                                        >
                                            Accept
                                        </button>
                                        <button
                                            onClick={() => setDeclineConfirm({
                                                inviteId: invite.id,
                                                listName,
                                            })}
                                            className="px-3 py-1.5 rounded-full bg-surface-variant-light dark:bg-surface-variant-dark text-on-surface-light dark:text-on-surface-dark text-body-small"
                                        >
                                            Decline
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Settings Section */}
                <div className="space-y-3">
                    <h3 className="text-title-medium font-semibold text-on-surface-light dark:text-on-surface-dark px-2">Settings</h3>
                    
                    <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-3xl overflow-visible shadow-sm">
                        <HealthConnectSettings linkedMetrics={habits.flatMap(h => h.healthConnect ? [h.healthConnect.metric] : [])} />
                        {onUnifiedChange && <div className="px-4 py-3 border-b border-outline-light/10 dark:border-outline-dark/10 flex items-center justify-between gap-3">
                            <span className="text-body-large text-on-surface-light dark:text-on-surface-dark">unified home</span>
                            <FormSwitch label="unified home" checked={!!unified} onChange={onUnifiedChange}/>
                        </div>}
                        {unified && onHabitsFirstChange && <div className="px-4 py-3 border-b border-outline-light/10 dark:border-outline-dark/10 flex items-center justify-between gap-3">
                            <span className="text-body-large text-on-surface-light dark:text-on-surface-dark">habits first</span>
                            <FormSwitch label="habits first" checked={habitsFirst !== false} onChange={onHabitsFirstChange}/>
                        </div>}
                        {/* Theme Setting */}
                        <div className="px-4 py-3 border-b border-outline-light/10 dark:border-outline-dark/10">
                            <div className="flex items-center mb-2">
                                <div className="w-8 h-8 rounded-full bg-secondary-container-light dark:bg-secondary-container-dark flex items-center justify-center mr-3">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-secondary-light dark:text-secondary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                                    </svg>
                                </div>
                                <label htmlFor="theme" className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">
                                    theme
                                </label>
                            </div>
                            <div 
                                ref={themeSelectorRef}
                                className="relative"
                                onClick={() => setIsThemeSelectorOpen(prev => !prev)}
                            >
                                <div className="w-full px-4 py-3 bg-surface-variant-light dark:bg-surface-variant-dark rounded-2xl border border-outline-light/20 dark:border-outline-dark/20 cursor-pointer flex items-center justify-between hover:brightness-[0.95] dark:hover:brightness-110 transition-all">
                                    <span className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">
                                        {theme === 'light' ? '☀️ light' : theme === 'dark' ? '🌙 dark' : '⚙️ system'}
                                    </span>
                                    <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform ${isThemeSelectorOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                                        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                                    </svg>
                                </div>
                                {isThemeSelectorOpen && (
                                    <div className="absolute bottom-full left-0 right-0 mb-2 bg-surface-light dark:bg-surface-variant-dark rounded-2xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-[100] p-2 space-y-1">
                                        <button
                                            onClick={(e) => { 
                                                e.stopPropagation(); 
                                                setTheme('light');
                                                setIsThemeSelectorOpen(false);
                                            }}
                                            className={`w-full text-left px-3 py-3 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-on-surface-light dark:text-on-surface-dark flex items-center justify-between transition-all ${theme === 'light' ? 'bg-primary-container-light dark:bg-primary-container-dark' : ''}`}
                                        >
                                            <span className="flex items-center">
                                                <span className="text-lg mr-2">☀️</span>
                                                <span className="font-medium">light</span>
                                            </span>
                                            {theme === 'light' && (
                                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" viewBox="0 0 20 20" fill="currentColor">
                                                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                                </svg>
                                            )}
                                        </button>
                                        <button
                                            onClick={(e) => { 
                                                e.stopPropagation(); 
                                                setTheme('dark');
                                                setIsThemeSelectorOpen(false);
                                            }}
                                            className={`w-full text-left px-3 py-3 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-on-surface-light dark:text-on-surface-dark flex items-center justify-between transition-all ${theme === 'dark' ? 'bg-primary-container-light dark:bg-primary-container-dark' : ''}`}
                                        >
                                            <span className="flex items-center">
                                                <span className="text-lg mr-2">🌙</span>
                                                <span className="font-medium">dark</span>
                                            </span>
                                            {theme === 'dark' && (
                                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" viewBox="0 0 20 20" fill="currentColor">
                                                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                                </svg>
                                            )}
                                        </button>
                                        <button
                                            onClick={(e) => { 
                                                e.stopPropagation(); 
                                                setTheme('system');
                                                setIsThemeSelectorOpen(false);
                                            }}
                                            className={`w-full text-left px-3 py-3 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-on-surface-light dark:text-on-surface-dark flex items-center justify-between transition-all ${theme === 'system' ? 'bg-primary-container-light dark:bg-primary-container-dark' : ''}`}
                                        >
                                            <span className="flex items-center">
                                                <span className="text-lg mr-2">⚙️</span>
                                                <span className="font-medium">system</span>
                                            </span>
                                            {theme === 'system' && (
                                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" viewBox="0 0 20 20" fill="currentColor">
                                                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                                </svg>
                                            )}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                        
                        {/* Default List Setting */}
                        <div className="px-4 py-3">
                            <div className="flex items-center mb-2">
                                <div className="w-8 h-8 rounded-full bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center mr-3">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                                    </svg>
                                </div>
                                <label htmlFor="defaultList" className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">
                                    Default List
                                </label>
                            </div>
                            <div 
                                ref={defaultListSelectorRef}
                                className="relative"
                                onClick={() => setIsDefaultListSelectorOpen(prev => !prev)}
                            >
                                <div className="w-full px-4 py-3 bg-surface-variant-light dark:bg-surface-variant-dark rounded-2xl border border-outline-light/20 dark:border-outline-dark/20 cursor-pointer flex items-center justify-between hover:brightness-[0.95] dark:hover:brightness-110 transition-all">
                                    <span className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">
                                        {defaultListName}
                                    </span>
                                    <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform ${isDefaultListSelectorOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                                        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                                    </svg>
                                </div>
                                {isDefaultListSelectorOpen && (
                                    <div className="absolute bottom-full left-0 right-0 mb-2 bg-surface-light dark:bg-surface-variant-dark rounded-2xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-[100] p-2 space-y-1 max-h-[60vh] overflow-y-auto">
                                        <button
                                            onClick={(e) => { 
                                                e.stopPropagation(); 
                                                setDefaultListId(null).catch(err => logger.error('Failed to update default list', err, 'ProfileScreen'));
                                                setIsDefaultListSelectorOpen(false);
                                            }}
                                            className={`w-full text-left px-3 py-3 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-on-surface-light dark:text-on-surface-dark flex items-center justify-between transition-all ${!defaultListId ? 'bg-primary-container-light dark:bg-primary-container-dark' : ''}`}
                                        >
                                            <span className="font-medium">None</span>
                                            {!defaultListId && (
                                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" viewBox="0 0 20 20" fill="currentColor">
                                                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                                </svg>
                                            )}
                                        </button>
                                {lists.map(list => (
                                            <button
                                                key={list.id}
                                                onClick={(e) => { 
                                                    e.stopPropagation(); 
                                                    setDefaultListId(list.id).catch(err => logger.error('Failed to update default list', err, 'ProfileScreen'));
                                                    setIsDefaultListSelectorOpen(false);
                                                }}
                                                className={`w-full text-left px-3 py-3 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-on-surface-light dark:text-on-surface-dark flex items-center justify-between transition-all ${defaultListId === list.id ? 'bg-primary-container-light dark:bg-primary-container-dark' : ''}`}
                                            >
                                                <span className="flex items-center">
                                                    <span className={`w-3 h-3 rounded-full ${list.color} mr-2`}></span>
                                                    <span className="font-medium user-text">{list.name}</span>
                                                </span>
                                                {defaultListId === list.id && (
                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" viewBox="0 0 20 20" fill="currentColor">
                                                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                                    </svg>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            
            </div>

            {/* Sign Out Button */}
            <div className="px-4 pb-4">
                <button 
                    onClick={logout} 
                    disabled={isLoggingOut} 
                    className="w-full px-4 py-2.5 bg-surface-container-light dark:bg-surface-container-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark text-on-surface-variant-light dark:text-on-surface-variant-dark rounded-full font-medium text-body-medium transition-colors disabled:opacity-50 flex items-center justify-center space-x-2"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
                    </svg>
                    <span>{isLoggingOut ? 'Signing out...' : 'Sign Out'}</span>
                </button>
            </div>

            {/* Version - автоматически обновляется из package.json при сборке */}
            <div className="px-2 pb-4">
                <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark text-center">
                    todolnik v0.6.0
                </p>
            </div>

            {/* Avatar Crop Modal */}
            {imageToCrop && (
                <AvatarCropModal
                    imageSrc={imageToCrop}
                    onCropComplete={handleCropComplete}
                    onCancel={handleCropCancel}
                />
            )}

            {/* Decline invite confirm */}
            {declineConfirm && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4">
                        <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">Decline invite?</h2>
                        <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                            You will not be added to "{declineConfirm.listName}". You can be invited again later.
                        </p>
                        <div className="flex justify-end gap-3 pt-2">
                            <button onClick={() => setDeclineConfirm(null)} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10">
                                Cancel
                            </button>
                            <button onClick={handleDeclineConfirm} className="px-4 py-2 rounded-full font-medium bg-error-light dark:bg-error-dark text-on-error-light dark:text-on-error-dark hover:opacity-90">
                                Decline
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

// Logged-out view as a separate component for the same reason.
const LoggedOutView: React.FC = () => {
  const { signInWithGoogle } = useStore();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleGoogleSignIn = async () => {
        setLoading(true);
        setError(null);
        const { error } = await signInWithGoogle();
        if (error) {
            setError(error.message);
            setLoading(false);
        }
    };

    return (
      <div className="flex-grow flex flex-col justify-center items-center px-6 py-12 bg-background-light dark:bg-background-dark">
        {/* Logo/Icon Section */}
        <div className="mb-12 flex flex-col items-center space-y-4">
          <div className="mb-12 flex h-24 w-24 shrink-0 items-center justify-center">
            <img src={appLogoUrl} alt="" className="h-full w-full object-contain drop-shadow-md dark:drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]" />
          </div>
          <div className="text-center space-y-2">
            <h1 className="text-display-small text-on-background-light dark:text-on-background-dark font-bold">
              todolnik
            </h1>
            <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark">
              Your life, organized
            </p>
          </div>
        </div>

        {/* Sign In Section */}
        <div className="w-full max-w-sm space-y-6">
          <div className="space-y-2 text-center">
            <h2 className="text-headline-medium text-on-background-light dark:text-on-background-dark">
              Welcome back
            </h2>
            <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
              Sign in to continue
            </p>
          </div>

          {/* Google Sign In */}
          <button
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full p-4 bg-surface-container-low-light dark:bg-surface-container-low-dark text-on-surface-light dark:text-on-surface-dark rounded-3xl font-medium hover:bg-surface-container-light dark:hover:bg-surface-container-dark transition-all duration-200 disabled:opacity-50 flex items-center justify-center space-x-3 shadow-sm hover:shadow-md ripple"
          >
            {loading ? (
              <>
                <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>

          {error && (
            <div className="p-4 rounded-2xl bg-error-container-light dark:bg-error-container-dark">
              <p className="text-body-medium text-error-light dark:text-error-dark text-center">
                {error}
              </p>
            </div>
          )}

          <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark text-center pt-4">
            By signing in, you agree to our Terms of Service and Privacy Policy
          </p>
        </div>
      </div>
    );
};

const ProfileScreen: React.FC<ProfileScreenProps> = ({ onBack, ...homeSettings }) => {
  const { user } = useStore();

  return (
    <div className="flex flex-col h-full bg-background-light dark:bg-background-dark">
      <header className="flex items-center px-4 py-3 flex-shrink-0 bg-surface-light dark:bg-surface-dark border-b border-outline-light/10 dark:border-outline-dark/10">
        <button
          onClick={onBack}
          className="p-2 -ml-2 rounded-full hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors ripple"
          aria-label="Back"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="h-6 w-6 text-on-surface-light dark:text-on-surface-dark"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12l7.5-7.5M21 12H3" />
          </svg>
        </button>
        <h2 className="text-title-large font-medium text-on-surface-light dark:text-on-surface-dark ml-2">
          Account
        </h2>
      </header>

      {user ? <LoggedInView {...homeSettings} /> : <LoggedOutView />}
    </div>
  );
};

export default ProfileScreen;
