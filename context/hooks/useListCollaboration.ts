/**
 * Hook for managing list collaboration (invites, roles, members)
 */

import { useCallback, type RefObject } from 'react';
import { supabase } from '../../supabaseClient';
import {
  addToSyncQueue,
  getLocalListCollaborator,
  getLocalListCollaborators,
  getLocalUserInvites,
  getLocalUserProfileByEmail,
  saveLocalListCollaborators,
  saveLocalUserProfiles,
} from '../../db';
import { logger } from '../../utils/logger';
import type { ListCollaborator, ListRole, User, UserProfile } from '../../types';
import {
  mapSupabaseCollaboratorToApp,
  mapSupabaseProfileToApp,
} from '../services/mapperService';
import type { SupabaseListCollaboratorRow, SupabaseUserProfileRow } from '../types/supabaseTypes';

interface UseListCollaborationParams {
  isOnline: boolean;
  userRef: RefObject<User | null>;
  updateLastSyncSuccessAt: () => void;
}

interface UseListCollaborationReturn {
  inviteUser: (listId: string, email: string, role: ListRole) => Promise<ListCollaborator>;
  acceptInvite: (inviteId: string) => Promise<void>;
  declineInvite: (inviteId: string) => Promise<void>;
  updateCollaboratorRole: (listId: string, userId: string, newRole: ListRole) => Promise<void>;
  removeCollaborator: (listId: string, userId: string) => Promise<void>;
  getListCollaborators: (listId: string) => Promise<ListCollaborator[]>;
  getUserInvites: () => Promise<ListCollaborator[]>;
  getListRole: (listId: string, userId: string) => Promise<ListRole | null>;
  getProfileByEmail: (email: string) => Promise<UserProfile | null>;
}

const getFunctionsBaseUrl = (): string | null => {
  const url = (import.meta as { env?: { VITE_SUPABASE_URL?: string } }).env?.VITE_SUPABASE_URL;
  if (!url) return null;
  return url.replace('.supabase.co', '.functions.supabase.co');
};

export const useListCollaboration = ({
  isOnline,
  userRef,
  updateLastSyncSuccessAt,
}: UseListCollaborationParams): UseListCollaborationReturn => {
  const getFunctionErrorMessage = async (error: unknown, fallback: string) => {
    const anyErr = error as {
      message?: string;
      context?: { body?: unknown; response?: { text?: () => Promise<string> } };
    } | undefined;
    const base = anyErr?.message || fallback;

    const body = anyErr?.context?.body;
    if (typeof body === 'string') {
      try {
        const parsed = JSON.parse(body) as { error?: string; message?: string };
        return parsed?.message || parsed?.error || base;
      } catch {
        return `${base}: ${body}`;
      }
    }

    const responseText = await anyErr?.context?.response?.text?.().catch(() => null);
    if (responseText) {
      try {
        const parsed = JSON.parse(responseText) as { error?: string; message?: string };
        return parsed?.message || parsed?.error || base;
      } catch {
        return `${base}: ${responseText}`;
      }
    }

    return base;
  };

  const inviteUser = useCallback(
    async (listId: string, email: string, role: ListRole): Promise<ListCollaborator> => {
      if (!isOnline) {
        throw new Error('Offline: invites require network');
      }

      let data: { collaborator?: SupabaseListCollaboratorRow } | null = null;
      let error: unknown | null = null;

      const invokeResult = await supabase.functions.invoke('invite_to_list', {
        body: { list_id: listId, email, role },
      });
      data = invokeResult.data as { collaborator?: SupabaseListCollaboratorRow } | null;
      error = invokeResult.error ?? null;

      // Fallback to direct functions URL if proxy returns 404
      if (error && (error as { message?: string }).message?.includes('404')) {
        try {
          const functionsBase = getFunctionsBaseUrl();
          if (!functionsBase) {
            throw new Error('Missing functions base URL');
          }
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData.session?.access_token;
          if (!token) throw new Error('Missing auth token');
          const anonKey = (import.meta as { env?: { VITE_SUPABASE_ANON_KEY?: string } }).env?.VITE_SUPABASE_ANON_KEY;
          const res = await fetch(`${functionsBase}/invite_to_list`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              ...(anonKey ? { apikey: anonKey } : {}),
            },
            body: JSON.stringify({ list_id: listId, email, role }),
          });
          if (!res.ok) {
            const text = await res.text();
            throw new Error(text || `HTTP ${res.status}`);
          }
          data = (await res.json()) as { collaborator?: SupabaseListCollaboratorRow };
          error = null;
        } catch (fallbackError) {
          error = fallbackError;
        }
      }

      if (error) {
        logger.error('inviteUser failed', error, 'useListCollaboration');
        throw new Error(await getFunctionErrorMessage(error, 'Failed to invite user'));
      }

      const collaborator = mapSupabaseCollaboratorToApp(data.collaborator as SupabaseListCollaboratorRow);
      await saveLocalListCollaborators([collaborator]);
      updateLastSyncSuccessAt();
      return collaborator;
    },
    [isOnline, updateLastSyncSuccessAt]
  );

  const acceptInvite = useCallback(
    async (inviteId: string): Promise<void> => {
      if (!isOnline) {
        await addToSyncQueue({
          type: 'update',
          table: 'list_collaborators',
          data: { id: inviteId, status: 'accepted' },
        });
        return;
      }

      const { error } = await supabase
        .from('list_collaborators')
        .update({ status: 'accepted' })
        .eq('id', inviteId);

      if (error) {
        logger.error('acceptInvite failed', error, 'useListCollaboration');
        throw new Error(error.message || 'Failed to accept invite');
      }
      updateLastSyncSuccessAt();
    },
    [isOnline, updateLastSyncSuccessAt]
  );

  const declineInvite = useCallback(
    async (inviteId: string): Promise<void> => {
      if (!isOnline) {
        await addToSyncQueue({
          type: 'update',
          table: 'list_collaborators',
          data: { id: inviteId, status: 'declined' },
        });
        return;
      }

      const { error } = await supabase
        .from('list_collaborators')
        .update({ status: 'declined' })
        .eq('id', inviteId);

      if (error) {
        logger.error('declineInvite failed', error, 'useListCollaboration');
        throw new Error(error.message || 'Failed to decline invite');
      }
      updateLastSyncSuccessAt();
    },
    [isOnline, updateLastSyncSuccessAt]
  );

  const updateCollaboratorRole = useCallback(
    async (listId: string, userId: string, newRole: ListRole): Promise<void> => {
      if (!isOnline) {
        const local = await getLocalListCollaborator(listId, userId);
        if (local?.id) {
          await addToSyncQueue({
            type: 'update',
            table: 'list_collaborators',
            data: { id: local.id, role: newRole },
          });
          return;
        }
        throw new Error('Offline: collaborator not found locally');
      }

      const { error } = await supabase
        .from('list_collaborators')
        .update({ role: newRole })
        .eq('list_id', listId)
        .eq('user_id', userId);

      if (error) {
        logger.error('updateCollaboratorRole failed', error, 'useListCollaboration');
        throw new Error(error.message || 'Failed to update collaborator role');
      }
      updateLastSyncSuccessAt();
    },
    [isOnline, updateLastSyncSuccessAt]
  );

  const removeCollaborator = useCallback(
    async (listId: string, userId: string): Promise<void> => {
      if (!isOnline) {
        const local = await getLocalListCollaborator(listId, userId);
        if (local?.id) {
          await addToSyncQueue({
            type: 'delete',
            table: 'list_collaborators',
            data: { id: local.id },
          });
          return;
        }
        throw new Error('Offline: collaborator not found locally');
      }

      const { error } = await supabase
        .from('list_collaborators')
        .delete()
        .eq('list_id', listId)
        .eq('user_id', userId);

      if (error) {
        logger.error('removeCollaborator failed', error, 'useListCollaboration');
        throw new Error(error.message || 'Failed to remove collaborator');
      }
      updateLastSyncSuccessAt();
    },
    [isOnline, updateLastSyncSuccessAt]
  );

  const getListCollaborators = useCallback(
    async (listId: string): Promise<ListCollaborator[]> => {
      if (!isOnline) {
        return await getLocalListCollaborators(listId);
      }

      const { data, error } = await supabase
        .from('list_collaborators')
        .select('*')
        .eq('list_id', listId);

      if (error) {
        logger.error('getListCollaborators failed', error, 'useListCollaboration');
        throw new Error(error.message || 'Failed to load collaborators');
      }

      const mapped = (data || []).map((c) => mapSupabaseCollaboratorToApp(c as SupabaseListCollaboratorRow));
      await saveLocalListCollaborators(mapped);
      return mapped;
    },
    [isOnline]
  );

  const getUserInvites = useCallback(async (): Promise<ListCollaborator[]> => {
    const currentUserId = userRef.current?.id;
    if (!currentUserId) return [];

    if (!isOnline) {
      return await getLocalUserInvites(currentUserId);
    }

    const { data, error } = await supabase
      .from('list_collaborators')
      .select('*')
      .eq('user_id', currentUserId)
      .eq('status', 'pending');

    if (error) {
      logger.error('getUserInvites failed', error, 'useListCollaboration');
      throw new Error(error.message || 'Failed to load invites');
    }

    const mapped = (data || []).map((c) => mapSupabaseCollaboratorToApp(c as SupabaseListCollaboratorRow));
    await saveLocalListCollaborators(mapped);
    return mapped;
  }, [isOnline, userRef]);

  const getListRole = useCallback(
    async (listId: string, userId: string): Promise<ListRole | null> => {
      if (!isOnline) {
        const local = await getLocalListCollaborator(listId, userId);
        return local?.status === 'accepted' ? local.role : null;
      }

      const { data, error } = await supabase
        .from('list_collaborators')
        .select('role, status')
        .eq('list_id', listId)
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        logger.error('getListRole failed', error, 'useListCollaboration');
        throw new Error(error.message || 'Failed to get role');
      }

      if (!data || data.status !== 'accepted') return null;
      return data.role as ListRole;
    },
    [isOnline]
  );

  const getProfileByEmail = useCallback(
    async (email: string): Promise<UserProfile | null> => {
      const emailNormalized = email.trim().toLowerCase();
      if (!isOnline) {
        const local = await getLocalUserProfileByEmail(emailNormalized);
        return local ?? null;
      }

      const { data, error } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('email', emailNormalized)
        .maybeSingle();

      if (error) {
        logger.error('getProfileByEmail failed', error, 'useListCollaboration');
        throw new Error(error.message || 'Failed to get user profile');
      }

      if (!data) return null;
      const mapped = mapSupabaseProfileToApp(data as SupabaseUserProfileRow);
      await saveLocalUserProfiles([mapped]);
      return mapped;
    },
    [isOnline]
  );

  return {
    inviteUser,
    acceptInvite,
    declineInvite,
    updateCollaboratorRole,
    removeCollaborator,
    getListCollaborators,
    getUserInvites,
    getListRole,
    getProfileByEmail,
  };
};
