import { relativeTime, type Idea, type Member } from '@fairvoyage/shared';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';

export interface SharedBy {
  /** The member who shared it; undefined when FairVoyage created it (from a wish). */
  member?: Member;
  /** "Sarah", "You" or "FairVoyage · from Mia's wish". */
  name: string;
  /** "2h ago", "Nov 28". */
  when: string;
}

/** Who shared an idea and when, as the card and the sheet show it ("Sarah · 2h ago"). */
export function useSharedBy(idea: Idea): SharedBy {
  const { bundle, memberById, nameOf } = useTripContext();
  const { personaId } = usePersona();
  const when = relativeTime(idea.createdAt);
  if (idea.sharedBy === 'fairvoyage') {
    const message = idea.source.messageId ? bundle.messages.find((item) => item.id === idea.source.messageId) : undefined;
    const owner = message && message.authorId !== 'fairvoyage' && message.authorId !== 'system' ? nameOf(message.authorId) : undefined;
    const from = idea.source.kind === 'wish' ? (owner ? ` · from ${owner}'s wish` : ' · from a wish') : '';
    return { name: `FairVoyage${from}`, when };
  }
  const member = memberById(idea.sharedBy);
  return { member, name: idea.sharedBy === personaId ? 'You' : member?.name ?? nameOf(idea.sharedBy), when };
}

/** True when the AI sorted this idea (everything except a manual add made while AI was off). */
export function isAIOrganized(idea: Idea): boolean {
  return idea.source.kind !== 'manual' || idea.source.engine !== undefined;
}
