/**
 * List collaboration permission helpers.
 * Used by useLists and useTasks to decide what the current user can do.
 * Role is the user's role in the list (from list_collaborators), or null if not a collaborator.
 */

import type { List, ListRole } from '../types';

export function isListOwner(list: List, userId: string): boolean {
  return list.ownerId === userId || list.userId === userId;
}

export function canViewList(list: List, userId: string, role: ListRole | null): boolean {
  if (isListOwner(list, userId)) return true;
  return role !== null;
}

export function canEditList(list: List, userId: string, role: ListRole | null): boolean {
  if (isListOwner(list, userId)) return true;
  // Only admin collaborators can edit list settings; owners already handled above
  return role === 'admin';
}

export function canManageTasks(list: List, userId: string, role: ListRole | null): boolean {
  if (isListOwner(list, userId)) return true;
  // Admin and edit can create/update tasks
  return role === 'admin' || role === 'edit';
}

export function canDeleteTasks(list: List, userId: string, role: ListRole | null): boolean {
  if (isListOwner(list, userId)) return true;
  // Both admin and edit can delete tasks
  return role === 'admin' || role === 'edit';
}
