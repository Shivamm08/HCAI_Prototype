import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { Member, MemberId } from '@fairvoyage/shared';
import { useMembers } from '../api/hooks';
import { getPersonaId, setPersonaId, subscribePersona } from './personaStore';

export interface PersonaContextValue {
  /** Member id this tab is acting as ("alex" by default). */
  personaId: MemberId;
  /** The persona as a Member (undefined until /api/members has loaded). */
  persona: Member | undefined;
  /** Every member of the demo (seeded and created). */
  members: Member[];
  /** Switch persona: stored in fv.persona, and all data refetches for the new member. */
  setPersona: (id: MemberId) => void;
  /** Looks up any member by id. */
  memberById: (id: MemberId) => Member | undefined;
  /** True when `id` is the current persona. */
  isMe: (id: string | undefined) => boolean;
}

const PersonaContext = createContext<PersonaContextValue | null>(null);

export function PersonaProvider({ children }: { children: ReactNode }) {
  const personaId = useSyncExternalStore(subscribePersona, getPersonaId);
  const { data } = useMembers();
  const members = useMemo(() => data ?? [], [data]);

  const memberById = useCallback((id: MemberId) => members.find((member) => member.id === id), [members]);
  const isMe = useCallback((id: string | undefined) => id === personaId, [personaId]);

  const value = useMemo<PersonaContextValue>(
    () => ({
      personaId,
      persona: members.find((member) => member.id === personaId),
      members,
      setPersona: setPersonaId,
      memberById,
      isMe,
    }),
    [personaId, members, memberById, isMe],
  );

  return <PersonaContext.Provider value={value}>{children}</PersonaContext.Provider>;
}

/** The demo persona ("Viewing as"). */
export function usePersona(): PersonaContextValue {
  const value = useContext(PersonaContext);
  if (!value) throw new Error('usePersona must be used inside <PersonaProvider>.');
  return value;
}
