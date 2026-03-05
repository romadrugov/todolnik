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
  getLocalUserProfileById,
  saveLocalListCollaborators,
  replaceLocalListCollaboratorsForList,
  removeLocalListCollaboratorById,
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
  leaveList: (listId: string) => Promise<void>;
  getListCollaborators: (listId: string, ownerId?: string) => Promise<ListCollaborator[]>;
  getUserInvites: () => Promise<ListCollaborator[]>;
  getListRole: (listId: string, userId: string) => Promise<ListRole | null>;
  getProfileByEmail: (email: string) => Promise<UserProfile | null>;
}

const getFunctionsBaseUrl = (): string | null => {
  const url = (import.meta as { env?: { VITE_SUPABASE_URL?: string } }).env?.VITE_SUPABASE_URL;
  if (!url) return null;
  return url.replace('.supabase.co', '.functions.supabase.co');
};

const INVITE_ERROR_MESSAGES: Record<string, string> = {
  list_not_found: 'List not found.',
  not_owner: "You don't have permission to invite to this list.",
  user_not_found: 'No account found with this email. The user must sign up first.',
  cannot_invite_self: "You can't invite yourself.",
  already_invited: 'This user has already been invited.',
  already_collaborator: 'This user is already in the list.',
  db_error: 'Something went wrong. Please try again.',
  missing_auth: 'Please sign in again.',
  unauthorized: 'Please sign in again.',
  missing_fields: 'Please enter email and select a role.',
  invalid_role: 'Invalid role selected.',
  method_not_allowed: 'Invalid request.',
  unexpected: 'Something went wrong. Please try again.',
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

      // When invoke fails (e.g. 404), Supabase often doesn't expose response body. Try direct fetch to get JSON error code for friendly message.
      if (error) {
        const functionsBase = getFunctionsBaseUrl();
        if (functionsBase) {
          try {
            const { data: sessionData } = await supabase.auth.getSession();
            const token = sessionData.session?.access_token;
            if (token) {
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
              if (res.ok) {
                data = (await res.json()) as { collaborator?: SupabaseListCollaboratorRow };
                error = null;
              } else {
                const text = await res.text();
                let code = '';
                try {
                  const parsed = JSON.parse(text) as { error?: string };
                  code = parsed?.error ?? '';
                } catch {
                  code = text || `HTTP ${res.status}`;
                }
                const friendly = INVITE_ERROR_MESSAGES[code] || (code ? code : 'Failed to invite user');
                throw new Error(friendly);
              }
            }
          } catch (fetchErr) {
            throw fetchErr;
          }
        }
      }

      if (error) {
        logger.error('inviteUser failed', error, 'useListCollaboration');
        const raw = await getFunctionErrorMessage(error, 'Failed to invite user');
        let code = raw;
        try {
          const parsed = JSON.parse(raw) as { error?: string };
          if (parsed?.error) code = parsed.error;
        } catch {
          /* use raw as code */
        }
        const friendly = INVITE_ERROR_MESSAGES[code] || INVITE_ERROR_MESSAGES[raw] || raw || 'Failed to invite user';
        throw new Error(friendly);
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

  const leaveList = useCallback(
    async (listId: string): Promise<void> => {
      const currentUserId = userRef.current?.id;
      if (!currentUserId) throw new Error('Not signed in');

      if (!isOnline) {
        await addToSyncQueue({
          type: 'delete',
          table: 'list_collaborators',
          data: { list_id: listId, user_id: currentUserId },
        });
        return;
      }

      const { error } = await supabase
        .from('list_collaborators')
        .delete()
        .eq('list_id', listId)
        .eq('user_id', currentUserId);

      if (error) {
        logger.error('leaveList failed', error, 'useListCollaboration');
        throw new Error(error.message || 'Failed to leave list');
      }
      const localRow = await getLocalListCollaborator(listId, currentUserId);
      if (localRow?.id) await removeLocalListCollaboratorById(localRow.id);
      updateLastSyncSuccessAt();
    },
    [isOnline, userRef, updateLastSyncSuccessAt]
  );

  const getListCollaborators = useCallback(
    async (listId: string, ownerId?: string): Promise<ListCollaborator[]> => {
      const currentUserId = userRef.current?.id;

      if (!isOnline) {
        const local = await getLocalListCollaborators(listId);
        const enriched = await Promise.all(
          local.map(async (c) => {
            const profile = await getLocalUserProfileById(c.userId);
            return {
              ...c,
              userName: profile?.fullName ?? c.userName,
              userEmail: profile?.email ?? c.userEmail,
              userPicture: profile?.avatarUrl ?? c.userPicture,
            };
          })
        );
        if (ownerId && ownerId !== currentUserId) {
          const ownerProfile = await getLocalUserProfileById(ownerId);
          const ownerEntry: ListCollaborator = {
            id: `owner-${ownerId}`,
            listId,
            userId: ownerId,
            role: 'edit',
            invitedBy: ownerId,
            status: 'accepted',
            createdAt: '',
            updatedAt: '',
            userName: ownerProfile?.fullName ?? undefined,
            userEmail: ownerProfile?.email ?? undefined,
            isOwner: true,
          };
          return [ownerEntry, ...enriched];
        }
        return enriched;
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
      const userIds = new Set(mapped.map((c) => c.userId));
      if (ownerId && ownerId !== currentUserId) userIds.add(ownerId);

      let profileMap = new Map<string, { fullName?: string; email: string; avatarUrl?: string }>();
      if (userIds.size > 0) {
        const { data: profiles } = await supabase
          .from('user_profiles')
          .select('id, email, full_name, avatar_url')
          .in('id', Array.from(userIds));
        (profiles || []).forEach((p) => {
          const app = mapSupabaseProfileToApp(p as SupabaseUserProfileRow);
          profileMap.set(p.id, { fullName: app.fullName ?? undefined, email: app.email, avatarUrl: app.avatarUrl ?? undefined });
        });
        await saveLocalUserProfiles(Array.from(profileMap.entries()).map(([id, p]) => ({ id, email: p.email, fullName: p.fullName ?? null, avatarUrl: p.avatarUrl ?? null })));
      }
      const enriched = mapped.map((c) => {
        const profile = profileMap.get(c.userId);
        return {
          ...c,
          userName: profile?.fullName ?? undefined,
          userEmail: profile?.email ?? undefined,
          userPicture: profile?.avatarUrl ?? undefined,
        };
      });
      await replaceLocalListCollaboratorsForList(listId, enriched);

      if (ownerId && ownerId !== currentUserId) {
        const ownerProfile = profileMap.get(ownerId);
        const ownerEntry: ListCollaborator = {
          id: `owner-${ownerId}`,
          listId,
          userId: ownerId,
          role: 'edit',
          invitedBy: ownerId,
          status: 'accepted',
          createdAt: '',
          updatedAt: '',
          userName: ownerProfile?.fullName ?? undefined,
          userEmail: ownerProfile?.email ?? undefined,
          userPicture: ownerProfile?.avatarUrl ?? undefined,
          isOwner: true,
        };
        return [ownerEntry, ...enriched];
      }
      return enriched;
    },
    [isOnline, userRef]
  );

  const getUserInvites = useCallback(async (): Promise<ListCollaborator[]> => {
    const currentUserId = userRef.current?.id;
    if (!currentUserId) return [];

    if (!isOnline) {
      const local = await getLocalUserInvites(currentUserId);
      const enriched = await Promise.all(
        local.map(async (c) => {
          const profile = await getLocalUserProfileById(c.invitedBy);
          return {
            ...c,
            invitedByName: profile?.fullName ?? profile?.email ?? c.invitedByName,
          };
        })
      );
      return enriched;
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
    const inviterIds = Array.from(new Set(mapped.map((c) => c.invitedBy)));
    const listIds = Array.from(new Set(mapped.map((c) => c.listId)));

    let enriched = mapped;
    if (inviterIds.length > 0) {
      const { data: profiles } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, avatar_url')
        .in('id', inviterIds);
      const profileMap = new Map(
        (profiles || []).map((p) => [p.id, mapSupabaseProfileToApp(p as SupabaseUserProfileRow)])
      );
      enriched = mapped.map((c) => ({
        ...c,
        invitedByName: profileMap.get(c.invitedBy)?.fullName ?? profileMap.get(c.invitedBy)?.email ?? undefined,
      }));
      await saveLocalUserProfiles(Array.from(profileMap.values()));
    }

    if (listIds.length > 0) {
      const { data: listRows } = await supabase
        .from('lists')
        .select('id, name')
        .in('id', listIds);
      const listNameMap = new Map((listRows || []).map((l) => [l.id, l.name]));
      enriched = enriched.map((c) => ({
        ...c,
        listName: listNameMap.get(c.listId) ?? undefined,
      }));
    }

    await saveLocalListCollaborators(enriched);
    return enriched;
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
    leaveList,
    getListCollaborators,
    getUserInvites,
    getListRole,
    getProfileByEmail,
  };
};
