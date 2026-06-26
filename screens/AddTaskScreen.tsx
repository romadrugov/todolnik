import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import type { Task, RepeatConfig, SubTask, Urgency, TaskImage, List } from '../types';
import { DayOfWeek } from '../types';
import { useStore } from '../context/AppContext';
import Calendar from '../components/Calendar';
import ImageUploader from '../components/ImageUploader';
import ImagePreview from '../components/ImagePreview';
import { isEqual } from 'lodash-es';
import { v4 as uuidv4 } from 'uuid';
// import { getActiveButtonColor, getInactiveButtonColor } from '../utils/themeColors'; // Зарезервировано на будущее
import { saveScrollPosition } from '../utils/scrollPosition';
import { migrateOldColorFormat } from '../utils/listColors';
import { logger } from '../utils/logger';

// "Technological" hook to measure the keyboard's intrusion into the viewport.
// Зарезервировано на будущее
// const useKeyboardOverlap = () => {
//     const [overlap, setOverlap] = useState(0);
// 
//     useEffect(() => {
//         const vv = window.visualViewport;
//         if (!vv) return; // Not supported on all browsers
// 
//         const handleResize = () => {
//             const layoutViewportHeight = window.innerHeight;
//             const newOverlap = layoutViewportHeight - vv.height;
//             // Set overlap only if it's a significant amount, typical for a keyboard
//             setOverlap(newOverlap > 100 ? newOverlap : 0);
//         };
// 
//         vv.addEventListener('resize', handleResize);
//         handleResize(); // Initial check
// 
//         return () => vv.removeEventListener('resize', handleResize);
//     }, []);
// 
//     return overlap;
// };

// Helper hook to dynamically get an element's height
// eslint-disable-next-line @typescript-eslint/no-unused-vars
// const _useElementHeight = (_elementRef: React.RefObject<HTMLElement>) => {
//     const [height, setHeight] = useState(0);
// 
//     useLayoutEffect(() => {
//         const element = _elementRef.current;
//         if (!element) return;
// 
//         const updateHeight = () => {
//             // Use getBoundingClientRect for more accurate measurement on mobile
//             const rect = element.getBoundingClientRect();
//             setHeight(rect.height);
//         };
// 
//         const observer = new ResizeObserver(updateHeight);
//         observer.observe(element);
//         updateHeight(); // Initial set
// 
//         // Also update on window resize (for mobile orientation changes)
//         window.addEventListener('resize', updateHeight);
//         window.addEventListener('orientationchange', updateHeight);
// 
//         return () => {
//             observer.disconnect();
//             window.removeEventListener('resize', updateHeight);
//             window.removeEventListener('orientationchange', updateHeight);
//         };
//     }, [_elementRef]);
// 
//     return height;
// };
// Зарезервировано на будущее

interface AddTaskScreenProps {
  onDone: () => void;
  taskToEdit?: Partial<Task> | null;
  currentDate?: string;
}

const ConfirmCloseDialog = ({
    isOpen,
    onClose,
    onConfirm,
} : {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
}) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out">
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4 animate-scale-in">
                <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">unsaved changes</h2>
                <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                    you have unsaved changes. leave without saving?
                </p>
                <div className="flex justify-end space-x-3 pt-4">
                    <button onClick={onClose} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple">keep editing</button>
                    <button onClick={onConfirm} className="px-6 py-2 rounded-full font-medium bg-error-container-light dark:bg-error-container-dark text-on-error-container-light dark:text-on-error-container-dark hover:opacity-90 transition-opacity ripple">
                        discard
                    </button>
                </div>
            </div>
        </div>
    );
};

const DeleteTaskDialog = ({
    isOpen,
    onClose,
    onConfirm,
    taskName,
} : {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    taskName?: string;
}) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out">
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4 animate-scale-in">
                <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">delete this task?</h2>
                <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                    &quot;<span className="user-text">{taskName}</span>&quot; will be permanently deleted. this can&apos;t be undone.
                </p>
                <div className="flex justify-end space-x-3 pt-4">
                    <button onClick={onClose} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple">cancel</button>
                    <button onClick={onConfirm} className="px-6 py-2 rounded-full font-medium bg-error-light dark:bg-error-dark text-on-error-light dark:text-on-error-dark hover:opacity-90 transition-opacity ripple">
                        delete
                    </button>
                </div>
            </div>
        </div>
    );
};

// Simple Tooltip component
const Tooltip: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  text: string;
  buttonRef: React.RefObject<HTMLElement>;
}> = ({ isOpen, onClose, text, buttonRef }) => {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!isOpen || !buttonRef.current) return;

    const updatePosition = () => {
      if (buttonRef.current) {
        const rect = buttonRef.current.getBoundingClientRect();
        setPosition({
          top: rect.top - 8, // Position above the button
          left: rect.left + rect.width / 2, // Center horizontally
        });
      }
    };

    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        onClose();
      }
    };

    // Use timeout to prevent immediate closing
    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen, onClose, buttonRef]);

  if (!isOpen || !position) return null;

  return (
    <div
      ref={tooltipRef}
      className="fixed z-50 bg-surface-container-high-light dark:bg-surface-container-high-dark rounded-xl shadow-lg ring-1 ring-black/10 dark:ring-white/10 p-3 max-w-xs animate-scale-in"
      style={{
        top: `${position.top}px`,
        left: `${position.left}px`,
        transform: 'translate(-50%, -100%)',
      }}
    >
      <p className="text-body-small text-on-surface-light dark:text-on-surface-dark">
        {text}
      </p>
    </div>
  );
};

// Helper function to normalize images to TaskImage[] format
const normalizeImages = (images: any): TaskImage[] => {
  if (!images) return [];
  
  logger.debug('normalizeImages: Input', { images, type: typeof images, isArray: Array.isArray(images) }, 'AddTaskScreen');
  
  // Handle JSON string format (from database)
  let parsedImages = images;
  if (typeof images === 'string') {
    try {
      parsedImages = JSON.parse(images);
      logger.debug('normalizeImages: Parsed JSON string', { parsedImages }, 'AddTaskScreen');
    } catch (e) {
      // Not valid JSON, treat as single URL string
      logger.debug('normalizeImages: Not valid JSON, treating as URL', { images }, 'AddTaskScreen');
      return [{ url: images, caption: '' }];
    }
  }
  
  if (!Array.isArray(parsedImages)) {
    // Single object or invalid format
    if (parsedImages && typeof parsedImages === 'object' && parsedImages.url) {
      return [{ url: parsedImages.url, caption: parsedImages.caption || '' }];
    }
    return [];
  }
  
  if (parsedImages.length === 0) return [];
  
  // Check if it's old format (string[]) or new format (TaskImage[])
  if (typeof parsedImages[0] === 'string') {
    // Old format: convert string[] to TaskImage[]
    return parsedImages.map((url: string) => {
      // Handle JSON strings in array
      if (url.startsWith('{') || url.startsWith('[')) {
        try {
          const parsed = JSON.parse(url);
          if (typeof parsed === 'string') {
            return { url: parsed, caption: '' };
          }
          if (parsed.url) {
            return { url: parsed.url, caption: parsed.caption || '' };
          }
        } catch (e) {
          // Not valid JSON, use as-is
        }
      }
      return { url, caption: '' };
    });
  }
  
  // New format: ensure all items have url property
  // Process each element - handle JSON strings in array
  const mapped = parsedImages.map((item: string | TaskImage | { url?: string; caption?: string }): TaskImage | null => {
    // If item is a JSON string, parse it
    if (typeof item === 'string') {
      // Check if it's a JSON string
      if (item.startsWith('{') || item.startsWith('[')) {
        try {
          const parsed = JSON.parse(item);
          if (typeof parsed === 'string') {
            // Parsed to a string URL
            return { url: parsed, caption: '' };
          }
          if (parsed && typeof parsed === 'object' && 'url' in parsed && typeof parsed.url === 'string') {
            // Parsed to TaskImage object
            return { url: parsed.url, caption: (parsed.caption && typeof parsed.caption === 'string') ? parsed.caption : '' };
          }
          // Invalid parsed object
          return null;
        } catch (e) {
          // Not valid JSON, treat as plain URL
          return { url: item, caption: '' };
        }
      }
      // Plain URL string
      return { url: item, caption: '' };
    }
    
    // Item is already an object
    if (item && typeof item === 'object' && 'url' in item && typeof item.url === 'string') {
      // Check if url property is a JSON string
      const urlValue = item.url || '';
      if (typeof urlValue === 'string' && (urlValue.startsWith('{') || urlValue.startsWith('['))) {
        try {
          const parsed = JSON.parse(urlValue);
          if (parsed && typeof parsed === 'object' && parsed.url) {
            return { url: parsed.url, caption: parsed.caption || item.caption || '' };
          }
        } catch (e) {
          // Not valid JSON, use as-is
        }
      }
      if (item.url) {
        return { url: item.url, caption: item.caption || '' };
      }
    }
    
    // Invalid format, skip
    return null;
  });
  return mapped.filter((img: TaskImage | null): img is TaskImage => {
    return img !== null && img !== undefined && typeof img === 'object' && 'url' in img && typeof img.url === 'string' && img.url !== '';
  });
};

const AddTaskScreen: React.FC<AddTaskScreenProps> = ({ onDone, taskToEdit, currentDate }) => {
  const { lists, addTask, updateTask, deleteTask, addList, defaultListId, uploadTaskImages, user, getListRole } = useStore();

  const [canManageTasksForList, setCanManageTasksForList] = useState<boolean | null>(null); // null = loading or no list
  const [canDeleteTasksForList, setCanDeleteTasksForList] = useState<boolean | null>(null);

  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [listId, setListId] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().split('T')[0]);
  const [repeatConfig, setRepeatConfig] = useState<RepeatConfig | null>(null);
  const [isRepeatEnabled, setIsRepeatEnabled] = useState(false);
  const [carryOverEnabled, setCarryOverEnabled] = useState(true);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderTime, setReminderTime] = useState('09:00'); // Default to 9:00 AM
  const [isReminderTimePickerOpen, setIsReminderTimePickerOpen] = useState(false);
  const [isHoursDropdownOpen, setIsHoursDropdownOpen] = useState(false);
  const [isMinutesDropdownOpen, setIsMinutesDropdownOpen] = useState(false);
  const [urgencyEnabled, setUrgencyEnabled] = useState(false);
  const [urgency, setUrgency] = useState<Urgency>(null);
  const [isUrgencySelectorOpen, setIsUrgencySelectorOpen] = useState(false);
  const [taskCompletionMode, setTaskCompletionMode] = useState<'any' | 'all'>('any');
  const [subtasks, setSubtasks] = useState<SubTask[]>([]);
  const [images, setImages] = useState<TaskImage[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewImageIndex, setPreviewImageIndex] = useState(0);
  
  // Tooltip states
  const [tooltipOpen, setTooltipOpen] = useState<{
    carryForward: boolean;
    reminder: boolean;
    repeat: boolean;
    urgency: boolean;
  }>({
    carryForward: false,
    reminder: false,
    repeat: false,
    urgency: false,
  });
  
  const carryForwardTooltipRef = useRef<HTMLSpanElement>(null);
  const reminderTooltipRef = useRef<HTMLSpanElement>(null);
  const repeatTooltipRef = useRef<HTMLSpanElement>(null);
  const urgencyTooltipRef = useRef<HTMLSpanElement>(null);
  
  const [isDirty, setIsDirty] = useState(false);
  const [initialState, setInitialState] = useState<Record<string, any> | null>(null);
  const isInitializedRef = useRef(false);
  const pendingInitializationRef = useRef(false);

  const [activeRepeatView, setActiveRepeatView] = useState<'weekly' | 'monthly'>('weekly');
  const [isListSelectorOpen, setIsListSelectorOpen] = useState(false);
  const [_isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [showDateCalendar, setShowDateCalendar] = useState(false);
  const [showNewListInput, setShowNewListInput] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [pendingLists, setPendingLists] = useState<Array<{ id: string; name: string }>>([]);
  // const [_subtaskUIState, setSubtaskUIState] = useState<Record<string, { isCalendarOpen: boolean; activeRepeatView: 'weekly' | 'monthly' }>>({}); // Зарезервировано на будущее
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [isAddingSubtask, setIsAddingSubtask] = useState(false);
  const newSubtaskInputRef = useRef<HTMLInputElement>(null);
  
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [highlightTitle, setHighlightTitle] = useState(false);
  const [highlightList, setHighlightList] = useState(false);
  const [isTitleVisible, setIsTitleVisible] = useState(true);
  
  const isNavigatingAway = useRef(false);

  // Refs for toggle switches to sync styles
  const carryOverToggleRef = useRef<HTMLButtonElement>(null);
  const reminderToggleRef = useRef<HTMLButtonElement>(null);
  const repeatToggleRef = useRef<HTMLButtonElement>(null);
  const urgencyToggleRef = useRef<HTMLButtonElement>(null);

  const listSelectorRef = useRef<HTMLDivElement>(null);
  const urgencySelectorRef = useRef<HTMLDivElement>(null);
  const datePickerRef = useRef<HTMLDivElement>(null);
  const repeatConfigRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const detailsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const newListInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const reminderTimePickerRef = useRef<HTMLDivElement>(null);
  const hoursDropdownRef = useRef<HTMLDivElement>(null);
  const minutesDropdownRef = useRef<HTMLDivElement>(null);
  const reminderSectionRef = useRef<HTMLDivElement>(null);
  const repeatSectionRef = useRef<HTMLDivElement>(null);
  const everydayPresetRef = useRef<HTMLButtonElement>(null);
  const weekdaysPresetRef = useRef<HTMLButtonElement>(null);
  const weekendsPresetRef = useRef<HTMLButtonElement>(null);
  const weeklyButtonRef = useRef<HTMLButtonElement>(null);
  const monthlyButtonRef = useRef<HTMLButtonElement>(null);

  // const _keyboardOverlap = useKeyboardOverlap(); // Зарезервировано на будущее

  // Permission to add/edit and delete tasks in the selected list (for shared lists)
  useEffect(() => {
    if (!listId || listId.startsWith('temp-') || !user?.id) {
      setCanManageTasksForList(null);
      setCanDeleteTasksForList(null);
      return;
    }
    const list = lists.find((l) => l.id === listId);
    if (list && (list.ownerId === user.id || list.userId === user.id)) {
      setCanManageTasksForList(true);
      setCanDeleteTasksForList(true);
      return;
    }
    getListRole(listId, user.id).then((role) => {
      setCanManageTasksForList(role === 'admin' || role === 'edit');
      setCanDeleteTasksForList(role === 'edit');
    });
  }, [listId, user?.id, lists, getListRole]);

  const hasInitializedRef = useRef(false);
  const previousTaskIdRef = useRef<string | null>(null);
  const previousDefaultListIdRef = useRef<string | null>(defaultListId || null);
  const titleRef = useRef('');
  const detailsRef = useRef('');
  // Синхронизируем refs с состоянием при каждом изменении
  useEffect(() => {
    titleRef.current = title;
    detailsRef.current = details;
  }, [title, details]);

  // ИСПРАВЛЕНИЕ: Гарантируем сброс флагов инициализации при монтировании компонента
  // Это исправляет баг в Safari, когда иногда при открытии формы отображаются только title и details
  // Используем useLayoutEffect для гарантии выполнения перед рендером
  useLayoutEffect(() => {
    // Сбрасываем флаги инициализации при монтировании, чтобы гарантировать правильную инициализацию
    // Это особенно важно для Safari, где refs могут сохраняться между рендерами
    hasInitializedRef.current = false;
    pendingInitializationRef.current = false;
  }, []);

  // Save and restore scroll position for addTask screen
  useEffect(() => {
    const viewKey = taskToEdit?.id ? `addTask-edit-${taskToEdit.id}` : 'addTask-new';
    
    // Always start at the top when opening a task
    // Use multiple attempts to ensure scroll position is reset
    const resetScroll = () => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    };
    
    // Reset immediately
    resetScroll();
    
    // Reset after a short delay to catch any late scrolls
    const timeout1 = setTimeout(resetScroll, 0);
    const timeout2 = setTimeout(resetScroll, 50);
    const timeout3 = setTimeout(resetScroll, 100);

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
      clearTimeout(timeout1);
      clearTimeout(timeout2);
      clearTimeout(timeout3);
      if (container) {
        container.removeEventListener('scroll', handleScroll);
      }
      if (scrollTimeout !== null) {
        clearTimeout(scrollTimeout);
      }
    };
  }, [taskToEdit?.id]);


  useEffect(() => {
    // Check if we're editing an existing task (has id) vs creating a new one
    const isEditingExistingTask = taskToEdit && taskToEdit.id;
    const currentTaskId = taskToEdit?.id ?? null;
    const firstRun = !hasInitializedRef.current;
    const taskChanged = previousTaskIdRef.current !== currentTaskId;
    const defaultChanged = previousDefaultListIdRef.current !== defaultListId && !isEditingExistingTask;
    // ИСПРАВЛЕНИЕ 1: Не сбрасывать состояние при изменении lists, если пользователь уже ввел данные
    const hasUserInput = titleRef.current.trim().length > 0 || detailsRef.current.trim().length > 0;
    const listsChanged = lists.length > 0 && !isEditingExistingTask && !hasUserInput; // Только если нет пользовательского ввода

    // КРИТИЧЕСКОЕ ИСПРАВЛЕНИЕ: Гарантируем инициализацию, если состояние не инициализировано
    // Это исправляет баг, когда после обновления страницы поля не показываются
    // Проверяем, что это новая задача и состояние действительно пустое (не инициализировано)
    // Это важно для случаев, когда refs могут сохраняться (например, при hot reload), но состояние теряется
    const stateNotInitialized = !isEditingExistingTask && !title && !details && subtasks.length === 0 && !listId && !dueDate;
    const needsInitialization = stateNotInitialized && !firstRun; // Если состояние пустое, но firstRun false - значит нужно инициализировать

    // ИСПРАВЛЕНИЕ: Всегда инициализируем при первом рендере, даже если lists еще не загружены
    // Это гарантирует, что все элементы формы будут отображаться сразу
    const shouldInitialize = firstRun || taskChanged || defaultChanged || listsChanged || needsInitialization;

    if (shouldInitialize) {
      // Reset initialization flag when task changes
      if (taskChanged) {
        isInitializedRef.current = false;
      }
      
      // Calculate default listId - prioritize defaultListId if it exists in lists
      // If defaultListId is null/empty, leave listId empty (user selected "None")
      // If lists are not loaded yet, we'll set it in the separate useEffect
      let defaultListIdValue = '';
      if (lists.length > 0) {
        if (defaultListId && typeof defaultListId === 'string' && defaultListId.trim() !== '' && lists.find(l => l.id === defaultListId)) {
          // Use defaultListId if it exists and is valid
          defaultListIdValue = defaultListId;
        }
        // If defaultListId is null/empty, leave defaultListIdValue empty (don't use first list)
      }
      // If lists are empty, leave defaultListIdValue empty - it will be set by the other useEffect
      
      logger.debug('AddTaskScreen: Initializing state', { 
        firstRun, 
        taskChanged, 
        defaultChanged,
        listsChanged,
        hasUserInput,
        defaultListId, 
        defaultListIdType: typeof defaultListId,
        defaultListIdValue, 
        listsCount: lists.length,
        lists: lists.map(l => ({ id: l.id, name: l.name }))
      }, 'AddTaskScreen');
      
      // For new tasks, use dueDate from taskToEdit if provided (e.g., from TasksScreen with currentDate),
      // otherwise default to today's date
      const defaultDueDate = taskToEdit?.dueDate || new Date().toISOString().split('T')[0];
      
      const defaultState = {
        title: '',
        details: '',
        listId: defaultListIdValue,
        dueDate: defaultDueDate,
        repeatConfig: null,
        carryOver: true,
        subtasks: [],
        reminder: null,
        urgency: null,
        completionMode: 'any' as const,
        images: [],
      };

      // For repeating tasks, use currentDate instead of taskToEdit.dueDate
      // This ensures that when editing a repeating task on a specific date,
      // the dueDate matches the date being viewed, not the original creation date
      const isRepeatingTask = isEditingExistingTask && taskToEdit?.repeat;
      const effectiveDueDate = isRepeatingTask && currentDate
        ? currentDate
        : (taskToEdit?.dueDate || new Date().toISOString().split('T')[0]);
      
      const taskState = isEditingExistingTask
        ? {
            title: taskToEdit.title || '',
            details: taskToEdit.details || '',
            listId: taskToEdit.listId || '',
            dueDate: effectiveDueDate,
            repeatConfig: taskToEdit.repeat || null,
            carryOver: taskToEdit.carryOver ?? true,
            // CRITICAL: Ensure subtasks is always an array, even if undefined or null
            subtasks: Array.isArray(taskToEdit.subtasks) ? taskToEdit.subtasks : [],
            reminder: taskToEdit.reminder || null,
            urgency: taskToEdit.urgency || null,
            completionMode: taskToEdit.completionMode ?? 'any',
            images: normalizeImages(taskToEdit.images),
          }
        : defaultState;
      
      // ИСПРАВЛЕНИЕ 1: Сохраняем текущий title и details, если пользователь уже ввел данные
      const finalTitle = hasUserInput && !taskChanged ? titleRef.current : taskState.title;
      const finalDetails = hasUserInput && !taskChanged ? detailsRef.current : taskState.details;
      
      // Always update listId when editing existing task or when creating new task
      // For existing tasks, use the task's listId
      // For new tasks, use the defaultListIdValue
      setListId(taskState.listId);
      
      // Reset initialization flag before updating states
      isInitializedRef.current = false;
      
      setTitle(finalTitle);
      setDetails(finalDetails);
      // Обновляем refs после установки состояния
      titleRef.current = finalTitle;
      detailsRef.current = finalDetails;
      setDueDate(taskState.dueDate);
      setRepeatConfig(taskState.repeatConfig);
      setIsRepeatEnabled(!!taskState.repeatConfig);
      setCarryOverEnabled(taskState.carryOver ?? true);
      setSubtasks(taskState.subtasks);
      // Fix: Check if reminder exists and is not empty/null
      if (taskState.reminder && taskState.reminder.trim() !== '') {
        setReminderEnabled(true);
        setReminderTime(taskState.reminder);
      } else {
        setReminderEnabled(false);
        setReminderTime('09:00');
      }
      const taskUrgency = taskState.urgency;
      setUrgencyEnabled(!!taskUrgency);
      setUrgency(taskUrgency || null);
      setTaskCompletionMode(taskState.completionMode ?? 'any');
      setImages(normalizeImages(taskState.images));
      setActiveRepeatView(taskToEdit?.repeat?.type || 'weekly');
      setNewSubtaskTitle('');
      setEditingSubtaskId(null);
      setIsAddingSubtask(false);
      // ИСПРАВЛЕНИЕ 1: Не сбрасывать pendingLists при изменении lists, если пользователь создал новый список
      if (taskChanged) {
      setPendingLists([]);
      }
      
      // Reset initialization flags
      setInitialState(null);
      setIsDirty(false);
      isInitializedRef.current = false;
      pendingInitializationRef.current = true;

      hasInitializedRef.current = true;
    }

    previousTaskIdRef.current = currentTaskId;
    previousDefaultListIdRef.current = defaultListId || null;
  }, [taskToEdit, defaultListId, lists]);
  
  // Set initialState after all state updates and effects are processed
  // This must run after the listId update effect (lines 280-365) completes
  useEffect(() => {
    // Only set initialState once after initialization, when pending and not yet initialized
    if (pendingInitializationRef.current && initialState === null && !isInitializedRef.current) {
      // Use a timeout to ensure all effects (including listId update) have completed
      const timeoutId = setTimeout(() => {
        // Double-check conditions to avoid race conditions
        if (pendingInitializationRef.current && initialState === null && !isInitializedRef.current) {
          const currentState = {
            title,
            details,
            listId,
            dueDate,
            repeatConfig,
            carryOver: carryOverEnabled,
            subtasks,
            reminder: reminderEnabled ? reminderTime : null,
            urgency: urgencyEnabled ? urgency : null,
            completionMode: taskCompletionMode,
            images,
          };
          setInitialState(currentState);
          setIsDirty(false);
          isInitializedRef.current = true;
          pendingInitializationRef.current = false;
        }
      }, 150); // Delay to let all effects complete (including reminder state)
      
      return () => clearTimeout(timeoutId);
    }
  }, [title, details, listId, dueDate, repeatConfig, carryOverEnabled, subtasks, reminderEnabled, reminderTime, urgencyEnabled, urgency, taskCompletionMode, images, initialState]);

  // Update listId when lists load or defaultListId changes (for new tasks only)
  // This effect ensures that when lists are loaded, we set the correct default list
  useEffect(() => {
    // Check if we're editing an existing task (has id) vs creating a new one
    const isEditingExistingTask = taskToEdit && taskToEdit.id;
    
    logger.debug('AddTaskScreen: Second useEffect triggered', { 
      taskToEdit: !!taskToEdit,
      taskToEditId: taskToEdit?.id,
      isEditingExistingTask,
      listsCount: lists.length, 
      defaultListId,
      lists: lists.map(l => ({ id: l.id, name: l.name }))
    }, 'AddTaskScreen');
    
    // Only update for new tasks (not editing existing tasks)
    if (isEditingExistingTask) {
      logger.debug('AddTaskScreen: Skipping - editing existing task', undefined, 'AddTaskScreen');
      return;
    }
    
    // Wait for lists to be loaded
    if (lists.length === 0) {
      logger.debug('AddTaskScreen: Skipping - lists empty', undefined, 'AddTaskScreen');
      return;
    }
    
    // ИСПРАВЛЕНИЕ 1: Не обновлять listId если пользователь уже выбрал список (включая pending lists)
    // Проверяем, есть ли уже выбранный список (включая временные)
    const hasSelectedList = listId && (lists.find(l => l.id === listId) || pendingLists.find(p => p.id === listId));
    if (hasSelectedList) {
      logger.debug('AddTaskScreen: Skipping - user already selected a list', { listId }, 'AddTaskScreen');
      return;
    }
    
    // Determine the target listId
    let targetListId = '';
    
    // Check if defaultListId exists and is valid
    const validDefaultListId = defaultListId && typeof defaultListId === 'string' && defaultListId.trim() !== '';
    if (validDefaultListId) {
      const foundList = lists.find(l => l.id === defaultListId);
      if (foundList) {
        // Use defaultListId if it exists in lists
        targetListId = defaultListId;
        logger.debug('AddTaskScreen: Found defaultListId in lists', { defaultListId, listName: foundList.name }, 'AddTaskScreen');
      } else {
        // If defaultListId doesn't exist in lists, leave empty (user might have selected "None")
        logger.warn('AddTaskScreen: defaultListId not found in lists, leaving empty', { 
          defaultListId, 
          lists: lists.map(l => ({ id: l.id, name: l.name })) 
        }, 'AddTaskScreen');
        targetListId = '';
      }
    } else {
      // No defaultListId (user selected "None"), leave empty - don't use first list
      logger.debug('AddTaskScreen: No defaultListId (None selected), leaving listId empty', undefined, 'AddTaskScreen');
      targetListId = '';
    }
    
    // Always update listId if we have a valid target
    // Use functional update to get current listId value
    setListId(currentListId => {
      logger.debug('AddTaskScreen: setListId callback', { targetListId, currentListId }, 'AddTaskScreen');
      
      // Always update if we have a target and it's different from current
      if (targetListId && targetListId !== currentListId) {
        logger.debug('AddTaskScreen: Updating listId (target different)', { 
          targetListId, 
          currentListId, 
          defaultListId, 
          defaultListIdType: typeof defaultListId,
          validDefaultListId,
          listsCount: lists.length, 
          lists: lists.map(l => ({ id: l.id, name: l.name })) 
        }, 'AddTaskScreen');
        return targetListId;
      }
      
      // If current listId is empty or doesn't exist in lists, update it
      const currentListExists = currentListId && lists.find(l => l.id === currentListId);
      if (!currentListExists && targetListId) {
        logger.debug('AddTaskScreen: Updating listId (current invalid or empty)', { 
          targetListId, 
          currentListId, 
          defaultListId, 
          listsCount: lists.length 
        }, 'AddTaskScreen');
        return targetListId;
      }
      
      logger.debug('AddTaskScreen: Keeping current listId', { currentListId, targetListId }, 'AddTaskScreen');
      return currentListId;
    });
  }, [lists, defaultListId, taskToEdit, listId, pendingLists]);
  
  // Check for unsaved changes
  // Use useLayoutEffect to ensure this runs after state updates but before paint
  useLayoutEffect(() => {
    // Don't check for changes until initialization is complete and initialState is set
    if (!isInitializedRef.current || initialState === null) {
      setIsDirty(false);
      return;
    }
    
    const currentState = { title, details, listId, dueDate, repeatConfig, carryOver: carryOverEnabled, subtasks, reminder: reminderEnabled ? reminderTime : null, urgency: urgencyEnabled ? urgency : null, completionMode: taskCompletionMode, images };
    // A deep comparison is needed for the repeatConfig object. Must match initialState shape exactly.
    setIsDirty(!isEqual(initialState, currentState));
  }, [title, details, listId, dueDate, repeatConfig, carryOverEnabled, subtasks, reminderEnabled, reminderTime, urgencyEnabled, urgency, taskCompletionMode, images, initialState]);

  // Auto-disable carry forward if task repeats every day
  useEffect(() => {
    if (!repeatConfig || repeatConfig.type !== 'weekly') return;
    
    const allDays = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F, DayOfWeek.S, DayOfWeek.Su];
    const days = [...repeatConfig.days].sort((a, b) => allDays.indexOf(a) - allDays.indexOf(b));
    const isEveryday = days.length === allDays.length && allDays.every(d => days.includes(d));
    
    if (isEveryday && carryOverEnabled) {
      setCarryOverEnabled(false);
      logger.debug('Carry forward automatically disabled because task repeats every day', undefined, 'AddTaskScreen');
    }
  }, [repeatConfig, carryOverEnabled]);

  // Track title visibility for header display
  useEffect(() => {
    if (!titleInputRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          setIsTitleVisible(entry.isIntersecting);
        });
      },
      {
        threshold: 0, // Trigger when any part is visible
        rootMargin: '0px',
      }
    );

    observer.observe(titleInputRef.current);

    return () => {
      observer.disconnect();
    };
  }, []);

  // Sync toggle switch styles with state to prevent disappearing on touch
  useEffect(() => {
    const syncToggleStyle = (element: HTMLElement | null, enabled: boolean) => {
      if (element) {
        const isDark = document.documentElement.classList.contains('dark');
        const bgColor = enabled 
          ? (isDark ? '#D0BCFF' : '#6750A4')
          : (isDark ? '#49454F' : '#E7E0EC');
        element.style.setProperty('background-color', bgColor, 'important');
      }
    };
    
    syncToggleStyle(carryOverToggleRef.current, carryOverEnabled);
    syncToggleStyle(reminderToggleRef.current, reminderEnabled);
    syncToggleStyle(repeatToggleRef.current, isRepeatEnabled);
    syncToggleStyle(urgencyToggleRef.current, urgencyEnabled);
  }, [carryOverEnabled, reminderEnabled, isRepeatEnabled, urgencyEnabled]);

  // Helper function to scroll element into view
  const scrollToElement = (elementRef: React.RefObject<HTMLElement>, delay: number = 200) => {
      setTimeout(() => {
      if (elementRef.current && scrollContainerRef.current) {
        const element = elementRef.current;
          const container = scrollContainerRef.current;
          const footer = footerRef.current;
          
          // Calculate footer height
          const footerHeight = footer ? footer.offsetHeight : 0;
          
          // Get element position relative to container
          const elementRect = element.getBoundingClientRect();
          const containerRect = container.getBoundingClientRect();
          
          // Calculate if element is fully visible (accounting for footer)
          const viewportHeight = window.innerHeight;
          const elementBottom = elementRect.bottom;
          const availableHeight = viewportHeight - footerHeight;
          
          // If element doesn't fit or is cut off by footer, scroll to show it
          if (elementBottom > availableHeight || elementRect.top < containerRect.top) {
            // Scroll to show element with some padding above
            const scrollTarget = element.offsetTop - 20;
            container.scrollTo({
              top: scrollTarget,
              behavior: 'smooth'
            });
          }
        }
    }, delay);
  };

  // Auto-scroll to reminder section when it opens (but not on initial load)
  useEffect(() => {
    // Don't scroll on initial load - only when user toggles it
    if (!isInitializedRef.current) return;
    
    if (reminderEnabled && reminderSectionRef.current) {
      scrollToElement(reminderSectionRef, 200);
    }
  }, [reminderEnabled]);

  // Auto-scroll to repeat section when it opens or view changes (but not on initial load)
  useEffect(() => {
    // Don't scroll on initial load - only when user toggles it
    if (!isInitializedRef.current) return;
    
    if (isRepeatEnabled && repeatSectionRef.current) {
      scrollToElement(repeatSectionRef, 200);
    }
  }, [isRepeatEnabled, activeRepeatView]);

  // Auto-scroll to list selector when it opens
  useEffect(() => {
    if (isListSelectorOpen && listSelectorRef.current) {
      scrollToElement(listSelectorRef, 100);
    }
  }, [isListSelectorOpen]);

  // Auto-scroll to date picker when it opens
  useEffect(() => {
    if (isDatePickerOpen && datePickerRef.current) {
      scrollToElement(datePickerRef, 100);
    }
  }, [isDatePickerOpen, showDateCalendar]);

  // Auto-scroll to urgency selector when it opens
  useEffect(() => {
    if (urgencyEnabled && isUrgencySelectorOpen && urgencySelectorRef.current) {
      scrollToElement(urgencySelectorRef, 100);
    }
  }, [urgencyEnabled, isUrgencySelectorOpen]);

  // Auto-scroll to reminder time picker when it opens (but not on initial load)
  useEffect(() => {
    // Don't scroll on initial load - only when user opens it
    if (!isInitializedRef.current) return;
    
    if (reminderEnabled && isReminderTimePickerOpen && reminderTimePickerRef.current) {
      scrollToElement(reminderTimePickerRef, 100);
    }
  }, [reminderEnabled, isReminderTimePickerOpen]);

  // Sync preset button styles after repeatConfig changes (similar to DayButton)
  useEffect(() => {
    if (activeRepeatView === 'weekly') {
      const syncPresetStyle = (ref: React.RefObject<HTMLButtonElement>, preset: 'everyday' | 'weekdays' | 'weekends') => {
        if (ref.current) {
          const isDark = document.documentElement.classList.contains('dark');
          const isActive = isPresetActive(preset);
          const bgColor = isActive
            ? (isDark ? '#D0BCFF' : '#6750A4')
            : (isDark ? '#2B2930' : '#E7E0EC');
          const textColor = isActive
            ? (isDark ? '#EADDFF' : '#FFFFFF')
            : (isDark ? '#CAC4D0' : '#49454F');
          ref.current.style.setProperty('background-color', bgColor, 'important');
          ref.current.style.setProperty('color', textColor, 'important');
        }
      };
      
      syncPresetStyle(everydayPresetRef, 'everyday');
      syncPresetStyle(weekdaysPresetRef, 'weekdays');
      syncPresetStyle(weekendsPresetRef, 'weekends');
    }
  }, [repeatConfig, activeRepeatView]);

  // Sync Weekly/Monthly button text color
  useEffect(() => {
    const syncButtonTextColor = (ref: React.RefObject<HTMLButtonElement>, isActive: boolean) => {
      if (ref.current) {
        const isDark = document.documentElement.classList.contains('dark');
        const textColor = isActive
          ? (isDark ? '#EADDFF' : '#FFFFFF')
          : (isDark ? '#CAC4D0' : '#49454F');
        ref.current.style.setProperty('color', textColor, 'important');
      }
    };
    
    syncButtonTextColor(weeklyButtonRef, activeRepeatView === 'weekly');
    syncButtonTextColor(monthlyButtonRef, activeRepeatView === 'monthly');
  }, [activeRepeatView]);

  // Sync DateButton styles after repeatConfig changes (for monthly repeat)
  // This fixes Safari bug where button styles don't update correctly after touch events
  useEffect(() => {
    if (activeRepeatView === 'monthly' && isRepeatEnabled && repeatConfig?.type === 'monthly') {
      // Find all DateButton elements in the monthly grid
      const dateButtons = document.querySelectorAll('[data-monthly-day-button]');
      const isDark = document.documentElement.classList.contains('dark');
      const selectedDays = repeatConfig.days || [];
      
      dateButtons.forEach((button) => {
        const day = parseInt((button as HTMLElement).dataset.day || '0', 10);
        const isSelected = selectedDays.includes(day);
        
        const bgColor = isSelected
          ? (isDark ? '#D0BCFF' : '#6750A4')
          : (isDark ? '#2B2930' : '#E7E0EC');
        const textColor = isSelected
          ? (isDark ? '#EADDFF' : '#FFFFFF')
          : (isDark ? '#CAC4D0' : '#49454F');
        
        (button as HTMLElement).style.setProperty('background-color', bgColor, 'important');
        (button as HTMLElement).style.setProperty('color', textColor, 'important');
      });
    }
  }, [repeatConfig, activeRepeatView, isRepeatEnabled]);

  // Close reminder time picker when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (isReminderTimePickerOpen && reminderTimePickerRef.current && !reminderTimePickerRef.current.contains(event.target as Node)) {
        setIsReminderTimePickerOpen(false);
      }
      if (isHoursDropdownOpen && hoursDropdownRef.current && !hoursDropdownRef.current.contains(event.target as Node)) {
        setIsHoursDropdownOpen(false);
      }
      if (isMinutesDropdownOpen && minutesDropdownRef.current && !minutesDropdownRef.current.contains(event.target as Node)) {
        setIsMinutesDropdownOpen(false);
      }
    };

    if (isReminderTimePickerOpen || isHoursDropdownOpen || isMinutesDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [isReminderTimePickerOpen, isHoursDropdownOpen, isMinutesDropdownOpen]);

  // --- BACK NAVIGATION HANDLING ---
  const handleRequestClose = () => {
    if (isDirty) {
      setIsConfirmingClose(true);
    } else {
      setPendingLists([]);
      onDone();
    }
  };

  const handleDiscardChanges = () => {
    isNavigatingAway.current = true;
    setPendingLists([]);
    setIsConfirmingClose(false);
    // onDone will trigger history.back() in App.tsx
    // The flag will prevent the dialog from showing when popstate fires
    onDone();
  };
  
  useEffect(() => {
    const interceptBack = (_e: PopStateEvent) => {
        // If user confirmed navigation, allow it
        if (isNavigatingAway.current) {
            return;
        }
        
        // If there are unsaved changes, prevent navigation and show dialog
        if (isDirty) {
            // Cancel the navigation by pushing current state back
            window.history.pushState(null, '', window.location.href);
            setIsConfirmingClose(true);
        }
    };
    
    window.addEventListener('popstate', interceptBack);
    return () => {
      window.removeEventListener('popstate', interceptBack);
    };
  }, [isDirty]);


  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (listSelectorRef.current && !listSelectorRef.current.contains(event.target as Node)) {
        setIsListSelectorOpen(false);
        setShowNewListInput(false);
      }
      if (urgencySelectorRef.current && !urgencySelectorRef.current.contains(event.target as Node)) {
        setIsUrgencySelectorOpen(false);
      }
      if (datePickerRef.current && !datePickerRef.current.contains(event.target as Node)) {
        setIsDatePickerOpen(false);
        setShowDateCalendar(false);
      }
       if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  
  useEffect(() => {
    if (detailsTextareaRef.current) {
      const textarea = detailsTextareaRef.current;
      textarea.style.height = 'auto'; // Reset height to recalculate
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
  }, [details]);

  useEffect(() => {
    if (showNewListInput) {
      setTimeout(() => newListInputRef.current?.focus(), 0);
    }
  }, [showNewListInput]);

  // Автофокус на поле заголовка при создании новой задачи
  // CRITICAL for iOS Safari: Use aggressive focus handling similar to QuickAddTaskItem
  const hasAutoFocusedRef = useRef(false);
  
  // Use useLayoutEffect for immediate focus before paint - critical for iOS Safari
  useLayoutEffect(() => {
    // Фокусируем только для новых задач (нет taskToEdit.id) и когда заголовок пустой
    const isNewTask = !taskToEdit || !taskToEdit.id;
    if (!isNewTask || title) {
      hasAutoFocusedRef.current = false;
      return;
    }

    const input = titleInputRef.current;
    if (!input) return;

    // If already auto-focused, don't do it again
    if (hasAutoFocusedRef.current) return;

    // CRITICAL for iOS Safari: Focus immediately in layout phase
    // This runs synchronously before browser paint, which helps maintain keyboard
    // Prevent scroll when focusing
    try {
      input.focus({ preventScroll: true });
      hasAutoFocusedRef.current = true;
      // Ensure scroll stays at top after focus
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    } catch (e) {
      // Ignore focus errors
    }
  }, [taskToEdit, title]);
  
  useEffect(() => {
    // Фокусируем только для новых задач (нет taskToEdit.id) и когда заголовок пустой
    const isNewTask = !taskToEdit || !taskToEdit.id;
    if (!isNewTask || title) {
      hasAutoFocusedRef.current = false;
      return;
    }

    const input = titleInputRef.current;
    if (!input) return;

    // Если уже был автофокус, не делаем его снова
    if (hasAutoFocusedRef.current) return;

    // Функция для фокуса поля (только для начального автофокуса)
    const focusInput = () => {
      if (input && document.activeElement !== input && !title) {
        try {
          input.focus({ preventScroll: true });
          hasAutoFocusedRef.current = true;
          // Ensure scroll stays at top after focus
          if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = 0;
          }
        } catch (e) {
          // Игнорируем ошибки фокуса
        }
      }
    };

    // CRITICAL for iOS Safari: Multiple focus attempts with different delays
    // Similar to QuickAddTaskItem approach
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

    // Для iOS Safari: обработчик первого касания где угодно на экране
    // ВАЖНО: Удаляем этот обработчик сразу после первого использования или когда поле уже сфокусировано
    const handleFirstTouch = (e: TouchEvent) => {
      // Игнорируем касания на интерактивных элементах (кнопки, другие инпуты)
      const target = e.target as HTMLElement;
      
      // КРИТИЧНО: Игнорируем касания самого поля заголовка (у него есть свой обработчик)
      // Это предотвращает конфликт и повторные срабатывания на Android/iOS
      // Проверяем более тщательно, включая родительские элементы
      if (target === input || 
          input.contains(target) || 
          target.closest('input') === input ||
          target.closest('[data-title-input]') === input) {
        // Позволяем обработчику на input самому управлять фокусом
        // Не удаляем обработчик здесь, чтобы не мешать повторным нажатиям
        return;
      }

      // Если поле уже сфокусировано, не делаем ничего
      if (document.activeElement === input) {
        return;
      }

      if (
        target.tagName === 'BUTTON' || 
        target.tagName === 'INPUT' || 
        target.tagName === 'TEXTAREA' ||
        target.closest('button') ||
        target.closest('textarea') ||
        target.closest('[role="button"]') ||
        target.closest('[role="switch"]')
      ) {
        return; // Не фокусируем, если пользователь кликает на другой интерактивный элемент
      }

      // Фокусируем поле при первом касании только один раз (для новых задач)
      if (!hasAutoFocusedRef.current && !title) {
        focusInput();
      }
    };

    // Добавляем обработчик для iOS (только один раз, будет удален после использования)
    document.addEventListener('touchstart', handleFirstTouch, { once: false, passive: true });

    return () => {
      document.removeEventListener('touchstart', handleFirstTouch);
    };
  }, [taskToEdit?.id, title]); // Зависимости: проверяем при изменении taskToEdit.id и title

  // Дополнительный обработчик для надежной установки фокуса на мобильных устройствах
  // Используем addEventListener с { passive: false } для возможности preventDefault
  // Это исправляет проблему, когда курсор сбрасывается после закрытия клавиатуры
  useEffect(() => {
    const input = titleInputRef.current;
    if (!input) return;

    const handleTouchEnd = (e: TouchEvent) => {
      // Убеждаемся, что касание было на самом input
      const target = e.target as Node;
      if (target === input || input.contains(target)) {
        // preventDefault возможен, так как мы используем { passive: false }
        e.preventDefault();
        e.stopPropagation();
        
        // Устанавливаем фокус с задержкой для надежности
        // Используем несколько попыток для мобильных устройств
        const focusInput = () => {
          const currentInput = titleInputRef.current;
          if (currentInput && document.activeElement !== currentInput) {
            currentInput.focus();
            // Устанавливаем курсор в конец текста, если есть текст
            if (currentInput.value) {
              setTimeout(() => {
                if (currentInput) {
                  currentInput.setSelectionRange(currentInput.value.length, currentInput.value.length);
                }
              }, 0);
            }
          }
        };

        requestAnimationFrame(() => {
          focusInput();
          // Дополнительная попытка для надежности на мобильных
          setTimeout(() => {
            focusInput();
          }, 0);
        });
      }
    };

    // Добавляем обработчик с { passive: false } для возможности preventDefault
    input.addEventListener('touchend', handleTouchEnd, { passive: false });

    return () => {
      input.removeEventListener('touchend', handleTouchEnd);
    };
  }, []); // Запускаем только один раз при монтировании компонента

  // Обновляем padding-bottom скролл-контейнера при изменении высоты footer
  useEffect(() => {
    if (scrollContainerRef.current && footerRef.current) {
      const updatePadding = () => {
        if (scrollContainerRef.current && footerRef.current) {
          const footerRect = footerRef.current.getBoundingClientRect();
          const footerHeight = footerRect.height;
          scrollContainerRef.current.style.paddingBottom = `${footerHeight + 16}px`;
        }
      };
      
      updatePadding();
      
      // Обновляем при изменении размера окна или клавиатуры
      const resizeObserver = new ResizeObserver(updatePadding);
      if (footerRef.current) {
        resizeObserver.observe(footerRef.current);
      }
      
      window.addEventListener('resize', updatePadding);
      
      return () => {
        resizeObserver.disconnect();
        window.removeEventListener('resize', updatePadding);
      };
    }
  }, []);

  // Аккуратный скролл к полю ввода новой подзадачи
  useEffect(() => {
    if (!isAddingSubtask || !newSubtaskInputRef.current) return;
    const id = setTimeout(() => {
      try {
        newSubtaskInputRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      } catch {
        // scrollIntoView может бросить в старых браузерах – игнорируем
      }
    }, 160); // даём клавиатуре и лейауту стабилизироваться
    return () => clearTimeout(id);
  }, [isAddingSubtask, subtasks.length]);

  const handleCreateNewList = async () => {
    if(newListName.trim() !== '') {
        const tempId = `temp-${uuidv4()}`;
    const pendingList = { id: tempId, name: newListName.trim() };
        setPendingLists(prev => [...prev, pendingList]);
        setListId(tempId);
        setShowNewListInput(false);
        setNewListName('');

        setIsListSelectorOpen(false);
    }
  }

  const handleRepeatTypeChange = (type: 'weekly' | 'monthly') => {
    setActiveRepeatView(type);
    if (repeatConfig && repeatConfig.type !== type) {
        setRepeatConfig(null);
    }
  };

  const handleToggleRepeatEnabled = () => {
    setIsRepeatEnabled(prev => {
      const next = !prev;
      if (!next) {
        // Turning repeat off clears repeat configuration
        setRepeatConfig(null);
      }
      return next;
    });
  };

  const handleToggleUrgencyEnabled = () => {
    setUrgencyEnabled(prev => {
      const next = !prev;
      if (next) {
        // When enabling urgency, set default to medium
        setUrgency('medium');
      } else {
        // When disabling urgency, clear it
        setUrgency(null);
      }
      return next;
    });
  };

  const toggleWeeklyDay = (day: DayOfWeek) => {
    const currentDays = repeatConfig?.type === 'weekly' ? repeatConfig.days : [];
    const newDays = currentDays.includes(day)
        ? currentDays.filter(d => d !== day)
        : [...currentDays, day];
    
    if (newDays.length > 0) {
        setRepeatConfig({ type: 'weekly', days: newDays });
    } else {
        setRepeatConfig(null);
    }
  };

  const applyWeeklyPreset = (preset: 'everyday' | 'weekdays' | 'weekends') => {
    // Check if preset is already active
    const isActive = isPresetActive(preset);
    
    if (isActive) {
      // If preset is active, clear all days
      setRepeatConfig(null);
    } else {
      // Apply the preset
      let days: DayOfWeek[] = [];
      if (preset === 'everyday') {
        days = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F, DayOfWeek.S, DayOfWeek.Su];
      } else if (preset === 'weekdays') {
        days = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F];
      } else if (preset === 'weekends') {
        days = [DayOfWeek.S, DayOfWeek.Su];
      }
      setRepeatConfig({ type: 'weekly', days });
    }
    setActiveRepeatView('weekly');
  };

  // Зарезервировано на будущее
  // const _getRepeatDisplayText = () => {
  //   if (!repeatConfig) return 'Repeat';
  //   if (repeatConfig.type === 'weekly') {
  //     const allDays = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F, DayOfWeek.S, DayOfWeek.Su];
  //     const weekdays = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F];
  //     const weekends = [DayOfWeek.S, DayOfWeek.Su];
  //     
  //     const days = [...repeatConfig.days].sort((a, b) => allDays.indexOf(a) - allDays.indexOf(b));
  //     
  //     // Check if all days are selected
  //     if (days.length === allDays.length && allDays.every(d => days.includes(d))) return 'Every day';
  //     // Check if all weekdays are selected
  //     if (days.length === weekdays.length && weekdays.every(d => days.includes(d))) return 'Weekdays';
  //     // Check if all weekends are selected
  //     if (days.length === weekends.length && weekends.every(d => days.includes(d))) return 'Weekends';
  //     if (days.length > 0) return `${days.length} day${days.length > 1 ? 's' : ''} per week`;
  //     return 'Weekly';
  //   } else {
  //     if (repeatConfig.days.length > 0) return `${repeatConfig.days.length} day${repeatConfig.days.length > 1 ? 's' : ''} per month`;
  //     return 'Monthly';
  //   }
  // };

  const isPresetActive = (preset: 'everyday' | 'weekdays' | 'weekends'): boolean => {
    if (!repeatConfig || repeatConfig.type !== 'weekly') return false;
    const allDays = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F, DayOfWeek.S, DayOfWeek.Su];
    const weekdays = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F];
    const weekends = [DayOfWeek.S, DayOfWeek.Su];
    
    const days = [...repeatConfig.days].sort((a, b) => allDays.indexOf(a) - allDays.indexOf(b));
    
    if (preset === 'everyday') {
      return days.length === allDays.length && allDays.every(d => days.includes(d));
    } else if (preset === 'weekdays') {
      return days.length === weekdays.length && weekdays.every(d => days.includes(d));
    } else if (preset === 'weekends') {
      return days.length === weekends.length && weekends.every(d => days.includes(d));
    }
    return false;
  };

  // Check if task repeats every day
  const isRepeatEveryday = (): boolean => {
    return isPresetActive('everyday');
  };
  
  const toggleMonthlyDay = (day: number) => {
    const currentDays = repeatConfig?.type === 'monthly' ? repeatConfig.days : [];
    const newDays = currentDays.includes(day)
        ? currentDays.filter(d => d !== day)
        : [...currentDays, day];

    if (newDays.length > 0) {
        setRepeatConfig({ type: 'monthly', days: newDays });
    } else {
        setRepeatConfig(null);
    }
  };

  // Subtask repeat functions - Зарезервировано на будущее
  // const _handleSubtaskRepeatTypeChange = (subtaskId: string, type: 'weekly' | 'monthly') => {
  //   setSubtaskUIState(prev => ({
  //     ...prev,
  //     [subtaskId]: { ...prev[subtaskId], activeRepeatView: type }
  //   }));
  //   const subtask = subtasks.find(st => st.id === subtaskId);
  //   if (subtask && subtask.repeat && subtask.repeat.type !== type) {
  //     handleUpdateSubtask(subtaskId, { repeat: null });
  //   }
  // };

  // const _toggleSubtaskWeeklyDay = (subtaskId: string, day: DayOfWeek) => {
  //   const subtask = subtasks.find(st => st.id === subtaskId);
  //   if (!subtask) return;
  //   
  //   const currentDays = subtask.repeat?.type === 'weekly' ? subtask.repeat.days : [];
  //   const newDays = currentDays.includes(day)
  //       ? currentDays.filter(d => d !== day)
  //       : [...currentDays, day];
  //   
  //   if (newDays.length > 0) {
  //       handleUpdateSubtask(subtaskId, { repeat: { type: 'weekly', days: newDays } });
  //   } else {
  //       handleUpdateSubtask(subtaskId, { repeat: null });
  //   }
  // };
  
  // const _toggleSubtaskMonthlyDay = (subtaskId: string, day: number) => {
  //   const subtask = subtasks.find(st => st.id === subtaskId);
  //   if (!subtask) return;
  //   
  //   const currentDays = subtask.repeat?.type === 'monthly' ? subtask.repeat.days : [];
  //   const newDays = currentDays.includes(day)
  //       ? currentDays.filter(d => d !== day)
  //       : [...currentDays, day];

  //   if (newDays.length > 0) {
  //       handleUpdateSubtask(subtaskId, { repeat: { type: 'monthly', days: newDays } });
  //   } else {
  //       handleUpdateSubtask(subtaskId, { repeat: null });
  //   }
  // };
  
  const handleDateSelect = (date: string) => {
    logger.info('=== DATE CHANGED IN FORM ===', { 
      oldDate: dueDate, 
      newDate: date, 
      taskToEdit: taskToEdit?.id,
      isRepeating: !!taskToEdit?.repeat,
      originalDueDate: taskToEdit?.dueDate
    }, 'AddTaskScreen');
    setDueDate(date);
    setIsCalendarOpen(false);
    setShowDateCalendar(false);
    setIsDatePickerOpen(false);
  };

  // Helper function to get today's date in YYYY-MM-DD format
  const getTodayDate = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = (today.getMonth() + 1).toString().padStart(2, '0');
    const day = today.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Helper function to get tomorrow's date in YYYY-MM-DD format
  const getTomorrowDate = () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const year = tomorrow.getFullYear();
    const month = (tomorrow.getMonth() + 1).toString().padStart(2, '0');
    const day = tomorrow.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Helper function to format date for display (e.g., "Jan 15")
  const getFormattedDate = (dateStr: string) => {
    // Parse date string as local date (YYYY-MM-DD)
    const [year, month, day] = dateStr.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase();
  };

  // Determine which button should be active
  const todayDate = getTodayDate();
  const tomorrowDate = getTomorrowDate();
  const activeDateButton = dueDate === todayDate ? 'Today' : dueDate === tomorrowDate ? 'Tomorrow' : 'Other';

  const handleTodayClick = () => {
    setDueDate(todayDate);
    setIsCalendarOpen(false);
    setShowDateCalendar(false);
    setIsDatePickerOpen(false);
  };

  const handleTomorrowClick = () => {
    setDueDate(tomorrowDate);
    setIsCalendarOpen(false);
    setShowDateCalendar(false);
    setIsDatePickerOpen(false);
  };

  const handleOtherClick = () => {
    setShowDateCalendar(true);
  };

  // Get display text for date selector
  const getDateDisplayText = () => {
    if (dueDate === todayDate) {
      return 'today';
    }
    if (dueDate === tomorrowDate) {
      return 'tomorrow';
    }
    return getFormattedDate(dueDate);
  };

  // Validation helper functions
  const isValid = () => {
    return title.trim() && listId;
  };

  // Check if there are any changes when editing an existing task
  const hasChanges = () => {
    if (!taskToEdit?.id || !initialState) {
      // For new tasks, always allow saving if valid
      return true;
    }
    
    const currentState = {
      title,
      details,
      listId,
      dueDate,
      repeatConfig,
      carryOver: carryOverEnabled,
      subtasks,
      reminder: reminderEnabled ? reminderTime : null,
      urgency: urgencyEnabled ? urgency : null,
      completionMode: taskCompletionMode,
      images,
    };
    
    return !isEqual(initialState, currentState);
  };

  const getButtonText = () => {
    if (!title.trim()) {
      return 'enter title to save task';
    }
    if (!listId) {
      return 'select a list to save task';
    }
    return 'save task';
  };

  const highlightMissingField = () => {
    if (!title.trim()) {
      setHighlightTitle(true);
      // Scroll to title input and focus it
      if (titleInputRef.current) {
        titleInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => {
          titleInputRef.current?.focus();
        }, 300);
      }
      setTimeout(() => setHighlightTitle(false), 1000);
    } else if (!listId) {
      setHighlightList(true);
      // Scroll to list selector
      if (listSelectorRef.current) {
        listSelectorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Open list selector
        setIsListSelectorOpen(true);
      }
      setTimeout(() => setHighlightList(false), 1000);
    }
  };

  // Clear highlight when fields are filled
  useEffect(() => {
    if (title.trim() && highlightTitle) {
      setHighlightTitle(false);
    }
  }, [title, highlightTitle]);

  useEffect(() => {
    if (listId && highlightList) {
      setHighlightList(false);
    }
  }, [listId, highlightList]);

  const handleSubmit = async () => {
    logger.info('=== SAVE BUTTON CLICKED ===', { 
      title, 
      listId, 
      dueDate,
      taskToEdit: taskToEdit?.id,
      isEditing: !!taskToEdit?.id,
      isRepeating: !!taskToEdit?.repeat,
      originalDueDate: taskToEdit?.dueDate,
      currentDate: currentDate,
      initialStateDueDate: initialState?.dueDate,
      repeatConfig: repeatConfig,
      subtasksCount: subtasks.length
    }, 'AddTaskScreen');
    logger.debug('handleSubmit called', { title, listId, taskToEdit: taskToEdit?.id }, 'AddTaskScreen');

    if (listId && !listId.startsWith('temp-') && canManageTasksForList === false) {
      alert('You have view-only access to this list. You cannot add or edit tasks here.');
      return;
    }

    if (!title.trim() || !listId) {
      logger.warn('Validation failed: title or listId missing', undefined, 'AddTaskScreen');
      alert('Please enter a title and select a list.');
      return;
    }
    
    // Начинаем анимацию сохранения
    setIsSaving(true);
    setSaveSuccess(false);
    
    let finalListId = listId;

    if (finalListId.startsWith('temp-')) {
      logger.debug('Creating temporary list', finalListId, 'AddTaskScreen');
      const pendingList = pendingLists.find(p => p.id === finalListId);
      if (!pendingList) {
        logger.error('Pending list not found', finalListId, 'AddTaskScreen');
        alert('The selected list could not be found. Please select a valid list.');
        return;
      }

      let createdList;
      try {
        createdList = await addList({ name: String(pendingList.name) } as Omit<List, 'id' | 'position' | 'userId'> & { color?: string; textColor?: string });
      if (!createdList) {
          logger.error('Failed to create list: addList returned null/undefined', undefined, 'AddTaskScreen');
        // Error already handled inside addList; keep user on screen to retry or choose another list.
        return;
      }
        logger.debug('List created', createdList.id, 'AddTaskScreen');
        
        // ИСПРАВЛЕНИЕ: Ждем обновления состояния lists в контексте перед созданием задачи
        // Проверяем, что список появился в lists (максимум 5 попыток по 100мс)
        let listExists = false;
        for (let i = 0; i < 5; i++) {
          await new Promise(resolve => setTimeout(resolve, 100));
          listExists = lists.find(l => l.id === createdList.id) !== undefined;
          if (listExists) {
            logger.debug('List found in lists array', undefined, 'AddTaskScreen');
            break;
          }
        }
        
        if (!listExists) {
          logger.warn('List not found in lists array after waiting, but continuing anyway', undefined, 'AddTaskScreen');
        }
      } catch (error) {
        logger.error('Failed to create list', error, 'AddTaskScreen');
        const errorMessage = error instanceof Error ? error.message : 'Failed to create list. Please try again.';
        
        // Если список был создан локально (даже при сетевой ошибке), продолжаем создание задачи
        if (createdList) {
          logger.debug('List creation had network error, but list exists locally. Continuing with task creation', undefined, 'AddTaskScreen');
          finalListId = createdList.id;
          // Не показываем ошибку пользователю, так как список сохранен локально
        } else {
          // Список не был создан - показываем ошибку и останавливаемся
          alert(errorMessage);
          return;
        }
      }

      finalListId = createdList.id;
      setPendingLists(prev => prev.filter(p => p.id !== pendingList.id));
      setListId(createdList.id);
    }

    // Проверяем обязательные поля перед сохранением
    if (!title.trim()) {
      alert('Task title is required');
      return;
    }
    
    if (!finalListId) {
      alert('Please select a list for the task');
      return;
    }
    
    if (!dueDate) {
      alert('Please select a due date for the task');
      return;
    }

    const taskData = { 
      title: title.trim(), 
      details, 
      listId: finalListId, 
      dueDate, 
      repeat: repeatConfig, 
      carryOver: carryOverEnabled, 
      subtasks,
      reminder: reminderEnabled ? reminderTime : null,
      urgency: urgencyEnabled ? urgency : null,
      completionMode: taskCompletionMode,
      images: images
    };
    
    logger.debug('Task data prepared', { 
      ...taskData, 
      dueDateFromState: dueDate,
      taskToEditDueDate: taskToEdit?.dueDate 
    }, 'AddTaskScreen');
    logger.debug('Is editing?', !!taskToEdit?.id, 'AddTaskScreen');
    logger.debug('Final listId', finalListId, 'AddTaskScreen');
    logger.debug('Available lists', lists.map(l => ({ id: l.id, name: l.name })), 'AddTaskScreen');
    
    isNavigatingAway.current = true;

    try {
    if (taskToEdit && taskToEdit.id) {
        const originalDueDate = taskToEdit.dueDate;
        const formDueDate = taskData.dueDate;
        const isRepeatingTask = !!taskToEdit.repeat;
        
        logger.info('=== TASK UPDATE START ===', { 
          taskId: taskToEdit.id, 
          originalDueDate, 
          formDueDate, 
          isRepeatingTask,
          currentDate,
          taskRepeat: taskToEdit.repeat,
          taskRepeatType: taskToEdit.repeat?.type
        }, 'AddTaskScreen');
        
        // Start with taskData which contains the form values (including dueDate)
        const taskToUpdate = { ...taskToEdit, ...taskData } as Task;
        
        // CRITICAL FIX: For both repeating and non-repeating tasks, use the date from the form
        // The form date (formDueDate) is what the user selected, so we should always use it
        // For repeating tasks: if formDueDate differs from originalDueDate, user wants to change it
        // For non-repeating tasks: always use formDueDate (already working)
        
        // CRITICAL FIX: For repeating tasks, form is initialized with currentDate (viewing date)
        // So we need to check if user changed the date from the initial value (currentDate)
        // If formDueDate !== initialDueDate (which is currentDate), user changed it → update it
        // This is the key: even if formDueDate === originalDueDate, if it differs from initialDueDate,
        // user explicitly changed it and wants to update the task date
        if (isRepeatingTask) {
          // For repeating tasks: check if user changed the date from initial value (currentDate)
          const initialDueDate = initialState?.dueDate || currentDate;
          
          // User changed the date if formDueDate differs from the initial value (currentDate)
          const userChangedDate = initialDueDate !== undefined && formDueDate !== initialDueDate;
          
          logger.info('=== REPEATING TASK DATE CHECK ===', {
            originalDueDate,
            formDueDate,
            currentDate,
            initialDueDate,
            datesDifferFromOriginal: formDueDate !== originalDueDate,
            datesDifferFromInitial: formDueDate !== initialDueDate,
            userChangedDate: userChangedDate
          }, 'AddTaskScreen');
          
          if (userChangedDate) {
            // User changed the date from initial value (currentDate) - update it
            // Even if it equals originalDueDate, user explicitly selected it, so update
            taskToUpdate.dueDate = formDueDate;
            logger.info('=== UPDATING REPEATING TASK DATE ===', { 
              originalDueDate, 
              formDueDate, 
              currentDate,
              initialDueDate,
              finalDueDate: taskToUpdate.dueDate 
            }, 'AddTaskScreen');
          } else {
            // User didn't change the date from initial value (currentDate) - preserve original
            taskToUpdate.dueDate = originalDueDate;
            logger.info('=== PRESERVING REPEATING TASK DATE ===', { 
              originalDueDate, 
              formDueDate, 
              currentDate,
              initialDueDate
            }, 'AddTaskScreen');
          }
        } else {
          // For non-repeating tasks: ALWAYS use the date from the form, no exceptions
          // This is already working correctly
          taskToUpdate.dueDate = formDueDate;
          logger.debug('Updating dueDate for non-repeating task', { originalDueDate, formDueDate, finalDueDate: taskToUpdate.dueDate }, 'AddTaskScreen');
        }
        
        // CRITICAL: Log ALL task parameters before sending to updateTask
        logger.info('=== SAVING TASK - ALL PARAMETERS ===', {
          taskId: taskToUpdate.id,
          title: taskToUpdate.title,
          details: taskToUpdate.details,
          listId: taskToUpdate.listId,
          dueDate: taskToUpdate.dueDate,
          originalDueDate: originalDueDate,
          formDueDate: formDueDate,
          currentDate: currentDate,
          isRepeatingTask: isRepeatingTask,
          repeat: taskToUpdate.repeat,
          carryOver: taskToUpdate.carryOver,
          subtasks: taskToUpdate.subtasks?.length || 0,
          reminder: taskToUpdate.reminder,
          urgency: taskToUpdate.urgency,
          completedOn: taskToUpdate.completedOn,
          position: taskToUpdate.position,
          initialStateDueDate: initialState?.dueDate,
          fullTaskObject: taskToUpdate
        }, 'AddTaskScreen');
        
        // CRITICAL: Log the final task data before sending to updateTask
        logger.debug('Task to update (final)', { 
          id: taskToUpdate.id, 
          title: taskToUpdate.title, 
          dueDate: taskToUpdate.dueDate,
          originalDueDate,
          formDueDate,
          isRepeatingTask
        }, 'AddTaskScreen');
        
      await updateTask(taskToUpdate);
        logger.info('=== TASK SAVED SUCCESSFULLY ===', { 
          taskId: taskToUpdate.id,
          finalDueDate: taskToUpdate.dueDate,
          title: taskToUpdate.title
        }, 'AddTaskScreen');
        logger.debug('Task updated successfully', { finalDueDate: taskToUpdate.dueDate }, 'AddTaskScreen');
    } else {
        logger.debug('Creating new task', undefined, 'AddTaskScreen');
      await addTask(taskData, { quickAdd: false });
        logger.debug('Task created successfully', undefined, 'AddTaskScreen');
      }
      
      // Показываем анимацию успеха
      setSaveSuccess(true);
      setIsSaving(false);
      
      // Ждем немного, чтобы пользователь увидел галочку
      await new Promise(resolve => setTimeout(resolve, 500));
      
      logger.debug('Calling onDone() to close screen', undefined, 'AddTaskScreen');
    setPendingLists([]);
    onDone();
      logger.debug('onDone() called', undefined, 'AddTaskScreen');
    } catch (error) {
      logger.error('Failed to save task', error, 'AddTaskScreen');
      logger.error('Error details', {
        name: error instanceof Error ? error.name : 'Unknown',
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        taskData: taskData
      }, 'AddTaskScreen');
      setIsSaving(false);
      setSaveSuccess(false);
      isNavigatingAway.current = false; // Отменяем навигацию при ошибке
      // Показываем ошибку пользователю с более подробной информацией
      let errorMessage = 'Failed to save task. Please try again.';
      if (error instanceof Error) {
        if (error.message.includes('Validation failed')) {
          errorMessage = `Validation error: ${error.message}`;
        } else if (error.message.includes('List does not exist')) {
          errorMessage = `List error: ${error.message}`;
        } else if (error.message.includes('reminder') || error.message.includes('column')) {
          errorMessage = 'Database error: Please try again. The reminder feature may not be available yet.';
        } else {
          errorMessage = error.message;
        }
      }
      alert(errorMessage);
      // Остаёмся на экране, чтобы пользователь мог исправить и попробовать снова
    }
  };
  
  const handleConfirmDelete = async () => {
    if (taskToEdit && taskToEdit.id) {
        try {
        isNavigatingAway.current = true;
        await deleteTask(taskToEdit.id);
        setIsDeleteDialogOpen(false);
        onDone();
        } catch (error) {
            logger.error('Failed to delete task', error, 'AddTaskScreen');
            isNavigatingAway.current = false;
            alert(error instanceof Error ? error.message : 'Failed to delete task. Please try again.');
            setIsDeleteDialogOpen(false);
        }
    }
  };

  // Subtask management functions
  const toggleInlineSubtaskCompletion = (subtaskId: string) => {
    setSubtasks(prev =>
      prev.map(subtask => {
        if (subtask.id !== subtaskId) return subtask;
        const targetDate = subtask.dueDate || dueDate;
        const isCompleted = subtask.completedOn.includes(targetDate);
        const updatedCompletedOn = isCompleted
          ? subtask.completedOn.filter(date => date !== targetDate)
          : [...subtask.completedOn, targetDate];
        return { ...subtask, completedOn: updatedCompletedOn };
      })
    );
  };

  const handleAddSubtask = () => {
    if (!newSubtaskTitle.trim()) {
      setIsAddingSubtask(false);
      return;
    }
    
    const maxPosition = subtasks.length > 0 ? Math.max(...subtasks.map(st => st.position)) : -1;
    const newSubtask: SubTask = {
      id: uuidv4(),
      title: newSubtaskTitle.trim(),
      details: '',
      completedOn: [],
      position: maxPosition + 1,
      carryOver: true,
      repeat: null,
      // dueDate is optional, will use parent task's dueDate if not set
    };
    setSubtasks([...subtasks, newSubtask]);
    setNewSubtaskTitle('');
    // Остаёмся в режиме добавления, фокусируем поле —
    // эффект выше сам прокрутит его в видимую область
    setIsAddingSubtask(true);
    setTimeout(() => newSubtaskInputRef.current?.focus(), 0);
  };

  const handleSubtaskKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddSubtask();
    }
  };

  const handleStartAddingSubtask = () => {
    setIsAddingSubtask(true);
    // Дадим React отрисовать поле, потом сфокусируем и проскроллим
    setTimeout(() => {
      newSubtaskInputRef.current?.focus();
    }, 0);
  };

  const PresetButton = React.forwardRef<HTMLButtonElement, { 
    preset: 'everyday' | 'weekdays' | 'weekends';
    label: string;
    onClick: () => void;
  }>(({ preset, label, onClick }, ref) => {
    const isActive = isPresetActive(preset);
    return (
      <button
        ref={ref}
        type="button"
        data-no-bg-change
        onClick={onClick}
        onTouchStart={(e) => {
          e.preventDefault();
          const target = e.currentTarget;
          const isDark = document.documentElement.classList.contains('dark');
          const bgColor = isActive
            ? (isDark ? '#D0BCFF' : '#6750A4')
            : (isDark ? '#2B2930' : '#E7E0EC');
          const textColor = isActive
            ? (isDark ? '#EADDFF' : '#FFFFFF')
            : (isDark ? '#CAC4D0' : '#49454F');
          target.style.setProperty('background-color', bgColor, 'important');
          target.style.setProperty('color', textColor, 'important');
        }}
        onTouchEnd={(e) => {
          const target = e.currentTarget;
          const isDark = document.documentElement.classList.contains('dark');
          const bgColor = isActive
            ? (isDark ? '#D0BCFF' : '#6750A4')
            : (isDark ? '#2B2930' : '#E7E0EC');
          const textColor = isActive
            ? (isDark ? '#EADDFF' : '#FFFFFF')
            : (isDark ? '#CAC4D0' : '#49454F');
          requestAnimationFrame(() => {
            target.style.setProperty('background-color', bgColor, 'important');
            target.style.setProperty('color', textColor, 'important');
          });
        }}
        onTouchCancel={(e) => {
          const target = e.currentTarget;
          const isDark = document.documentElement.classList.contains('dark');
          const bgColor = isActive
            ? (isDark ? '#D0BCFF' : '#6750A4')
            : (isDark ? '#2B2930' : '#E7E0EC');
          const textColor = isActive
            ? (isDark ? '#EADDFF' : '#FFFFFF')
            : (isDark ? '#CAC4D0' : '#49454F');
          target.style.setProperty('background-color', bgColor, 'important');
          target.style.setProperty('color', textColor, 'important');
        }}
        className={`px-3 py-2 rounded-xl text-body-medium font-medium ${
          isActive ? 'bg-primary-light text-on-primary-light dark:bg-primary-dark dark:text-on-primary-dark' : 'bg-surface-variant-light text-on-surface-variant-light dark:bg-surface-variant-dark dark:text-on-surface-variant-dark'
        }`}
        style={{
          WebkitTapHighlightColor: 'transparent',
          backgroundColor: isActive
            ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
            : (document.documentElement.classList.contains('dark') ? '#2B2930' : '#E7E0EC'),
          color: isActive
            ? (document.documentElement.classList.contains('dark') ? '#EADDFF' : '#FFFFFF')
            : (document.documentElement.classList.contains('dark') ? '#CAC4D0' : '#49454F'),
          transition: 'none'
        }}
      >
        {label}
      </button>
    );
  });
  PresetButton.displayName = 'PresetButton';

  const handleUpdateSubtask = (subtaskId: string, updates: Partial<SubTask>) => {
    setSubtasks(subtasks.map(st => 
      st.id === subtaskId ? { ...st, ...updates } : st
    ));
  };

  const handleDeleteSubtask = (subtaskId: string) => {
    setSubtasks(subtasks.filter(st => st.id !== subtaskId));
  };

  const DayButton: React.FC<{ day: DayOfWeek }> = ({ day }) => {
    const isSelected = repeatConfig?.type === 'weekly' && repeatConfig.days.includes(day);
    return (
    <button
        type="button"
        data-no-bg-change
      onClick={() => toggleWeeklyDay(day)}
        onTouchStart={(e) => {
          e.preventDefault();
          const target = e.currentTarget;
          const isDark = document.documentElement.classList.contains('dark');
          const bgColor = isSelected
            ? (isDark ? '#D0BCFF' : '#6750A4')
            : (isDark ? '#2B2930' : '#E7E0EC');
          target.style.setProperty('background-color', bgColor, 'important');
        }}
        onTouchEnd={(e) => {
          const target = e.currentTarget;
          const isDark = document.documentElement.classList.contains('dark');
          const bgColor = isSelected
            ? (isDark ? '#D0BCFF' : '#6750A4')
            : (isDark ? '#2B2930' : '#E7E0EC');
          requestAnimationFrame(() => {
            target.style.setProperty('background-color', bgColor, 'important');
          });
        }}
        className={`w-10 h-10 rounded-xl font-medium flex items-center justify-center ${
          isSelected ? 'bg-primary-light text-on-primary-light dark:bg-primary-dark dark:text-on-primary-dark' : 'bg-surface-variant-light text-on-surface-variant-light dark:bg-surface-variant-dark dark:text-on-surface-variant-dark'
        }`}
        style={{
          WebkitTapHighlightColor: 'transparent',
          backgroundColor: isSelected
            ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
            : (document.documentElement.classList.contains('dark') ? '#2B2930' : '#E7E0EC'),
          transition: 'none'
        }}
      >
        {String(day).toLowerCase()}
      </button>
    );
  };
  
  const DateButton: React.FC<{ day: number }> = ({ day }) => {
    const isSelected = repeatConfig?.type === 'monthly' && repeatConfig.days.includes(day);
    return (
    <button
          type="button"
          data-no-bg-change
          data-monthly-day-button
          data-day={day}
        onClick={() => toggleMonthlyDay(day)}
          onTouchStart={(e) => {
            e.preventDefault();
            const target = e.currentTarget;
            const isDark = document.documentElement.classList.contains('dark');
            const bgColor = isSelected
              ? (isDark ? '#D0BCFF' : '#6750A4')
              : (isDark ? '#2B2930' : '#E7E0EC');
            const textColor = isSelected
              ? (isDark ? '#EADDFF' : '#FFFFFF')
              : (isDark ? '#CAC4D0' : '#49454F');
            target.style.setProperty('background-color', bgColor, 'important');
            target.style.setProperty('color', textColor, 'important');
          }}
          onTouchEnd={(e) => {
            const target = e.currentTarget;
            const isDark = document.documentElement.classList.contains('dark');
            const bgColor = isSelected
              ? (isDark ? '#D0BCFF' : '#6750A4')
              : (isDark ? '#2B2930' : '#E7E0EC');
            const textColor = isSelected
              ? (isDark ? '#EADDFF' : '#FFFFFF')
              : (isDark ? '#CAC4D0' : '#49454F');
            requestAnimationFrame(() => {
              target.style.setProperty('background-color', bgColor, 'important');
              target.style.setProperty('color', textColor, 'important');
            });
          }}
          onTouchCancel={(e) => {
            const target = e.currentTarget;
            const isDark = document.documentElement.classList.contains('dark');
            const bgColor = isSelected
              ? (isDark ? '#D0BCFF' : '#6750A4')
              : (isDark ? '#2B2930' : '#E7E0EC');
            const textColor = isSelected
              ? (isDark ? '#EADDFF' : '#FFFFFF')
              : (isDark ? '#CAC4D0' : '#49454F');
            target.style.setProperty('background-color', bgColor, 'important');
            target.style.setProperty('color', textColor, 'important');
          }}
          className={`w-10 h-10 rounded-xl font-medium flex items-center justify-center text-sm ${
              isSelected ? 'bg-primary-light text-on-primary-light dark:bg-primary-dark dark:text-on-primary-dark' : 'bg-surface-variant-light text-on-surface-variant-light dark:bg-surface-variant-dark dark:text-on-surface-variant-dark'
          }`}
          style={{
            WebkitTapHighlightColor: 'transparent',
            backgroundColor: isSelected
              ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
              : (document.documentElement.classList.contains('dark') ? '#2B2930' : '#E7E0EC'),
            color: isSelected
              ? (document.documentElement.classList.contains('dark') ? '#EADDFF' : '#FFFFFF')
              : (document.documentElement.classList.contains('dark') ? '#CAC4D0' : '#49454F'),
            transition: 'none'
          }}
      >
          {day}
      </button>
    );
  };

  const selectedListName =
    lists.find(list => list.id === listId)?.name ??
    pendingLists.find(list => list.id === listId)?.name ??
    'select a list';

  return (
    <div className="fixed inset-0 flex flex-col bg-surface-light dark:bg-surface-dark overflow-hidden">
      <header className="flex-shrink-0 flex items-center justify-between px-3 py-2 relative">
        <button onClick={handleRequestClose} className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple z-10 flex-shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12l7.5-7.5M21 12H3" />
          </svg>
        </button>

        {/* Title in header when scrolled */}
        {!isTitleVisible && title.trim() && (
          <div className="absolute left-1/2 -translate-x-1/2 text-center pointer-events-none z-0">
            <span className="text-body-medium text-on-surface-light dark:text-on-surface-dark font-medium truncate max-w-[200px] block">
              {title.trim()}
            </span>
          </div>
        )}

        <div className="relative flex items-center gap-1 z-10 flex-shrink-0" ref={menuRef}>
            {taskToEdit && canDeleteTasksForList !== false && (
                <>
                    <button
                        onClick={() => setIsMenuOpen(prev => !prev)}
                        className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple"
                        aria-label="more actions"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/>
                        </svg>
                    </button>
                    {isMenuOpen && (
                        <div className="absolute right-0 top-full mt-1 w-48 bg-surface-light dark:bg-surface-variant-dark rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-20">
                            <div className="py-1">
                            <button
                                onClick={() => {
                                setIsDeleteDialogOpen(true);
                                setIsMenuOpen(false);
                                }}
                                className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-error-light dark:text-error-dark hover:bg-error-container-light/30 dark:hover:bg-error-container-dark/30 transition-colors"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-error-light dark:text-error-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                <span>delete</span>
                            </button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
      </header>
      
      <div 
        ref={scrollContainerRef}
        className="flex-grow overflow-y-auto px-4 min-h-0"
      >
        <div className="space-y-4">
            <div className={highlightTitle ? 'field-highlight-glow rounded-lg px-2 py-1' : ''}>
            <input
            ref={titleInputRef}
            data-title-input
            type="text"
            placeholder="What needs to be done?"
            value={title}
            onChange={(e) => {
              const newValue = e.target.value;
              setTitle(newValue);
              titleRef.current = newValue;
            }}
            onMouseDown={(e) => {
              // CRITICAL: Ensure focus on mouse down (desktop)
              // This helps when screen is opened or when clicking after keyboard closes
              e.stopPropagation();
              const input = titleInputRef.current;
              if (input && document.activeElement !== input) {
                // Prevent default to avoid losing focus
                e.preventDefault();
                input.focus({ preventScroll: true });
              }
            }}
            onFocus={(e) => {
              // Ensure cursor is at the end of text when focusing
              const input = e.target as HTMLInputElement;
              if (input && input.value) {
                // Set cursor to end of text
                setTimeout(() => {
                  input.setSelectionRange(input.value.length, input.value.length);
                }, 0);
              }
            }}
            className={`w-full text-headline-small text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark focus:outline-none bg-transparent ${!title && (!taskToEdit || !taskToEdit.id) ? 'cursor-text' : ''}`}
            />
            </div>
            
            {/* Details Input */}
            <div className="flex items-center space-x-3 text-on-surface-variant-light dark:text-on-surface-variant-dark">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 -960 960 960" fill="currentColor">
                    <path d="M120-240v-80h720v80H120Zm0-200v-80h720v80H120Zm0-200v-80h720v80H120Z" />
                </svg>
                <textarea
                    ref={detailsTextareaRef}
                    placeholder="Add notes or details..."
                    value={details}
                    onChange={(e) => {
                      const newValue = e.target.value;
                      setDetails(newValue);
                      detailsRef.current = newValue;
                    }}
                    className="w-full text-body-large text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark bg-transparent focus:outline-none resize-none overflow-y-hidden"
                    rows={1}
                 ></textarea>
            </div>

            {/* List Selector */}
            <div className="flex items-center space-x-3">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 -960 960 960" fill="currentColor">
                  <path d="M280-600v-80h560v80H280Zm0 160v-80h560v80H280Zm0 160v-80h560v80H280ZM160-600q-17 0-28.5-11.5T120-640q0-17 11.5-28.5T160-680q17 0 28.5 11.5T200-640q0 17-11.5 28.5T160-600Zm0 160q-17 0-28.5-11.5T120-480q0-17 11.5-28.5T160-520q17 0 28.5 11.5T200-480q0 17-11.5 28.5T160-440Zm0 160q-17 0-28.5-11.5T120-320q0-17 11.5-28.5T160-360q17 0 28.5 11.5T200-320q0 17-11.5 28.5T160-280Z" />
                </svg>
                <div className={`relative flex-1 ${highlightList ? 'field-highlight-glow rounded-xl p-1' : ''}`} ref={listSelectorRef}>
                    <button
                        type="button"
                        data-no-bg-change
                        onClick={(e) => {
                            setIsListSelectorOpen(prev => !prev);
                            const _target = e.currentTarget;
                            const isDark = document.documentElement.classList.contains('dark');
                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                            requestAnimationFrame(() => {
                                _target.style.setProperty('background-color', bgColor, 'important');
                            });
                        }}
                        onTouchStart={(e) => {
                            e.preventDefault();
                            const _target = e.currentTarget;
                            const isDark = document.documentElement.classList.contains('dark');
                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                            _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        onTouchEnd={(e) => {
                            const _target = e.currentTarget;
                            const isDark = document.documentElement.classList.contains('dark');
                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                            requestAnimationFrame(() => {
                                _target.style.setProperty('background-color', bgColor, 'important');
                            });
                        }}
                        onTouchCancel={(e) => {
                            const _target = e.currentTarget;
                            const isDark = document.documentElement.classList.contains('dark');
                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                            _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        className="w-full flex items-center justify-between pl-4 pr-5 py-3 rounded-xl hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark active:bg-surface-container-high-light dark:active:bg-surface-container-high-dark"
                        style={{
                            WebkitTapHighlightColor: 'transparent',
                            outline: 'none',
                            backgroundColor: document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7',
                            transition: 'none'
                        }}
                    >
                        <span
                          className={`text-body-large font-medium text-on-surface-light dark:text-on-surface-dark ${listId ? 'user-text' : ''}`}
                        >
                          {selectedListName}
                        </span>
                        <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform duration-200 ${isListSelectorOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                        </svg>
                    </button>
                {isListSelectorOpen && (
                        <div className="absolute top-full left-0 right-0 mt-1 bg-surface-light dark:bg-surface-dark rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-50 max-h-[500px] overflow-y-auto">
                        <div className="p-2 space-y-1">
                        {lists.map(list => {
                            const migratedColors = migrateOldColorFormat(list.color, list.textColor);
                            return (
                            <button
                                key={list.id}
                                    type="button"
                                    onClick={(e) => { 
                                        e.stopPropagation(); 
                                        setListId(list.id); 
                                        setIsListSelectorOpen(false); 
                                    }}
                                    className={`w-full text-left px-4 py-3 rounded-xl text-body-large ${migratedColors.textColor} ${migratedColors.color} hover:opacity-90 transition-opacity`}
                                    style={{
                                        WebkitTapHighlightColor: 'transparent'
                                    }}
                            >
                                <span className="user-text">{list.name}</span>
                            </button>
                            );
                        })}
                        {pendingLists.length > 0 && pendingLists.map(pending => {
                            // For pending lists, use a default color if not available
                            const pendingListFromStore = lists.find(l => l.id === pending.id);
                            const color = pendingListFromStore ? pendingListFromStore.color : 'bg-primary-container-light dark:bg-primary-container-dark';
                            const textColor = pendingListFromStore ? pendingListFromStore.textColor : 'text-on-primary-container-light dark:text-white';
                            const migratedColors = migrateOldColorFormat(color, textColor);
                            return (
                            <button
                                key={pending.id}
                                    type="button"
                                    onClick={(e) => { 
                                        e.stopPropagation(); 
                                        setListId(pending.id); 
                                        setIsListSelectorOpen(false); 
                                    }}
                                    className={`w-full text-left px-4 py-3 rounded-xl text-body-large ${migratedColors.textColor} ${migratedColors.color} hover:opacity-90 transition-opacity`}
                                    style={{
                                        WebkitTapHighlightColor: 'transparent'
                                    }}
                            >
                                <span className="user-text">{pending.name}</span>
                            </button>
                            );
                        })}
                            <div className="pt-2 border-t border-outline-light/20 dark:border-outline-dark/20">
                        {showNewListInput ? (
                            <div className="flex items-center space-x-2 p-2" onClick={e => e.stopPropagation()}>
                                <input
                                    ref={newListInputRef}
                                    type="text"
                                    value={newListName}
                                    onChange={(e) => setNewListName(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleCreateNewList();
                                        } else if (e.key === 'Escape') {
                                            e.preventDefault();
                                            setShowNewListInput(false);
                                            setNewListName('');
                                        }
                                    }}
                                    placeholder="List name"
                                    className="flex-grow bg-transparent focus:outline-none text-on-surface-light dark:text-on-surface-dark"
                                />
                                <button onClick={(e) => { e.stopPropagation(); handleCreateNewList(); }} className="text-primary-light dark:text-primary-dark">Add</button>
                            </div>
                        ) : (
                            <button
                                        type="button"
                                        data-no-bg-change
                                        onClick={(e) => { 
                                            e.stopPropagation(); 
                                            setShowNewListInput(true); 
                                        }}
                                        onTouchStart={(e) => {
                                            e.preventDefault();
                                            const _target = e.currentTarget;
                                            const isDark = document.documentElement.classList.contains('dark');
                                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                            _target.style.setProperty('background-color', bgColor, 'important');
                                        }}
                                        onTouchEnd={(e) => {
                                            const _target = e.currentTarget;
                                            const isDark = document.documentElement.classList.contains('dark');
                                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                            requestAnimationFrame(() => {
                                                _target.style.setProperty('background-color', bgColor, 'important');
                                            });
                                        }}
                                        className="w-full flex items-center space-x-3 text-left px-4 py-3 rounded-xl text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark"
                                        style={{
                                            WebkitTapHighlightColor: 'transparent',
                                            backgroundColor: document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7',
                                            transition: 'none'
                                        }}
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
                                <span>new list</span>
                            </button>
                        )}
                            </div>
                        </div>
                    </div>
                )}
                </div>
            </div>

            {/* Task completion (only for shared lists) */}
            {(() => {
              const selectedList = listId && !listId.startsWith('temp-') ? lists.find((l: List) => l.id === listId) : null;
              const isSharedList = !!selectedList?.isShared;
              if (!isSharedList) return null;
              return (
                <div className="space-y-2">
                  <div className="text-title-small font-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                    task completion
                  </div>
                  <div className="flex rounded-xl border border-outline-light dark:border-outline-dark overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTaskCompletionMode('any')}
                      className={`flex-1 px-3 py-2.5 text-body-medium transition-colors ${taskCompletionMode === 'any' ? 'bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark' : 'bg-surface-container-low-light dark:bg-surface-container-low-dark text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}
                    >
                      one person
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskCompletionMode('all')}
                      className={`flex-1 px-3 py-2.5 text-body-medium transition-colors ${taskCompletionMode === 'all' ? 'bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark' : 'bg-surface-container-low-light dark:bg-surface-container-low-dark text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}
                    >
                      all participants
                    </button>
                  </div>
                  <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                    {taskCompletionMode === 'any' ? 'task is done when anyone checks it. others can tap to mark for themselves.' : 'task is done only when every participant has checked it.'}
                  </p>
                </div>
              );
            })()}

            {/* Date Picker */}
            <div className="flex items-center space-x-3" ref={datePickerRef}>
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 -960 960 960" fill="currentColor">
                  <path d="M200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-80h80v80h320v-80h80v80h40q33 0 56.5 23.5T800-720v560q0 33-23.5 56.5T720-80H200Zm0-80h520v-400H200v400Zm0-480v-80h520v80H200Zm280 240q-17 0-28.5-11.5T440-440q0-17 11.5-28.5T480-480q17 0 28.5 11.5T520-440q0 17-11.5 28.5T480-400Zm-160 0q-17 0-28.5-11.5T280-440q0-17 11.5-28.5T320-480q17 0 28.5 11.5T360-440q0 17-11.5 28.5T320-400Zm320 0q-17 0-28.5-11.5T600-440q0-17 11.5-28.5T640-480q17 0 28.5 11.5T680-440q0 17-11.5 28.5T640-400ZM480-240q-17 0-28.5-11.5T440-280q0-17 11.5-28.5T480-320q17 0 28.5 11.5T520-280q0 17-11.5 28.5T480-240Zm-160 0q-17 0-28.5-11.5T280-280q0-17 11.5-28.5T320-320q17 0 28.5 11.5T360-280q0 17-11.5 28.5T320-240Zm320 0q-17 0-28.5-11.5T600-280q0-17 11.5-28.5T640-320q17 0 28.5 11.5T680-280q0 17-11.5 28.5T640-240Z" />
                </svg>
                <div className="relative flex-1">
                    <button
                        type="button"
                        data-no-bg-change
                        onClick={() => {
                            setIsDatePickerOpen(!isDatePickerOpen);
                            if (!isDatePickerOpen) {
                                setShowDateCalendar(false);
                            }
                        }}
                        onTouchStart={(e) => {
                            // Don't use preventDefault in passive listeners - use onMouseDown for desktop
                            const _target = e.currentTarget;
                            const isDark = document.documentElement.classList.contains('dark');
                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                            _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        onTouchEnd={(e) => {
                            const _target = e.currentTarget;
                            const isDark = document.documentElement.classList.contains('dark');
                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                            requestAnimationFrame(() => {
                                _target.style.setProperty('background-color', bgColor, 'important');
                            });
                        }}
                        onTouchCancel={(e) => {
                            const _target = e.currentTarget;
                            const isDark = document.documentElement.classList.contains('dark');
                            const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                            _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        className="w-full flex items-center justify-between pl-4 pr-5 py-3 rounded-xl hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark active:bg-surface-container-high-light dark:active:bg-surface-container-high-dark"
                        style={{
                            WebkitTapHighlightColor: 'transparent',
                            outline: 'none',
                            backgroundColor: document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7',
                            transition: 'none'
                        }}
                    >
                            <span className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">
                            {getDateDisplayText()}
                </span>
                        <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform duration-200 ${isDatePickerOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                        </svg>
                    </button>
                    {isDatePickerOpen && (
                        <div className="absolute top-full left-0 right-0 mt-2 bg-surface-light dark:bg-surface-dark rounded-2xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-20 p-4 space-y-3 animate-scale-in">
                            {!showDateCalendar ? (
                                <>
                                    {/* Quick date options */}
                                    <div className="grid grid-cols-1 gap-2">
                        <button
                            type="button"
                                            onClick={() => handleTodayClick()}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${
                                                activeDateButton === 'Today'
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                            }`}
                    >
                        today
                    </button>
                    <button
                                            type="button"
                                            onClick={() => handleTomorrowClick()}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${
                                                activeDateButton === 'Tomorrow'
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                            }`}
                    >
                        tomorrow
                    </button>
                    <button
                                            type="button"
                                            onClick={() => handleOtherClick()}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${
                                                activeDateButton === 'Other'
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                                            }`}
                                        >
                                            other
                    </button>
                </div>
                                </>
                            ) : (
                                <Calendar 
                                    selectedDate={dueDate} 
                                    onDateChange={(date) => {
                                        handleDateSelect(date);
                                        setShowDateCalendar(false);
                                        setIsDatePickerOpen(false);
                                    }}
                                    embedded={true}
                                />
                            )}
                    </div>
                )}
                </div>
            </div>


            <div className={`flex items-center justify-between ${isRepeatEveryday() ? 'opacity-60' : ''}`}>
                <div className="flex flex-col space-y-1">
                    <div className="flex items-center space-x-3">
                        <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 flex-shrink-0 ${isRepeatEveryday() ? 'text-on-surface-variant-light/60 dark:text-on-surface-variant-dark/60' : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'}`} viewBox="0 -960 960 960" fill="currentColor">
                          <path d="M240-400h80q0-59 43-99.5T466-540q36 0 67 16.5t51 43.5h-64v80h200v-200h-80v62q-32-38-76.5-60T466-620q-95 0-160.5 64T240-400ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
                        </svg>
                        <span
                            ref={carryForwardTooltipRef}
                            onClick={(e) => {
                                e.stopPropagation();
                                setTooltipOpen(prev => ({ ...prev, carryForward: !prev.carryForward }));
                            }}
                            className={`text-body-large cursor-pointer hover:opacity-70 transition-opacity ${isRepeatEveryday() ? 'text-on-surface-light/60 dark:text-on-surface-dark/60' : 'text-on-surface-light dark:text-on-surface-dark'}`}
                            style={{ WebkitTapHighlightColor: 'transparent' }}
                        >
                            Carry forward if incomplete
                        </span>
                    </div>
                    {isRepeatEveryday() && (
                        <span className="text-body-small text-on-surface-variant-light/70 dark:text-on-surface-variant-dark/70 ml-8">
                            Not available for daily repeating tasks
                        </span>
                    )}
                </div>
                <button
                    ref={carryOverToggleRef}
                    type="button"
                    data-no-bg-change
                    disabled={isRepeatEveryday()}
                    onClick={() => {
                      if (!isRepeatEveryday()) {
                        setCarryOverEnabled(prev => !prev);
                      }
                    }}
                    onTouchStart={(e) => {
                      if (isRepeatEveryday()) {
                        e.preventDefault();
                        return;
                      }
                      e.preventDefault();
                      const _target = e.currentTarget;
                      const isDark = document.documentElement.classList.contains('dark');
                      const bgColor = carryOverEnabled 
                        ? (isDark ? '#D0BCFF' : '#6750A4')
                        : (isDark ? '#49454F' : '#E7E0EC');
                      _target.style.setProperty('background-color', bgColor, 'important');
                    }}
                    onTouchEnd={(e) => {
                      if (isRepeatEveryday()) {
                        e.preventDefault();
                        return;
                      }
                      // State will update after onClick, useEffect will sync
                    }}
                    onTouchCancel={(e) => {
                      if (isRepeatEveryday()) {
                        e.preventDefault();
                        return;
                      }
                      const _target = e.currentTarget;
                      const isDark = document.documentElement.classList.contains('dark');
                      const bgColor = carryOverEnabled 
                        ? (isDark ? '#D0BCFF' : '#6750A4')
                        : (isDark ? '#49454F' : '#E7E0EC');
                      _target.style.setProperty('background-color', bgColor, 'important');
                    }}
                    style={{
                      WebkitTapHighlightColor: 'transparent',
                      backgroundColor: carryOverEnabled 
                        ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
                        : (document.documentElement.classList.contains('dark') ? '#49454F' : '#E7E0EC'),
                      transition: 'none',
                      cursor: isRepeatEveryday() ? 'not-allowed' : 'pointer',
                      opacity: isRepeatEveryday() ? 0.5 : 1
                    }}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full ${carryOverEnabled ? '' : ''} ${isRepeatEveryday() ? 'cursor-not-allowed' : ''}`}
                    role="switch"
                    aria-checked={carryOverEnabled}
                    aria-disabled={isRepeatEveryday()}
                >
                    <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ${carryOverEnabled ? 'translate-x-5' : 'translate-x-1'}`}
                    />
                    </button>
            </div>
            <Tooltip
                isOpen={tooltipOpen.carryForward}
                onClose={() => setTooltipOpen(prev => ({ ...prev, carryForward: false }))}
                text="Automatically move incomplete tasks to the next day. Not available for tasks that repeat every day."
                buttonRef={carryForwardTooltipRef}
            />

            {/* Reminder Setting */}
            <div className="space-y-3" ref={reminderSectionRef}>
                <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 -960 960 960" fill="currentColor">
                          <path d="M480-80q-75 0-140.5-28.5t-114-77q-48.5-48.5-77-114T120-440q0-75 28.5-140.5t77-114q48.5-48.5 114-77T480-800q75 0 140.5 28.5t114 77q48.5 48.5 77 114T840-440q0 75-28.5 140.5t-77 114q-48.5 48.5-114 77T480-80Zm0-360Zm112 168 56-56-128-128v-184h-80v216l152 152ZM212-866l56 56-56 58-56-58 56-56Zm536 0 56 56-56 58-56-56 56-58ZM480-160q117 0 198.5-81.5T760-440q0-117-81.5-198.5T480-720q-117 0-198.5 81.5T200-440q0 117 81.5 198.5T480-160Z"/>
                        </svg>
                        <span
                            ref={reminderTooltipRef}
                            onClick={(e) => {
                                e.stopPropagation();
                                setTooltipOpen(prev => ({ ...prev, reminder: !prev.reminder }));
                            }}
                            className="text-body-large text-on-surface-light dark:text-on-surface-dark cursor-pointer hover:opacity-70 transition-opacity"
                            style={{ WebkitTapHighlightColor: 'transparent' }}
                        >
                            Reminder
                        </span>
                    </div>
                    <button
                        ref={reminderToggleRef}
                        type="button"
                        data-no-bg-change
                        onClick={async () => {
                            const newEnabled = !reminderEnabled;
                            setReminderEnabled(newEnabled);
                            if (newEnabled) {
                                // Request notification permission when enabling reminder
                                if ('Notification' in window && Notification.permission === 'default') {
                                    const permission = await Notification.requestPermission();
                                    if (permission !== 'granted') {
                                        setReminderEnabled(false);
                                        alert('Notification permission is required for reminders. Please enable it in your browser settings.');
                                        return;
                                    }
                                } else if ('Notification' in window && Notification.permission === 'denied') {
                                    setReminderEnabled(false);
                                    alert('Notification permission is denied. Please enable it in your browser settings.');
                                    return;
                                }
                            }
                        }}
                        onTouchStart={(e) => {
                          e.preventDefault();
                          const _target = e.currentTarget;
                          const isDark = document.documentElement.classList.contains('dark');
                          const bgColor = reminderEnabled 
                            ? (isDark ? '#D0BCFF' : '#6750A4')
                            : (isDark ? '#49454F' : '#E7E0EC');
                          _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        onTouchEnd={() => {
                          // State will update after onClick, useEffect will sync
                        }}
                        onTouchCancel={(e) => {
                          const _target = e.currentTarget;
                          const isDark = document.documentElement.classList.contains('dark');
                          const bgColor = reminderEnabled 
                            ? (isDark ? '#D0BCFF' : '#6750A4')
                            : (isDark ? '#49454F' : '#E7E0EC');
                          _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        style={{
                          WebkitTapHighlightColor: 'transparent',
                          backgroundColor: reminderEnabled 
                            ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
                            : (document.documentElement.classList.contains('dark') ? '#49454F' : '#E7E0EC'),
                          transition: 'none'
                        }}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full ${reminderEnabled ? '' : ''}`}
                        role="switch"
                        aria-checked={reminderEnabled}
                    >
                        <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ${reminderEnabled ? 'translate-x-5' : 'translate-x-1'}`}
                        />
                    </button>
                </div>
                <Tooltip
                    isOpen={tooltipOpen.reminder}
                    onClose={() => setTooltipOpen(prev => ({ ...prev, reminder: false }))}
                    text="Get a notification at the specified time to remind you about this task. The reminder will only appear if the task is not completed by that time."
                    buttonRef={reminderTooltipRef}
                />
                {reminderEnabled && (
                    <div className="relative ml-8" ref={reminderTimePickerRef}>
                        <button
                            type="button"
                            data-no-bg-change
                            onClick={() => setIsReminderTimePickerOpen(!isReminderTimePickerOpen)}
                            onTouchStart={(e) => {
                                e.preventDefault();
                                const _target = e.currentTarget;
                                const isDark = document.documentElement.classList.contains('dark');
                                const bgColor = isDark ? '#2B2930' : '#F3EDF7'; // surface-container
                                _target.style.setProperty('background-color', bgColor, 'important');
                            }}
                            onTouchEnd={(e) => {
                                const _target = e.currentTarget;
                                const isDark = document.documentElement.classList.contains('dark');
                                const bgColor = isDark ? '#2B2930' : '#F3EDF7'; // surface-container
                                requestAnimationFrame(() => {
                                    _target.style.setProperty('background-color', bgColor, 'important');
                                });
                            }}
                            onTouchCancel={(e) => {
                                const _target = e.currentTarget;
                                const isDark = document.documentElement.classList.contains('dark');
                                const bgColor = isDark ? '#2B2930' : '#F3EDF7'; // surface-container
                                _target.style.setProperty('background-color', bgColor, 'important');
                            }}
                            style={{
                                WebkitTapHighlightColor: 'transparent',
                                backgroundColor: document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7',
                                transition: 'none'
                            }}
                            className="w-full flex items-center justify-between pl-4 pr-5 py-3 rounded-xl hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark active:bg-surface-container-high-light dark:active:bg-surface-container-high-dark"
                        >
                        <div className="flex items-center space-x-3">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-primary-light dark:text-primary-dark" viewBox="0 -960 960 960" fill="currentColor">
                                    <path d="M480-120q-75 0-140.5-28.5t-114-77q-48.5-48.5-77-114T120-480q0-75 28.5-140.5t77-114q48.5-48.5 114-77T480-840q75 0 140.5 28.5t114 77q48.5 48.5 77 114T840-480q0 75-28.5 140.5t-77 114q-48.5 48.5-114 77T480-120Zm0-320Zm0 260q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320v160l120 72-20 32-140-84V-340h40Z" />
                                </svg>
                                <span className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">
                                    {reminderTime}
                                </span>
                        </div>
                            <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform duration-200 ${isReminderTimePickerOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                            </svg>
                        </button>
                        {isReminderTimePickerOpen && (
                                <div className="absolute top-full left-0 right-0 mt-2 bg-surface-light dark:bg-surface-dark rounded-2xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-20 p-4 space-y-3 animate-scale-in">
                                    {/* Quick time options */}
                                    <div className="grid grid-cols-3 gap-2">
                                        {['09:00', '12:00', '15:00', '18:00', '21:00'].map((time) => {
                                            const isSelected = reminderTime === time;
                                            return (
                                                <button
                                                    key={time}
                                                    type="button"
                                                    onClick={() => {
                                                        setReminderTime(time);
                                                        setIsReminderTimePickerOpen(false);
                                                    }}
                                                    className={`px-3 py-2 rounded-xl text-body-medium font-medium transition-colors ${
                                                        isSelected
                                                            ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                            : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                                                    }`}
                                                >
                                                    {time}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {/* Custom time input */}
                                    <div className="pt-2 border-t border-outline-light/20 dark:border-outline-dark/20">
                                        <label className="block text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mb-2">
                                            Custom time
                                        </label>
                                        <div className="flex items-center gap-2">
                                            {/* Hours dropdown */}
                                            <div className="relative flex-1">
                                                <button
                                                    type="button"
                                                    data-no-bg-change
                                                    onClick={(e) => {
                                                        setIsHoursDropdownOpen(!isHoursDropdownOpen);
                                                        setIsMinutesDropdownOpen(false);
                                                        const _target = e.currentTarget;
                                                        const isDark = document.documentElement.classList.contains('dark');
                                                        const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                                        requestAnimationFrame(() => {
                                                            _target.style.setProperty('background-color', bgColor, 'important');
                                                        });
                                                    }}
                                                    onTouchStart={(e) => {
                                                        e.preventDefault();
                                                        const _target = e.currentTarget;
                                                        const isDark = document.documentElement.classList.contains('dark');
                                                        const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                                        _target.style.setProperty('background-color', bgColor, 'important');
                                                    }}
                                                    onTouchEnd={(e) => {
                                                        const _target = e.currentTarget;
                                                        const isDark = document.documentElement.classList.contains('dark');
                                                        const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                                        requestAnimationFrame(() => {
                                                            _target.style.setProperty('background-color', bgColor, 'important');
                                                        });
                                                    }}
                                                    onTouchCancel={(e) => {
                                                        const _target = e.currentTarget;
                                                        const isDark = document.documentElement.classList.contains('dark');
                                                        const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                                        _target.style.setProperty('background-color', bgColor, 'important');
                                                    }}
                                                    className="w-full px-4 py-3 rounded-xl text-body-large font-medium text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark active:bg-surface-container-high-light dark:active:bg-surface-container-high-dark flex items-center justify-between"
                                                    style={{
                                                        WebkitTapHighlightColor: 'transparent',
                                                        outline: 'none',
                                                        backgroundColor: document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7',
                                                        transition: 'none'
                                                    }}
                                                >
                                                    <span>{parseInt(reminderTime.split(':')[0], 10).toString().padStart(2, '0')}</span>
                                                    <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform duration-200 ${isHoursDropdownOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                                                        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                                                    </svg>
                                                </button>
                                                {isHoursDropdownOpen && (
                                                    <div className="absolute bottom-full left-0 right-0 mb-1 bg-surface-light dark:bg-surface-dark rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-50 max-h-60 overflow-y-auto" style={{ maxHeight: '15rem' }}>
                                                        {Array.from({ length: 24 }, (_, i) => {
                                                            const hour = i.toString().padStart(2, '0');
                                                            const isSelected = reminderTime.split(':')[0] === hour;
                                                            return (
                                                                <button
                                                                    key={hour}
                                                                    type="button"
                                                                    data-hour={hour}
                                                                    ref={isSelected ? (el) => {
                                                                        if (el && isHoursDropdownOpen) {
                                                                            setTimeout(() => {
                                                                                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                                            }, 50);
                                                                        }
                                                                    } : undefined}
                                                                    data-no-bg-change
                                                                    onClick={() => {
                                                                        setReminderTime(`${hour}:${reminderTime.split(':')[1]}`);
                                                                        setIsHoursDropdownOpen(false);
                                                                    }}
                                                                    onTouchStart={(e) => {
                                                                        e.preventDefault();
                                                                        const _target = e.currentTarget;
                                                                        const isDark = document.documentElement.classList.contains('dark');
                                                                        const bgColor = isSelected
                                                                            ? (isDark ? '#4F378B' : '#EADDFF')
                                                                            : (isDark ? '#2B2930' : '#F3EDF7');
                                                                        _target.style.setProperty('background-color', bgColor, 'important');
                                                                    }}
                                                                    onTouchEnd={(e) => {
                                                                        const _target = e.currentTarget;
                                                                        const isDark = document.documentElement.classList.contains('dark');
                                                                        const bgColor = isSelected
                                                                            ? (isDark ? '#4F378B' : '#EADDFF')
                                                                            : (isDark ? '#2B2930' : '#F3EDF7');
                                                                        requestAnimationFrame(() => {
                                                                            _target.style.setProperty('background-color', bgColor, 'important');
                                                                        });
                                                                    }}
                                                                    onTouchCancel={(e) => {
                                                                        const _target = e.currentTarget;
                                                                        const isDark = document.documentElement.classList.contains('dark');
                                                                        const bgColor = isSelected
                                                                            ? (isDark ? '#4F378B' : '#EADDFF')
                                                                            : (isDark ? '#2B2930' : '#F3EDF7');
                                                                        _target.style.setProperty('background-color', bgColor, 'important');
                                                                    }}
                                                                    className={`w-full px-4 py-3 text-body-large text-center ${
                                                                        isSelected
                                                                            ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                                            : 'text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                                                                    }`}
                                                                    style={{
                                                                        WebkitTapHighlightColor: 'transparent',
                                                                        backgroundColor: isSelected
                                                                            ? (document.documentElement.classList.contains('dark') ? '#4F378B' : '#EADDFF')
                                                                            : (document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7'),
                                                                        transition: 'none'
                                                                    }}
                                                                >
                                                                    {hour}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                            <span className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">:</span>
                                            {/* Minutes dropdown */}
                                            <div className="relative flex-1" ref={minutesDropdownRef}>
                                                <button
                                                    type="button"
                                                    data-no-bg-change
                                                    onClick={(e) => {
                                                        setIsMinutesDropdownOpen(!isMinutesDropdownOpen);
                                                        setIsHoursDropdownOpen(false);
                                                        const _target = e.currentTarget;
                                                        const isDark = document.documentElement.classList.contains('dark');
                                                        const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                                        requestAnimationFrame(() => {
                                                            _target.style.setProperty('background-color', bgColor, 'important');
                                                        });
                                                    }}
                                                    onTouchStart={(e) => {
                                                        e.preventDefault();
                                                        const _target = e.currentTarget;
                                                        const isDark = document.documentElement.classList.contains('dark');
                                                        const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                                        _target.style.setProperty('background-color', bgColor, 'important');
                                                    }}
                                                    onTouchEnd={(e) => {
                                                        const _target = e.currentTarget;
                                                        const isDark = document.documentElement.classList.contains('dark');
                                                        const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                                        requestAnimationFrame(() => {
                                                            _target.style.setProperty('background-color', bgColor, 'important');
                                                        });
                                                    }}
                                                    onTouchCancel={(e) => {
                                                        const _target = e.currentTarget;
                                                        const isDark = document.documentElement.classList.contains('dark');
                                                        const bgColor = isDark ? '#2B2930' : '#F3EDF7';
                                                        _target.style.setProperty('background-color', bgColor, 'important');
                                                    }}
                                                    className="w-full px-4 py-3 rounded-xl text-body-large font-medium text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark active:bg-surface-container-high-light dark:active:bg-surface-container-high-dark flex items-center justify-between"
                                                    style={{
                                                        WebkitTapHighlightColor: 'transparent',
                                                        outline: 'none',
                                                        backgroundColor: document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7',
                                                        transition: 'none'
                                                    }}
                                                >
                                                    <span>{parseInt(reminderTime.split(':')[1], 10).toString().padStart(2, '0')}</span>
                                                    <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform duration-200 ${isMinutesDropdownOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                                                        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                                                    </svg>
                                                </button>
                                                {isMinutesDropdownOpen && (
                                                    <div className="absolute bottom-full left-0 right-0 mb-1 bg-surface-light dark:bg-surface-dark rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-50 max-h-60 overflow-y-auto" style={{ maxHeight: '15rem' }}>
                                                        {Array.from({ length: 60 }, (_, i) => {
                                                            const minute = i.toString().padStart(2, '0');
                                                            const isSelected = reminderTime.split(':')[1] === minute;
                                                            return (
                                                                <button
                                                                    key={minute}
                                                                    type="button"
                                                                    data-minute={minute}
                                                                    data-no-bg-change
                                                                    ref={isSelected ? (el) => {
                                                                        if (el && isMinutesDropdownOpen) {
                                                                            setTimeout(() => {
                                                                                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                                            }, 50);
                                                                        }
                                                                    } : undefined}
                                                                    onClick={() => {
                                                                        setReminderTime(`${reminderTime.split(':')[0]}:${minute}`);
                                                                        setIsMinutesDropdownOpen(false);
                                                                    }}
                                                                    onTouchStart={(e) => {
                                                                        e.preventDefault();
                                                                        const _target = e.currentTarget;
                                                                        const isDark = document.documentElement.classList.contains('dark');
                                                                        const bgColor = isSelected
                                                                            ? (isDark ? '#4F378B' : '#EADDFF')
                                                                            : (isDark ? '#2B2930' : '#F3EDF7');
                                                                        _target.style.setProperty('background-color', bgColor, 'important');
                                                                    }}
                                                                    onTouchEnd={(e) => {
                                                                        const _target = e.currentTarget;
                                                                        const isDark = document.documentElement.classList.contains('dark');
                                                                        const bgColor = isSelected
                                                                            ? (isDark ? '#4F378B' : '#EADDFF')
                                                                            : (isDark ? '#2B2930' : '#F3EDF7');
                                                                        requestAnimationFrame(() => {
                                                                            _target.style.setProperty('background-color', bgColor, 'important');
                                                                        });
                                                                    }}
                                                                    onTouchCancel={(e) => {
                                                                        const _target = e.currentTarget;
                                                                        const isDark = document.documentElement.classList.contains('dark');
                                                                        const bgColor = isSelected
                                                                            ? (isDark ? '#4F378B' : '#EADDFF')
                                                                            : (isDark ? '#2B2930' : '#F3EDF7');
                                                                        _target.style.setProperty('background-color', bgColor, 'important');
                                                                    }}
                                                                    className={`w-full px-4 py-3 text-body-large text-center ${
                                                                        isSelected
                                                                            ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                                            : 'text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                                                                    }`}
                                                                    style={{
                                                                        WebkitTapHighlightColor: 'transparent',
                                                                        backgroundColor: isSelected
                                                                            ? (document.documentElement.classList.contains('dark') ? '#4F378B' : '#EADDFF')
                                                                            : (document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7'),
                                                                        transition: 'none'
                                                                    }}
                                                                >
                                                                    {minute}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                    </div>
                )}
            </div>

            {/* Repeat Config */}
            <div className="space-y-3" ref={repeatSectionRef}>
                <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 -960 960 960" fill="currentColor">
                          <path d="M204-318q-22-38-33-78t-11-82q0-134 93-228t227-94h7l-64-64 56-56 160 160-160 160-56-56 64-64h-7q-100 0-170 70.5T240-478q0 26 6 51t18 49l-60 60ZM481-40 321-200l160-160 56 56-64 64h7q100 0 170-70.5T720-482q0-26-6-51t-18-49l60-60q22 38 33 78t11 82q0 134-93 228t-227 94h-7l64 64-56 56Z" />
                        </svg>
                        <span
                            ref={repeatTooltipRef}
                            onClick={(e) => {
                                e.stopPropagation();
                                setTooltipOpen(prev => ({ ...prev, repeat: !prev.repeat }));
                            }}
                            className="text-body-large text-on-surface-light dark:text-on-surface-dark cursor-pointer hover:opacity-70 transition-opacity"
                            style={{ WebkitTapHighlightColor: 'transparent' }}
                        >
                            repeat
                        </span>
                    </div>
                    <button
                        ref={repeatToggleRef}
                        type="button"
                        data-no-bg-change
                        onClick={handleToggleRepeatEnabled}
                        onTouchStart={(e) => {
                          e.preventDefault();
                          const _target = e.currentTarget;
                          const isDark = document.documentElement.classList.contains('dark');
                          const bgColor = isRepeatEnabled 
                            ? (isDark ? '#D0BCFF' : '#6750A4')
                            : (isDark ? '#49454F' : '#E7E0EC');
                          _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        onTouchEnd={() => {
                          // State will update after onClick, useEffect will sync

                        }}
                        onTouchCancel={(e) => {
                          const _target = e.currentTarget;
                          const isDark = document.documentElement.classList.contains('dark');
                          const bgColor = isRepeatEnabled 
                            ? (isDark ? '#D0BCFF' : '#6750A4')
                            : (isDark ? '#49454F' : '#E7E0EC');
                          _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        style={{
                          WebkitTapHighlightColor: 'transparent',
                          backgroundColor: isRepeatEnabled 
                            ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
                            : (document.documentElement.classList.contains('dark') ? '#49454F' : '#E7E0EC'),
                          transition: 'none'
                        }}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full ${isRepeatEnabled ? '' : ''}`}
                        role="switch"
                        aria-checked={isRepeatEnabled}
                    >
                        <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ${isRepeatEnabled ? 'translate-x-5' : 'translate-x-1'}`}
                        />
                    </button>
                </div>
                <Tooltip
                    isOpen={tooltipOpen.repeat}
                    onClose={() => setTooltipOpen(prev => ({ ...prev, repeat: false }))}
                    text="Make this task repeat automatically. Choose weekly (specific days) or monthly (specific dates)."
                    buttonRef={repeatTooltipRef}
                />
                {isRepeatEnabled && (
                    <div className="ml-8 bg-surface-container-light dark:bg-surface-container-dark rounded-xl overflow-hidden" ref={repeatConfigRef}>
                        {/* Type selector as header - Segmented Control */}
                        <div className="p-4 pb-0">
                            <div className="relative bg-surface-variant-light dark:bg-surface-variant-dark rounded-xl p-1 flex">
                                {/* Animated indicator */}
                                <div 
                                    className="absolute top-1 bottom-1 rounded-lg bg-primary-light dark:bg-primary-dark transition-all duration-300 ease-in-out z-0"
                                    style={{
                                        left: activeRepeatView === 'weekly' ? '0.25rem' : '50%',
                                        width: 'calc(50% - 0.25rem)',
                                        transform: activeRepeatView === 'weekly' ? 'translateX(0)' : 'translateX(0.25rem)'
                                    }}
                                />
                                <button 
                                    ref={weeklyButtonRef}
                                    type="button"
                                    data-no-bg-change
                                    onClick={() => handleRepeatTypeChange('weekly')}
                                    onTouchStart={(e) => {
                                        e.preventDefault();
                                        const _target = e.currentTarget;
                                        // Keep transparent background on touch
                                        _target.style.setProperty('background-color', 'transparent', 'important');
                                    }}
                                    onTouchEnd={(e) => {
                                        const _target = e.currentTarget;
                                        // Restore transparent background
                                        requestAnimationFrame(() => {
                                            _target.style.setProperty('background-color', 'transparent', 'important');
                                        });
                                    }}
                                    onTouchCancel={(e) => {
                                        const _target = e.currentTarget;
                                        _target.style.setProperty('background-color', 'transparent', 'important');
                                    }}
                                    className="relative z-10 flex-1 text-center py-2 font-semibold text-sm rounded-lg"
                                    style={{
                                        WebkitTapHighlightColor: 'transparent',
                                        backgroundColor: 'transparent',
                                        color: activeRepeatView === 'weekly' 
                                            ? (document.documentElement.classList.contains('dark') ? '#EADDFF' : '#FFFFFF')
                                            : (document.documentElement.classList.contains('dark') ? '#CAC4D0' : '#49454F'),
                                        transition: 'none'
                                    }}
                                >
                                    weekly
                                </button>
                                <button 
                                    ref={monthlyButtonRef}
                                    type="button"
                                    data-no-bg-change
                                    onClick={() => handleRepeatTypeChange('monthly')}
                                    onTouchStart={(e) => {
                                        e.preventDefault();
                                        const _target = e.currentTarget;
                                        // Keep transparent background on touch
                                        _target.style.setProperty('background-color', 'transparent', 'important');
                                    }}
                                    onTouchEnd={(e) => {
                                        const _target = e.currentTarget;
                                        // Restore transparent background
                                        requestAnimationFrame(() => {
                                            _target.style.setProperty('background-color', 'transparent', 'important');
                                        });
                                    }}
                                    onTouchCancel={(e) => {
                                        const _target = e.currentTarget;
                                        _target.style.setProperty('background-color', 'transparent', 'important');
                                    }}
                                    className="relative z-10 flex-1 text-center py-2 font-semibold text-sm rounded-lg"
                                    style={{
                                        WebkitTapHighlightColor: 'transparent',
                                        backgroundColor: 'transparent',
                                        color: activeRepeatView === 'monthly' 
                                            ? (document.documentElement.classList.contains('dark') ? '#EADDFF' : '#FFFFFF')
                                            : (document.documentElement.classList.contains('dark') ? '#CAC4D0' : '#49454F'),
                                        transition: 'none'
                                    }}
                                >
                                    monthly
                                </button>
                            </div>
                        </div>
                        <div className="px-4 pb-4 pt-4">

                        {activeRepeatView === 'weekly' && (
                                    <>
                                        {/* Presets */}
                                        <div className="mb-4">
                                            <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mb-2">presets</div>
                                            <div className="grid grid-cols-3 gap-2">
                                                <PresetButton 
                                                    ref={everydayPresetRef}
                                                    preset="everyday"
                                                    label="every day"
                                                    onClick={() => applyWeeklyPreset('everyday')}
                                                />
                                                <PresetButton 
                                                    ref={weekdaysPresetRef}
                                                    preset="weekdays"
                                                    label="weekdays"
                                                    onClick={() => applyWeeklyPreset('weekdays')}
                                                />
                                                <PresetButton 
                                                    ref={weekendsPresetRef}
                                                    preset="weekends"
                                                    label="weekends"
                                                    onClick={() => applyWeeklyPreset('weekends')}
                                                />
                                            </div>
                                        </div>
                                        {/* Day buttons */}
                                        <div className="pt-4 border-t border-outline-light/20 dark:border-outline-dark/20">
                                            <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mb-2">select days</div>
                                            <div className="flex justify-between gap-2">
                                <DayButton day={DayOfWeek.M} />
                                <DayButton day={DayOfWeek.T} />
                                <DayButton day={DayOfWeek.W} />
                                <DayButton day={DayOfWeek.Th} />
                                <DayButton day={DayOfWeek.F} />
                                <DayButton day={DayOfWeek.S} />
                                <DayButton day={DayOfWeek.Su} />
                            </div>
                                        </div>
                                    </>
                        )}
                        {activeRepeatView === 'monthly' && (
                                    <div className="pt-4">
                                        <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mb-2">select days</div>
                                        <div className="grid grid-cols-7 gap-2">
                                            {Array.from({ length: 31 }, (_, i) => i + 1).map(day => <DateButton key={day} day={day} />)}
                                        </div>
                                    </div>
                        )}
                        </div>
                    </div>
                )}
            </div>

            {/* Urgency Setting */}
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 -960 960 960" fill="currentColor">
                          <path d="M440-280h80v-240h-80v240Zm40-320q17 0 28.5-11.5T520-640q0-17-11.5-28.5T480-680q-17 0-28.5 11.5T440-640q0 17 11.5 28.5T480-600Zm0 520q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z" />
                        </svg>
                        <span
                            ref={urgencyTooltipRef}
                            onClick={(e) => {
                                e.stopPropagation();
                                setTooltipOpen(prev => ({ ...prev, urgency: !prev.urgency }));
                            }}
                            className="text-body-large text-on-surface-light dark:text-on-surface-dark cursor-pointer hover:opacity-70 transition-opacity"
                            style={{ WebkitTapHighlightColor: 'transparent' }}
                        >
                            urgency
                        </span>
                    </div>
                    <button
                        ref={urgencyToggleRef}
                        type="button"
                        data-no-bg-change
                        onClick={handleToggleUrgencyEnabled}
                        onTouchStart={(e) => {
                          e.preventDefault();
                          const _target = e.currentTarget;
                          const isDark = document.documentElement.classList.contains('dark');
                          const bgColor = urgencyEnabled 
                            ? (isDark ? '#D0BCFF' : '#6750A4')
                            : (isDark ? '#49454F' : '#E7E0EC');
                          _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        onTouchEnd={() => {
                          // State will update after onClick, useEffect will sync
                        }}
                        onTouchCancel={(e) => {
                          const _target = e.currentTarget;
                          const isDark = document.documentElement.classList.contains('dark');
                          const bgColor = urgencyEnabled 
                            ? (isDark ? '#D0BCFF' : '#6750A4')
                            : (isDark ? '#49454F' : '#E7E0EC');
                          _target.style.setProperty('background-color', bgColor, 'important');
                        }}
                        style={{
                          WebkitTapHighlightColor: 'transparent',
                          backgroundColor: urgencyEnabled 
                            ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
                            : (document.documentElement.classList.contains('dark') ? '#49454F' : '#E7E0EC'),
                          transition: 'none'
                        }}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full ${urgencyEnabled ? '' : ''}`}
                        role="switch"
                        aria-checked={urgencyEnabled}
                    >
                        <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ${urgencyEnabled ? 'translate-x-5' : 'translate-x-1'}`}
                        />
                    </button>
                </div>
                <Tooltip
                    isOpen={tooltipOpen.urgency}
                    onClose={() => setTooltipOpen(prev => ({ ...prev, urgency: false }))}
                    text="Mark the importance of this task: urgent (red), medium (yellow), or low (green)."
                    buttonRef={urgencyTooltipRef}
                />
                {urgencyEnabled && (
                    <div className="relative ml-8" ref={urgencySelectorRef}>
                        <button
                            type="button"
                            data-no-bg-change
                            onClick={() => setIsUrgencySelectorOpen(!isUrgencySelectorOpen)}
                            onTouchStart={(e) => {
                                e.preventDefault();
                                const _target = e.currentTarget;
                                const isDark = document.documentElement.classList.contains('dark');
                                const bgColor = isDark ? '#2B2930' : '#F3EDF7'; // surface-container
                                _target.style.setProperty('background-color', bgColor, 'important');
                            }}
                            onTouchEnd={(e) => {
                                const _target = e.currentTarget;
                                const isDark = document.documentElement.classList.contains('dark');
                                const bgColor = isDark ? '#2B2930' : '#F3EDF7'; // surface-container
                                requestAnimationFrame(() => {
                                    _target.style.setProperty('background-color', bgColor, 'important');
                                });
                            }}
                            onTouchCancel={(e) => {
                                const _target = e.currentTarget;
                                const isDark = document.documentElement.classList.contains('dark');
                                const bgColor = isDark ? '#2B2930' : '#F3EDF7'; // surface-container
                                _target.style.setProperty('background-color', bgColor, 'important');
                            }}
                            style={{
                                WebkitTapHighlightColor: 'transparent',
                                backgroundColor: document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7',
                                transition: 'none'
                            }}
                            className="w-full flex items-center justify-between pl-4 pr-5 py-3 rounded-xl hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark active:bg-surface-container-high-light dark:active:bg-surface-container-high-dark"
                        >
                        <div className="flex items-center space-x-3">
                                <div className={`w-4 h-4 rounded-full ${
                                    urgency === 'urgent' ? 'bg-red-500' :
                                    urgency === 'medium' ? 'bg-yellow-500' :
                                    'bg-green-500'
                                }`} />
                                <span className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">
                                    {urgency === 'urgent' ? 'urgent' :
                                     urgency === 'medium' ? 'medium' :
                                     urgency === 'low' ? 'low' :
                                     'medium'}
                                </span>
                        </div>
                            <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform duration-200 ${isUrgencySelectorOpen ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                            </svg>
                        </button>
                        {isUrgencySelectorOpen && (
                                <div className="absolute top-full left-0 right-0 mt-2 bg-surface-light dark:bg-surface-dark rounded-2xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-20 p-4 space-y-3 animate-scale-in">
                                    {/* Urgency options */}
                                    <div className="grid grid-cols-1 gap-2">
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setUrgency('low');
                                                setIsUrgencySelectorOpen(false);
                                            }}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors flex items-center space-x-3 ${
                                                urgency === 'low'
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                                            }`}
                                        >
                                            <div className="w-4 h-4 rounded-full bg-green-500" />
                                            <span>low (green)</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setUrgency('medium');
                                                setIsUrgencySelectorOpen(false);
                                            }}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors flex items-center space-x-3 ${
                                                urgency === 'medium'
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                                            }`}
                                        >
                                            <div className="w-4 h-4 rounded-full bg-yellow-500" />
                                            <span>medium (yellow)</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setUrgency('urgent');
                                                setIsUrgencySelectorOpen(false);
                                            }}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors flex items-center space-x-3 ${
                                                urgency === 'urgent'
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                                            }`}
                                        >
                                            <div className="w-4 h-4 rounded-full bg-red-500" />
                                            <span>urgent (red)</span>
                                        </button>
                                    </div>
                                </div>
                        )}
                    </div>
                )}
            </div>

            {/* Images Setting */}
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                            <circle cx="8.5" cy="8.5" r="1.5"/>
                            <path d="M21 15l-5-5L5 21"/>
                        </svg>
                        <span className="text-body-large text-on-surface-light dark:text-on-surface-dark">images</span>
                    </div>
                </div>
                <div className="ml-8">
                    <ImageUploader
                        images={images}
                        onImagesChange={setImages}
                        onUpload={uploadTaskImages}
                        onImageClick={(index) => {
                            setPreviewImageIndex(index);
                            setPreviewOpen(true);
                        }}
                        maxImages={5}
                        disabled={isSaving}
                    />
                </div>
            </div>

            {/* Image Preview */}
            {images.length > 0 && (
                <ImagePreview
                    images={images}
                    isOpen={previewOpen}
                    onClose={() => setPreviewOpen(false)}
                    initialIndex={previewImageIndex}
                />
            )}

            {/* Subtasks Section */}
            <div className="space-y-2">
              {[...subtasks].sort((a, b) => a.position - b.position).map((subtask, index) => {
                const referenceDate = subtask.dueDate || dueDate;
                const isCompletedForDate = subtask.completedOn.includes(referenceDate);
                return (
                  <div key={subtask.id} className="flex items-center space-x-3 group">
                    {index === 0 ? (
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 -960 960 960" fill="currentColor">
                        <path d="m560-120-57-57 144-143H200v-480h80v400h367L503-544l56-57 241 241-240 240Z" />
                      </svg>
                    ) : (
                      <div className="w-5 h-5 flex-shrink-0"></div>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleInlineSubtaskCompletion(subtask.id)}
                      className="flex-shrink-0"
                      aria-label={isCompletedForDate ? `Cнять отметку у подзадачи ${subtask.title}` : `Отметить подзадачу ${subtask.title} выполненной`}
                    >
                      {isCompletedForDate ? (
                        <div className="w-5 h-5 rounded-full bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark flex items-center justify-center">
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        </div>
                      ) : (
                        <div className="w-5 h-5 rounded-full border-2 border-outline-light dark:border-outline-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors" />
                      )}
                    </button>
                    {editingSubtaskId === subtask.id ? (
                      <input
                        type="text"
                        value={subtask.title}
                        onChange={(e) => handleUpdateSubtask(subtask.id, { title: e.target.value })}
                        onBlur={() => setEditingSubtaskId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                        }}
                        className="flex-1 text-body-large text-on-surface-light dark:text-on-surface-dark focus:outline-none bg-transparent"
                        autoFocus
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingSubtaskId(subtask.id)}
                        className={`user-text flex-1 text-left text-body-large ${isCompletedForDate ? 'line-through text-on-surface-variant-light dark:text-on-surface-variant-dark' : 'text-on-surface-light dark:text-on-surface-dark'}`}
                      >
                        {subtask.title}
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteSubtask(subtask.id)}
                      className="p-1 -m-1 rounded-full text-on-surface-variant-light dark:text-on-surface-variant-dark hover:bg-black/10 dark:hover:bg-white/10 flex-shrink-0"
                      aria-label="delete subtask"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                );
              })}
              <div className="flex items-center space-x-3 text-on-surface-variant-light dark:text-on-surface-variant-dark">
                {subtasks.length === 0 ? (
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" viewBox="0 -960 960 960" fill="currentColor">
                    <path d="m560-120-57-57 144-143H200v-480h80v400h367L503-544l56-57 241 241-240 240Z" />
                  </svg>
                ) : (
                  <div className="w-5 h-5 flex-shrink-0"></div>
                )}
                {isAddingSubtask ? (
                  <>
                    <div className="w-5 h-5 rounded-full border-2 border-outline-light dark:border-outline-dark flex-shrink-0"></div>
                    <input
                      ref={newSubtaskInputRef}
                      type="text"
                      placeholder="Subtask name"
                      value={newSubtaskTitle}
                      onChange={(e) => setNewSubtaskTitle(e.target.value)}
                      onKeyDown={handleSubtaskKeyDown}
                      onBlur={(e) => {
                        // Only add if there's text and we're not clicking on delete button
                        if (newSubtaskTitle.trim() && !(e.relatedTarget as HTMLElement)?.closest('button')) {
                          handleAddSubtask();
                        } else if (!newSubtaskTitle.trim()) {
                          setIsAddingSubtask(false);
                        }
                      }}
                      className="flex-1 text-body-large text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark focus:outline-none bg-transparent"
                      autoFocus
                    />
                  </>
                ) : (
                  <span
                    onClick={handleStartAddingSubtask}
                    className="text-body-large text-on-surface-light dark:text-on-surface-dark cursor-pointer"
                  >
                    Add subtasks
                  </span>
                )}
              </div>
            </div>

        </div>
      </div>
      
      {listId && !listId.startsWith('temp-') && canManageTasksForList === false && (
        <div className="fixed left-0 right-0 bottom-[5.5rem] z-10 px-4 py-2 bg-error-container-light/90 dark:bg-error-container-dark/90 text-on-error-container-light dark:text-on-error-container-dark text-body-small text-center">
          View-only access to this list. You cannot add or edit tasks here.
        </div>
      )}
      <footer
        ref={footerRef}
        className="fixed left-0 right-0 bottom-0 z-20 p-4 pb-[max(1rem,env(unsafe-area-inset-bottom,0px))] bg-surface-light dark:bg-surface-dark border-t border-outline-light/20 dark:border-outline-dark/20"
      >
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            logger.debug('Save button clicked', { title, listId, isValid: isValid() }, 'AddTaskScreen');
            if (isValid() && !isSaving && (!taskToEdit?.id || hasChanges()) && canManageTasksForList !== false) {
            handleSubmit();
            } else {
              highlightMissingField();
            }
          }}
          disabled={isSaving || (taskToEdit?.id && !hasChanges()) || (!!listId && !listId.startsWith('temp-') && canManageTasksForList === false)}
          data-no-bg-change
          onTouchStart={(e) => {
            const target = e.currentTarget;
            if (!isValid() || isSaving || (taskToEdit?.id && !hasChanges()) || canManageTasksForList === false) return;
            const isDark = document.documentElement.classList.contains('dark');
            target.style.setProperty('background-color', isDark ? '#D0BCFF' : '#6750A4', 'important');
          }}
          onTouchEnd={(e) => {
            const target = e.currentTarget;
            if (!isValid() || isSaving || (taskToEdit?.id && !hasChanges()) || canManageTasksForList === false) return;
            const isDark = document.documentElement.classList.contains('dark');
            setTimeout(() => {
              target.style.setProperty('background-color', isDark ? '#D0BCFF' : '#6750A4', 'important');
            }, 0);
          }}
          style={{
            WebkitTapHighlightColor: 'transparent',
            backgroundColor: isValid() && !isSaving && (!taskToEdit?.id || hasChanges()) && canManageTasksForList !== false
              ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
              : (document.documentElement.classList.contains('dark') ? '#49454F' : '#E7E0EC'),
            transition: 'none'
          }}
          className={`w-full p-4 rounded-full font-bold hover:opacity-90 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ripple relative overflow-hidden ${isValid() && !isSaving && (!taskToEdit?.id || hasChanges()) && canManageTasksForList !== false ? 'text-on-primary-light dark:text-on-primary-dark' : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}
        >
          <span className={`inline-flex items-center justify-center gap-2 ${isSaving || saveSuccess ? 'animate-text-fade-out' : ''}`}>
          {getButtonText()}
          </span>
          
          {/* Spinner при сохранении */}
          {isSaving && !saveSuccess && (
            <span className="absolute inset-0 flex items-center justify-center">
              <svg className="animate-spin h-6 w-6 text-on-primary-light dark:text-on-primary-dark" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            </span>
          )}
          
          {/* Галочка при успехе */}
          {saveSuccess && (
            <span className="absolute inset-0 flex items-center justify-center">
              <svg className="h-7 w-7 text-on-primary-light dark:text-on-primary-dark animate-checkmark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </span>
          )}
        </button>
      </footer>
      <DeleteTaskDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={handleConfirmDelete}
        taskName={taskToEdit?.title}
      />
      <ConfirmCloseDialog
        isOpen={isConfirmingClose}
        onClose={() => setIsConfirmingClose(false)}
        onConfirm={handleDiscardChanges}
      />
    </div>
  );
};

export default AddTaskScreen;
