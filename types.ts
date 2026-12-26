// FIX: Removed circular import of `DayOfWeek`. A file cannot import from itself.
export enum DayOfWeek {
  M = 'M',
  T = 'T',
  W = 'W',
  Th = 'Th',
  F = 'F',
  S = 'S',
  Su = 'Su'
}

export interface RepeatWeekly {
  type: 'weekly';
  days: DayOfWeek[];
}

export interface RepeatMonthly {
  type: 'monthly';
  days: number[]; // 1-31
}

export type RepeatConfig = RepeatWeekly | RepeatMonthly;

// SubTask interface - similar to Task but cannot have subtasks
export interface SubTask {
  id: string;
  title: string;
  details?: string;
  completedOn: string[]; // Array of 'YYYY-MM-DD' strings
  position: number; // Used for sorting within parent task
  dueDate?: string; // ISO string 'YYYY-MM-DD', optional - if not set, uses parent task's dueDate
  repeat?: RepeatConfig | null; // Repeat configuration for the subtask
  carryOver?: boolean; // Whether to carry over incomplete subtasks (default: true)
}

export type Urgency = 'urgent' | 'medium' | 'low' | null;

export interface TaskImage {
  url: string;
  caption?: string; // Optional caption, max 350 characters
}

export interface Task {
  id: string;
  title: string;
  details?: string;
  listId: string;
  dueDate: string; // ISO string 'YYYY-MM-DD'
  completedOn: string[]; // Array of 'YYYY-MM-DD' strings
  /** Maps date (YYYY-MM-DD) to userId (any mode) or userId[] (all mode) who completed on that date */
  completedBy?: Record<string, string | string[]>;
  /** Maps date (YYYY-MM-DD) to userId[] who acknowledged completion (any mode: tap after someone else completed) */
  acknowledgedBy?: Record<string, string[]>;
  /** For shared list: complete when one person checks ('any') or all must check ('all'). Default 'any'. */
  completionMode?: 'any' | 'all';
  skippedOn?: string[]; // Array of 'YYYY-MM-DD' strings - dates when task was skipped
  /**
   * Occurrences of a repeating task moved to days when it would not come: the day it was on -> the new day.
   * For a one-off task, how it was last carried over: the last day it was left undone on -> the day it was carried to.
   */
  movedDays?: Record<string, string> | null;
  repeat: RepeatConfig | null;
  position: number; // Used for sorting
  userId?: string;
  carryOver?: boolean;
  subtasks?: SubTask[]; // Array of subtasks
  updatedAt?: string; // ISO timestamp for conflict resolution
  reminder?: string | null; // 'HH:mm' at which the notification comes, not later than `time`
  /** 'HH:mm': when the task happens. Tasks made before 0.20 have only `reminder`, so read both with `taskTime`. */
  time?: string | null;
  /** 'YYYY-MM-DD': the last day it still makes sense. Not for repeating tasks. Moving the task keeps it. */
  deadline?: string | null;
  urgency?: Urgency; // Task urgency: 'urgent' (red), 'medium' (yellow), 'low' (green), or null
  images?: TaskImage[]; // Array of images with captions (max 5)
}

export interface List {
  id: string;
  name: string;
  color: string; // Tailwind color class e.g., 'bg-purple-100'
  textColor: string; // e.g. 'text-purple-800'
  position: number; // Used for sorting
  userId?: string;
  ownerId?: string;
  isShared?: boolean;
  collaborators?: ListCollaborator[];
  /** For shared list header: avatars of other users with access (owner + accepted collaborators, excluding current user) */
  sharedWithAvatars?: { userId: string; avatarUrl?: string | null }[];
}

export type View = 'tasks' | 'lists' | 'habits' | 'addTask' | 'addHabit' | 'profile' | 'listDetail' | 'login' | 'landing';

export type DateFilter = 'Today' | 'Tomorrow' | 'Other';
export type HabitView = 'Today' | 'Weekly' | 'Overall';

export interface User {
  id: string;
  name: string;
  email: string;
  picture: string; // URL to profile picture
}

export type ListRole = 'view' | 'admin' | 'edit';
export type InviteStatus = 'pending' | 'accepted' | 'declined';

export interface ListCollaborator {
  id: string;
  listId: string;
  userId: string;
  role: ListRole;
  invitedBy: string;
  status: InviteStatus;
  createdAt: string;
  updatedAt: string;
  userName?: string;
  userEmail?: string;
  userPicture?: string;
  /** Display name of the user who sent the invite (for incoming invites) */
  invitedByName?: string;
  /** List name (for incoming invites when list is not yet in user's lists) */
  listName?: string;
  /** True when this entry represents the list owner (for display in Collaborators dialog) */
  isOwner?: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}

export type HabitType = 'do' | 'avoid'; // 'do' = делаю, 'avoid' = избегаю
export type HabitApproach = 'yes_no' | 'goal'; // 'yes_no' = да/нет, 'goal' = цель
export type HabitGoalType = 'quantity' | 'time'; // 'quantity' = количество, 'time' = время

export type HealthHabitMetric = 'water' | 'steps' | 'distance';
export interface HealthHabitConfig {
  metric: HealthHabitMetric;
  sinceDate: string;
  volumeMl?: number;
}
export interface HealthWaterEvent {
  id: string;
  date: string;
  at: string;
  ml: number;
  units: number;
  revision: number;
  deleted?: boolean;
}
export interface HabitScheduleEntry {
  from: string;
  repeat: RepeatConfig;
  /** A challenge started again on this day: it counts from here, while the days before stay in the history. */
  isChallengeStart?: boolean;
}
export interface Habit {
  schedule?: HabitScheduleEntry[]; // Effective-date history; absent means daily.
  id: string;
  title: string;
  details?: string;
  type: HabitType; // 'do' = делаю, 'avoid' = избегаю
  startDate: string; // ISO string 'YYYY-MM-DD' - дата начала привычки
  completedOn: string[]; // Array of 'YYYY-MM-DD' strings - дни, когда привычка была выполнена
  approach?: HabitApproach; // Подход к отслеживанию: 'yes_no' (по умолчанию) или 'goal'
  // Поля для yes_no подхода (если approach = 'yes_no' или не задан)
  dailyCount?: number; // Количество повторений в день (1-10), только для type='do' и approach='yes_no'
  unit?: string; // Кастомное название единицы (например, "стаканов", "раз", "кружек") - только для dailyCount >= 2
  // Поля для goal подхода (если approach = 'goal')
  goalType?: HabitGoalType; // Тип цели: 'quantity' или 'time'
  goalTarget?: number; // Целевое значение: количество единиц (для quantity) или минут (для time)
  goalUnit?: string; // Название единицы для quantity (например, "pages", "glasses"), всегда 'min' для time
  healthConnect?: HealthHabitConfig | null;
  healthWaterEvents?: HealthWaterEvent[];
  currentProgress?: Record<string, number>; // Текущий прогресс по датам: {"YYYY-MM-DD": number}
  color: string; // Tailwind color class e.g., 'bg-purple-100'
  textColor: string; // e.g. 'text-purple-800'
  challengeMode: boolean; // Режим челленджа включен
  challengeDays?: number; // Количество дней в челлендже (если challengeMode=true)
  resetChallengeOnFailure?: boolean; // Обнулять челлендж при срыве/невыполнении (только если challengeMode=true)
  currentStreak?: number; // Текущий streak (только для type='avoid' и challengeMode=false)
  bestStreak?: number; // Лучший streak (только для type='avoid' и challengeMode=false)
  position: number; // Used for sorting
  userId?: string;
  updatedAt?: string; // ISO timestamp for conflict resolution
}

export interface SyncOperation {
  id: string;
  type: 'insert' | 'update' | 'delete';
  table: 'tasks' | 'lists' | 'habits' | 'ui_state' | 'list_collaborators' | 'user_profiles';
  data: Record<string, unknown>; // Данные для синхронизации (task, list или ui_state)
  timestamp: number;
  retries: number;
}

/** Operation moved out of the active sync queue after repeated or permanent failures (CR-2). */
export interface FailedSyncOperation extends SyncOperation {
  lastError: string;
  failedAt: number;
  retryable: boolean;
  userId: string;
}
