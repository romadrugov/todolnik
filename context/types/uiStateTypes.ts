/**
 * @file Type definitions for UI state management
 */

/**
 * UI State interface - manages expanded lists, hidden completed tasks, and hidden subtasks
 */
export interface UiState {
  expandedLists: Record<string, boolean>;
  hiddenCompletedLists: Record<string, boolean>;
  hiddenSubtasks: Record<string, boolean>;
}

/**
 * Default UI state - all lists expanded, nothing hidden by default
 */
export const defaultUiState: UiState = {
  expandedLists: {},
  hiddenCompletedLists: {},
  hiddenSubtasks: {},
};

