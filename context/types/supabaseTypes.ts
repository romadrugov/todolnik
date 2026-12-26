/**
 * Supabase data types (snake_case format from database)
 * These types represent the data structure as it comes from Supabase tables
 */

/**
 * Task row from Supabase tasks table
 * Uses snake_case naming convention (matches database schema)
 */
export interface SupabaseTaskRow {
  id: string;
  title: string;
  details?: string | null;
  list_id: string;
  due_date: string;
  completed_on?: string[] | null;
  completed_by?: Record<string, string | string[]> | null;
  acknowledged_by?: Record<string, string[]> | null;
  completion_mode?: 'any' | 'all' | null;
  skipped_on?: string[] | null;
  repeat?: unknown | null;
  position?: number | null;
  user_id?: string | null;
  carry_over?: boolean | null;
  subtasks?: unknown | null;
  updated_at?: string | null;
  updatedAt?: string | null; // For backward compatibility
  reminder?: string | null;
  due_time?: string | null;
  deadline?: string | null;
  moved_days?: Record<string, string> | null;
  urgency?: 'urgent' | 'medium' | 'low' | null;
  images?: unknown; // Can be string, string[], or TaskImage[]
}

/**
 * List row from Supabase lists table
 * Uses snake_case naming convention (matches database schema)
 */
export interface SupabaseListRow {
  id: string;
  name: string;
  color: string;
  text_color?: string | null;
  textColor?: string | null; // For backward compatibility
  position?: number | null;
  user_id?: string | null;
  owner_id?: string | null;
}

/**
 * List collaborator row from Supabase list_collaborators table
 */
export interface SupabaseListCollaboratorRow {
  id: string;
  list_id: string;
  user_id: string;
  role: 'view' | 'admin' | 'edit';
  invited_by: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  updated_at: string;
}

/**
 * User profile row from Supabase user_profiles table
 */
export interface SupabaseUserProfileRow {
  id: string;
  email: string;
  full_name?: string | null;
  avatar_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

/**
 * UI state row from Supabase ui_state table
 * Uses snake_case naming convention (matches database schema)
 */
export interface SupabaseUiStateRow {
  expanded_lists?: Record<string, boolean> | null;
  hidden_completed_lists?: Record<string, boolean> | null;
  hidden_subtasks?: Record<string, boolean> | null;
  default_list_id?: string | null;
}

/**
 * Habit row from Supabase habits table
 * Uses snake_case naming convention (matches database schema)
 */
export interface SupabaseHabitRow {
  id: string;
  title: string;
  details?: string | null;
  type: 'do' | 'avoid';
  start_date: string;
  schedule?: import("../../types").HabitScheduleEntry[] | null;
  completed_on?: string[] | null;
  approach?: 'yes_no' | 'goal' | null;
  daily_count?: number | null;
  unit?: string | null;
  goal_type?: 'quantity' | 'time' | null;
  goal_target?: number | null;
  goal_unit?: string | null;
  current_progress?: Record<string, number> | null;
  health_connect?: import('../../types').HealthHabitConfig | null;
  health_water_events?: import('../../types').HealthWaterEvent[] | null;
  color: string;
  text_color: string;
  challenge_mode: boolean;
  challenge_days?: number | null;
  reset_challenge_on_failure?: boolean | null;
  current_streak?: number | null;
  best_streak?: number | null;
  position?: number | null;
  user_id?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
}
