/**
 * Mapper service for converting between Supabase (snake_case) and app (camelCase) data formats
 * Handles data transformation and migration (e.g., image format migration)
 */

import type {
  Task,
  List,
  User,
  SubTask,
  TaskImage,
  RepeatConfig,
  Habit,
  ListCollaborator,
  UserProfile,
} from '../../types';
import type {
  SupabaseTaskRow,
  SupabaseListRow,
  SupabaseUiStateRow,
  SupabaseHabitRow,
  SupabaseListCollaboratorRow,
  SupabaseUserProfileRow,
} from '../types/supabaseTypes';
import { User as SupabaseUser } from '@supabase/supabase-js';
import { logger } from '../../utils/logger';

/**
 * UI State interface (local to this file, used for mapping)
 */
interface UiState {
  expandedLists: Record<string, boolean>;
  hiddenCompletedLists: Record<string, boolean>;
  hiddenSubtasks: Record<string, boolean>;
}

/**
 * Convert Supabase user to app user format
 * Handles avatar URL from various sources (custom_avatar_url, oauth avatar, or generated)
 * @param supabaseUser - Supabase user object
 * @returns App user object
 */
export const mapSupabaseUserToAppUser = (supabaseUser: SupabaseUser): User => {
  const customAvatar = supabaseUser.user_metadata.custom_avatar_url;
  const oauthAvatar = supabaseUser.user_metadata.avatar_url;
  const picture =
    customAvatar ||
    oauthAvatar ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(
      supabaseUser.user_metadata.full_name || supabaseUser.email!
    )}&background=random`;

  return {
    id: supabaseUser.id,
    name: supabaseUser.user_metadata.full_name || supabaseUser.email || 'User',
    email: supabaseUser.email!,
    picture,
  };
};

/** Normalize completed_by from DB: may be string (legacy/any) or string[] (all mode) per date */
function normalizeCompletedBy(
  raw: Record<string, string | string[]> | null | undefined
): Record<string, string | string[]> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string | string[]> = {};
  for (const [date, val] of Object.entries(raw)) {
    if (Array.isArray(val)) out[date] = val;
    else if (typeof val === 'string') out[date] = val;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Convert Supabase task row to app Task format
 * Handles migration from old image formats (string[]) to new format (TaskImage[])
 * Maps snake_case fields to camelCase
 * @param t - Supabase task row
 * @returns App Task object
 */
export const mapSupabaseTaskToAppTask = (t: SupabaseTaskRow): Task => ({
  id: t.id,
  title: t.title,
  details: t.details ?? undefined,
  listId: t.list_id,
  dueDate: t.due_date,
  completedOn: t.completed_on || [],
  completedBy: normalizeCompletedBy(t.completed_by),
  acknowledgedBy: (t.acknowledged_by as Record<string, string[]> | null) ?? undefined,
  completionMode: t.completion_mode === 'all' ? 'all' : 'any',
  skippedOn: t.skipped_on || undefined,
  repeat: (t.repeat as RepeatConfig | null) ?? null,
  position: t.position ?? 0,
  userId: t.user_id ?? undefined,
  carryOver: t.carry_over ?? true,
  subtasks: (Array.isArray(t.subtasks) ? t.subtasks : []) as SubTask[],
  updatedAt: t.updated_at || t.updatedAt || undefined,
  reminder: t.reminder ?? null,
  time: t.due_time ?? null,
  deadline: t.deadline ?? null,
  movedDays: t.moved_days ?? null,
  urgency: t.urgency ?? null,
  images: ((): TaskImage[] => {
    // Handle migration from old format (string[]) to new format (TaskImage[])
    if (!t.images) return [];

    // Handle JSON string format (from database)
    let parsedImages = t.images;
    if (typeof t.images === 'string') {
      try {
        parsedImages = JSON.parse(t.images);
      } catch (e) {
        logger.error('Failed to parse images JSON', { images: t.images, error: e }, 'mapperService');
        return [];
      }
    }

    if (Array.isArray(parsedImages)) {
      // Process each element - handle JSON strings in array
      const mapped = parsedImages.map(
        (item: string | TaskImage | { url?: string; caption?: string }): TaskImage | null => {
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
                if (
                  parsed &&
                  typeof parsed === 'object' &&
                  'url' in parsed &&
                  typeof parsed.url === 'string'
                ) {
                  // Parsed to TaskImage object
                  return {
                    url: parsed.url,
                    caption: parsed.caption && typeof parsed.caption === 'string' ? parsed.caption : '',
                  };
                }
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
            return {
              url: item.url,
              caption: item.caption && typeof item.caption === 'string' ? item.caption : '',
            };
          }

          // Invalid format, skip
          return null;
        }
      );
      return mapped.filter((img: TaskImage | null): img is TaskImage => {
        return (
          img !== null &&
          img !== undefined &&
          typeof img === 'object' &&
          'url' in img &&
          typeof img.url === 'string' &&
          img.url !== ''
        );
      });
    }
    return [];
  })(),
});

/**
 * Check if local task is newer than server task (last-write-wins for merge).
 * Uses updatedAt comparison: ISO 8601 strings compare correctly lexicographically.
 * @param local - Local task
 * @param server - Server task (from loadUserData)
 * @returns true if local should be kept (local is newer or server has no timestamp)
 */
export const isLocalTaskNewer = (local: Task, server: Task): boolean => {
  const localTs = local.updatedAt;
  const serverTs = server.updatedAt;
  if (!localTs) return false; // No local timestamp → prefer server
  if (!serverTs) return true;  // No server timestamp → prefer local
  return localTs > serverTs;   // ISO 8601 strings compare correctly lexicographically
};

/** Turn completed_by value (string or string[]) into string[] */
function completedByToIds(val: string | string[] | undefined): string[] {
  if (val == null) return [];
  return Array.isArray(val) ? val : [val];
}

/**
 * Merge completion data from existing and incoming task so we never drop
 * another user's completion (e.g. when Realtime delivers an update that
 * was written before the DB trigger merged completions).
 * Used when applying Realtime task UPDATE.
 */
export const mergeTaskCompletion = (existing: Task, incoming: Task): Task => {
  const localOn = (existing.completedOn || []).slice();
  const remoteOn = (incoming.completedOn || []).slice();
  const remoteIsSubset = remoteOn.length < localOn.length && remoteOn.every((d) => localOn.includes(d));
  const mergedOn = remoteIsSubset ? remoteOn : Array.from(new Set([...localOn, ...remoteOn])).sort();

  const mergedBy: Record<string, string | string[]> = {};
  for (const date of mergedOn) {
    const localIds = completedByToIds(existing.completedBy?.[date]);
    const remoteIds = completedByToIds(incoming.completedBy?.[date]);
    const ids = Array.from(new Set([...localIds, ...remoteIds]));
    if (ids.length === 1) mergedBy[date] = ids[0];
    else if (ids.length > 1) mergedBy[date] = ids;
  }

  const localAck = (existing.acknowledgedBy || {}) as Record<string, string[]>;
  const remoteAck = (incoming.acknowledgedBy || {}) as Record<string, string[]>;
  const ackDates = new Set([...Object.keys(localAck), ...Object.keys(remoteAck)]);
  const acknowledgedBy: Record<string, string[]> = {};
  for (const date of ackDates) {
    const ids = Array.from(new Set([...(localAck[date] || []), ...(remoteAck[date] || [])]));
    if (ids.length > 0) acknowledgedBy[date] = ids;
  }

  return {
    ...incoming,
    completedOn: mergedOn,
    completedBy: Object.keys(mergedBy).length ? mergedBy : undefined,
    acknowledgedBy: Object.keys(acknowledgedBy).length ? acknowledgedBy : undefined,
  };
};

/**
 * Ensure task has all required default values
 * Sets default values for carryOver and subtask properties
 * @param task - Task to ensure defaults for
 * @returns Task with defaults applied
 */
export const ensureTaskDefaults = (task: Task): Task => ({
  ...task,
  carryOver: task.carryOver ?? true,
  subtasks: (task.subtasks || []).map((subtask) => ({
    ...subtask,
    carryOver: subtask.carryOver ?? true,
    repeat: subtask.repeat ?? null,
  })),
});

/**
 * Convert app Task to Supabase format (snake_case)
 * NOTE: updatedAt is NOT sent to Supabase - it's used only client-side for conflict resolution
 * Only includes fields that exist in the database schema
 * @param t - App Task object (partial, but must have listId)
 * @returns Supabase task object (Record for flexibility with schema changes)
 */
export const mapAppTaskToSupabaseTask = (
  t: Partial<Task> & { listId: string }
): Record<string, unknown> => {
  const baseTask: Record<string, unknown> = {
    id: t.id,
    title: t.title,
    details: t.details,
    list_id: t.listId,
    due_date: t.dueDate,
    completed_on: t.completedOn,
    completed_by: t.completedBy ?? null,
    acknowledged_by: t.acknowledgedBy ?? null,
    completion_mode: t.completionMode ?? 'any',
    skipped_on: t.skippedOn || null, // Send null instead of undefined to ensure field is updated
    repeat: t.repeat,
    position: t.position,
    user_id: t.userId,
    carry_over: t.carryOver ?? true,
    subtasks: t.subtasks || [],
  };

  // Add reminder if set (including null for removal)
  // If reminder === undefined, don't add field (column might not exist in DB)
  // If reminder === null, explicitly set null to remove reminder
  if (t.reminder !== undefined) {
    baseTask.reminder = t.reminder;
  }

  // Tasks cached before 0.20 have neither field: leaving them out keeps what the server has
  if (t.time !== undefined) baseTask.due_time = t.time;
  if (t.deadline !== undefined) baseTask.deadline = t.deadline;
  // The same for tasks cached before 0.22
  if (t.movedDays !== undefined) baseTask.moved_days = t.movedDays;

  // Add urgency if set
  if (t.urgency !== undefined) {
    baseTask.urgency = t.urgency;
  }

  // Add images if set (including empty array to clear images)
  // Always include images field if it's defined to allow clearing images (empty array)
  // If images is undefined, don't add field (to avoid breaking DB without column)
  if (t.images !== undefined && Array.isArray(t.images)) {
    baseTask.images = t.images;
  }

  return baseTask;
};

/**
 * Convert Supabase list row to app List format
 * Maps snake_case fields to camelCase, handles default textColor
 * @param l - Supabase list row
 * @returns App List object
 */
export const mapSupabaseListToAppList = (l: SupabaseListRow): List => ({
  id: l.id,
  name: l.name,
  color: l.color,
  textColor: l.text_color ?? l.textColor ?? 'text-gray-800',
  position: l.position ?? 0,
  userId: l.user_id ?? undefined,
  ownerId: l.owner_id ?? undefined,
});

/**
 * Convert Supabase list collaborator row to app ListCollaborator
 */
export const mapSupabaseCollaboratorToApp = (
  c: SupabaseListCollaboratorRow
): ListCollaborator => ({
  id: c.id,
  listId: c.list_id,
  userId: c.user_id,
  role: c.role,
  invitedBy: c.invited_by,
  status: c.status,
  createdAt: c.created_at,
  updatedAt: c.updated_at,
});

/**
 * Convert Supabase user profile row to app UserProfile
 */
export const mapSupabaseProfileToApp = (p: SupabaseUserProfileRow): UserProfile => ({
  id: p.id,
  email: p.email,
  fullName: p.full_name ?? null,
  avatarUrl: p.avatar_url ?? null,
});

/**
 * Convert app List to Supabase format (snake_case)
 * @param l - App List object
 * @returns Supabase list object
 */
export const mapAppListToSupabaseList = (l: List) => ({
  id: l.id,
  name: l.name,
  color: l.color,
  textColor: l.textColor,
  position: l.position,
  user_id: l.userId,
  owner_id: l.ownerId ?? l.userId,
});

/**
 * Convert Supabase ui_state row to app UiState format
 * Maps snake_case fields to camelCase, provides defaults for missing fields
 * @param u - Supabase ui_state row (can be null/undefined)
 * @returns App UiState object
 */
export const mapSupabaseUiStateToAppState = (
  u: SupabaseUiStateRow | null | undefined
): UiState => ({
  expandedLists: u?.expanded_lists || {},
  hiddenCompletedLists: u?.hidden_completed_lists || {},
  hiddenSubtasks: u?.hidden_subtasks || {},
});

/**
 * Extract default list ID from ui_state
 * @param u - Supabase ui_state row (can be null/undefined)
 * @returns Default list ID or null
 */
export const getDefaultListIdFromUiState = (
  u: SupabaseUiStateRow | null | undefined
): string | null => {
  return u?.default_list_id || null;
};

/**
 * Convert Supabase habit row to app Habit format
 * Maps snake_case fields to camelCase
 * @param h - Supabase habit row
 * @returns App Habit object
 */
export const mapSupabaseHabitToAppHabit = (h: SupabaseHabitRow): Habit => ({
  id: h.id,
  title: h.title,
  details: h.details ?? undefined,
  type: h.type,
  startDate: h.start_date,
  schedule: h.schedule ?? undefined,
  completedOn: h.completed_on || [],
  approach: h.approach ?? 'yes_no',
  dailyCount: h.daily_count ?? undefined,
  unit: h.unit ?? undefined,
  goalType: h.goal_type ?? undefined,
  goalTarget: h.goal_target ?? undefined,
  goalUnit: h.goal_unit ?? undefined,
  currentProgress: h.current_progress ?? undefined,
  healthConnect: h.health_connect,
  healthWaterEvents: h.health_water_events ?? undefined,
  color: h.color,
  textColor: h.text_color,
  challengeMode: h.challenge_mode,
  challengeDays: h.challenge_days ?? undefined,
  resetChallengeOnFailure: h.reset_challenge_on_failure ?? undefined,
  currentStreak: h.current_streak ?? undefined,
  bestStreak: h.best_streak ?? undefined,
  position: h.position ?? 0,
  userId: h.user_id ?? undefined,
  updatedAt: h.updated_at ?? undefined,
});

/**
 * Convert app Habit to Supabase format (snake_case)
 * NOTE: updatedAt is NOT sent to Supabase - it's used only client-side for conflict resolution
 * Only includes fields that exist in the database schema
 * @param h - App Habit object
 * @returns Supabase habit object
 */
export const mapAppHabitToSupabaseHabit = (h: Habit): Record<string, unknown> => ({
  id: h.id,
  title: h.title,
  details: h.details,
  type: h.type,
  start_date: h.startDate,
  ...(h.schedule === undefined ? {} : { schedule: h.schedule }),
  completed_on: h.completedOn,
  approach: h.approach ?? 'yes_no',
  daily_count: h.dailyCount,
  unit: h.unit,
  goal_type: h.goalType,
  goal_target: h.goalTarget,
  goal_unit: h.goalUnit,
  current_progress: h.currentProgress,
  ...(h.healthConnect === undefined ? {} : { health_connect: h.healthConnect }),
  ...(h.healthWaterEvents === undefined ? {} : { health_water_events: h.healthWaterEvents }),
  color: h.color,
  text_color: h.textColor,
  challenge_mode: h.challengeMode,
  challenge_days: h.challengeDays,
  reset_challenge_on_failure: h.resetChallengeOnFailure,
  current_streak: h.currentStreak,
  best_streak: h.bestStreak,
  position: h.position,
  user_id: h.userId,
});
