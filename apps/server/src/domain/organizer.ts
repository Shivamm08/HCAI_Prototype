// See SPEC 7.1
import {
  weekdayShort,
  type Conflict,
  type ID,
  type Message,
  type MessageChip,
  type MessageOrganizerState,
  type PlanVersion,
  type SourceRef,
  type SyncResult,
} from '@fairvoyage/shared';
import { AI_TIMEOUT_MS, activePlanContextOf, activePlanOf, demoAI, getAI, tripContextOf } from '../ai';
import { guardExtraction } from '../ai/guard';
import type { Engine, ExtractInput, ExtractResult } from '../ai/types';
import { HttpError } from '../http';
import { broadcast } from '../realtime';
import { store } from '../store';
import { announceConflicts, postAIMessage, recordActivity } from './activity';
import { announceNextVersion, draftNextVersion } from './changeRequest';
import { recheck } from './conflicts';
import { upsertIdeaFromCandidate } from './ideas';
import { ensureProfileWishes, upsertWishFromCandidate } from './wishes';

// The organizer pipeline (SPEC 7.1), run for every new message, for "Sync now"
// (all messages) and after an import:
//
//   extract → guard → wishes → ideas → change request → conflicts → activity → one broadcast
//
// Work for one trip runs one task at a time, so messages sent at the same moment
// never race each other. A message's `organizer` field tells the chat what happened:
// 'reading' while queued or running, then 'done', 'ai-off' or 'failed'.

export interface OrganizeOutcome {
  messageId: ID;
  /** 'skipped' for system and AI messages, which are never read. */
  status: MessageOrganizerState | 'skipped';
  newWishIds: ID[];
  newIdeaIds: ID[];
  newConflictIds: ID[];
  /** Set when a change request produced a new plan version. */
  draftedVersion?: number;
  engine: Engine;
  /** True when the AI provider failed or took too long and the demo rules answered instead. */
  usedFallback: boolean;
}

export interface BatchOutcome {
  wishes: number;
  ideas: number;
  conflicts: number;
}

// ---------- queue ----------

const queues = new Map<ID, Promise<unknown>>();

function enqueue<T>(tripId: ID, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(tripId) ?? Promise.resolve();
  const run = previous.then(task, task);
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  queues.set(tripId, settled);
  void settled.then(() => {
    if (queues.get(tripId) === settled) queues.delete(tripId);
  });
  return run;
}

/** Resolves when no organizer work is pending (tests, demo actions and reset use this). */
export async function organizerIdle(): Promise<void> {
  while (queues.size > 0) await Promise.all([...queues.values()]);
}

// ---------- helpers ----------

/** Chat messages written by people. FairVoyage's own messages and system lines are never read. */
function isPersonMessage(message: Message): boolean {
  return message.kind === 'text' && message.authorId !== 'fairvoyage' && message.authorId !== 'system';
}

/**
 * Members can keep FairVoyage out of their messages in Profile → Data permissions
 * (AI processing or group chat off). AI_MODE=off turns it off for everyone.
 */
function aiAllowedFor(authorId: Message['authorId']): boolean {
  if (!store.getMember(authorId) || getAI().mode === 'off') return false;
  const { permissions } = store.getProfile(authorId);
  return permissions.aiProcessing && permissions.chat;
}

function setStatus(tripId: ID, message: Message, status: MessageOrganizerState): void {
  if (message.organizer !== status) store.updateMessage(tripId, message.id, { organizer: status });
}

function emptyOutcome(messageId: ID): OrganizeOutcome {
  return { messageId, status: 'skipped', newWishIds: [], newIdeaIds: [], newConflictIds: [], engine: 'rule', usedFallback: false };
}

/**
 * Live providers from getAI() already fall back to the demo rules after AI_TIMEOUT_MS.
 * This outer limit is a second safety net (a provider without that wrapper, or a
 * fallback that hangs), so it waits a little longer than the inner one.
 */
const EXTRACT_LIMIT_MS = AI_TIMEOUT_MS + 1000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Step 1 with the SPEC 7.1 safety net: when a live provider fails or takes longer
 * than 8 s, the demo rules answer instead and the result is recorded as engine 'rule'
 * (the chip sheet then says "Basic mode used").
 */
async function extract(input: ExtractInput): Promise<{ result: ExtractResult; usedFallback: boolean }> {
  const provider = getAI();
  if (provider.mode === 'demo' || provider.mode === 'off') {
    return { result: await provider.extractFromMessage(input), usedFallback: false };
  }
  try {
    const result = await withTimeout(provider.extractFromMessage(input), EXTRACT_LIMIT_MS);
    // The AI layer's own fallback also answers with engine 'rule'.
    return { result, usedFallback: result.engine === 'rule' };
  } catch (error) {
    console.warn(`[organizer] AI extraction failed (${(error as Error).message}). Using the demo rules.`);
    const result = await demoAI().extractFromMessage(input);
    return { result: { ...result, engine: 'rule' }, usedFallback: true };
  }
}

/** "Change request · Fri": the day the new version eases (or drops something from). */
function changeChipLabel(next: PlanVersion): string {
  const target = next.days.find((day) => day.change === 'Eased' || day.change === 'Dropped') ?? next.days.find((day) => day.change);
  return target ? `Change request · ${weekdayShort(target.date)}` : 'Change request';
}

/**
 * Step 5: a change request on a shared or approved plan becomes the next draft version,
 * announced in the chat with a "Review vN" action (SPEC 3.7 and 7.6).
 */
function handOffChangeRequest(tripId: ID, plan: PlanVersion, message: Message): PlanVersion | undefined {
  const request = { by: message.authorId, text: message.text, messageId: message.id };
  try {
    const next = draftNextVersion(tripId, plan, request);
    announceNextVersion(tripId, plan, next, request);
    return next;
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    // An unclear or impossible request still gets an answer in the chat, with a way forward.
    postAIMessage(tripId, `${store.memberName(message.authorId)} asked for a change to v${plan.version}, but I couldn't draft one. ${error.message}`, {
      label: `Open v${plan.version}`,
      to: `/trips/${tripId}/plan`,
    });
    return undefined;
  }
}

/** Remembered profile wishes are added once per trip (SPEC 7.1 step 3); they still need confirming. */
function addRememberedWishes(tripId: ID): number {
  const added = ensureProfileWishes(tripId);
  for (const wish of added) {
    recordActivity(tripId, 'wish', `Remembered from ${store.memberName(wish.memberId)}'s profile: ${wish.label}`, {
      refId: wish.id,
      actorId: 'fairvoyage',
    });
  }
  return added.length;
}

// ---------- one message ----------

/**
 * Steps 1-5 for one message. Never throws for problems with the message itself:
 * those end as status 'failed', so one bad message cannot stop a batch.
 */
async function organizeOne(tripId: ID, messageId: ID): Promise<OrganizeOutcome> {
  const outcome = emptyOutcome(messageId);
  const state = store.getTripState(tripId);
  const message = state?.messages.find((item) => item.id === messageId);
  if (!state || !message || !isPersonMessage(message)) return outcome;

  const firstTime = !store.isOrganized(tripId, messageId);
  store.markOrganized(tripId, messageId);

  if (!aiAllowedFor(message.authorId)) {
    // Not read. A message that was read while AI was still on keeps its chips.
    if (firstTime || (message.organizer !== undefined && message.organizer !== 'done')) setStatus(tripId, message, 'ai-off');
    outcome.status = 'ai-off';
    return outcome;
  }
  // Wishes from a message that was fully read before are not captured again: if one is
  // missing now, its owner dismissed or deleted it, and "Sync now" must respect that.
  const readBefore = !firstTime && (message.organizer === undefined || message.organizer === 'done');

  try {
    const { result: raw, usedFallback } = await extract({
      message: { id: message.id, authorId: message.authorId, text: message.text, at: message.at, link: message.link, attachments: message.attachments },
      trip: tripContextOf(state),
      activePlan: activePlanContextOf(state),
    });
    const result = guardExtraction(raw, message);
    outcome.engine = result.engine;
    outcome.usedFallback = usedFallback;

    const sourceKind: SourceRef['kind'] = message.source === 'import' ? 'import' : 'chat';
    const author = store.memberName(message.authorId);
    // A wish and an idea may share a label ("Sushi lunch at Tsukiji"): both chips stay,
    // and the chat tells them apart by icon.
    const chips: MessageChip[] = [...(message.chips ?? [])];
    const addChip = (chip: MessageChip): void => {
      if (!chips.some((item) => item.kind === chip.kind && item.refId === chip.refId)) chips.push(chip);
    };

    // Step 3: wishes start as "Suggested from chat" until their owner confirms them.
    for (const candidate of readBefore ? [] : result.wishes) {
      const upserted = upsertWishFromCandidate(tripId, candidate, { messageId, engine: result.engine, at: message.at, sourceKind });
      if (!upserted?.created) continue;
      const { wish } = upserted;
      outcome.newWishIds.push(wish.id);
      addChip({ kind: 'wish', refId: wish.id, label: candidate.chipLabel ?? wish.label });
      recordActivity(tripId, 'wish', `Wish noted for ${store.memberName(wish.memberId)}: ${wish.label}`, {
        refId: wish.id,
        actorId: 'fairvoyage',
        at: message.at,
      });
    }

    // Step 4: ideas, deduped by link or title; deleted ones never come back.
    for (const candidate of result.ideas) {
      const upserted = upsertIdeaFromCandidate(tripId, candidate, { messageId, sharedBy: message.authorId, engine: result.engine, at: message.at, sourceKind });
      if (!upserted?.created) continue;
      const { idea } = upserted;
      outcome.newIdeaIds.push(idea.id);
      addChip({ kind: 'idea', refId: idea.id, label: idea.readable ? idea.title : 'Screenshot to check' });
      recordActivity(tripId, 'idea', idea.readable ? `${author} shared ${idea.title}` : `${author} shared ${idea.title}, which FairVoyage couldn't read`, {
        refId: idea.id,
        actorId: message.authorId,
        at: message.at,
      });
    }

    // Step 5: only the first time a message is read, so a re-sync never drafts again.
    const plan = activePlanOf(state);
    if (result.changeRequest && plan && firstTime) {
      const next = handOffChangeRequest(tripId, plan, message);
      if (next) {
        outcome.draftedVersion = next.version;
        addChip({ kind: 'plan', refId: next.id, label: changeChipLabel(next) });
      }
    }

    if (chips.length !== (message.chips?.length ?? 0)) store.updateMessage(tripId, messageId, { chips });
    setStatus(tripId, message, 'done');
    outcome.status = 'done';
  } catch (error) {
    console.error(`[organizer] Could not organize message ${messageId}:`, error);
    setStatus(tripId, message, 'failed');
    outcome.status = 'failed';
  }
  return outcome;
}

/** Steps 6-7: re-detect conflicts (new ones get their first suggestions) and tell the chat. */
async function afterOrganizing(tripId: ID): Promise<ID[]> {
  let created: Conflict[] = [];
  try {
    created = (await recheck(tripId)).created;
  } catch (error) {
    console.error('[organizer] Could not re-check conflicts:', error);
  }
  announceConflicts(tripId, created);
  store.setLastSyncAt(tripId, store.now());
  return created.map((item) => item.id);
}

/** Shows "FairVoyage is reading…" (or "AI is off") on a message right away, before the queue gets to it. */
function markQueued(tripId: ID, messageId: ID): void {
  const message = store.getTripState(tripId)?.messages.find((item) => item.id === messageId);
  if (!message || !isPersonMessage(message)) return;
  setStatus(tripId, message, aiAllowedFor(message.authorId) ? 'reading' : 'ai-off');
}

// ---------- public API ----------

/**
 * Runs the pipeline for one new message, then broadcasts "organized" once.
 * The message is marked 'reading' (or 'ai-off') synchronously, so the response to
 * POST /messages already carries that state.
 */
export function processMessage(tripId: ID, messageId: ID, options: { broadcast?: boolean } = {}): Promise<OrganizeOutcome> {
  markQueued(tripId, messageId);
  return enqueue(tripId, async () => {
    // The trip may be gone (demo reset) by the time the queue gets here.
    if (!store.getTripState(tripId)) return emptyOutcome(messageId);
    addRememberedWishes(tripId);
    const outcome = await organizeOne(tripId, messageId);
    outcome.newConflictIds = await afterOrganizing(tripId);
    if (options.broadcast !== false) broadcast(tripId, 'organized');
    return outcome;
  });
}

/** Organizes many messages in one batch (imports, "Sync now") with a single broadcast at the end. */
export function organizeMessages(tripId: ID, messageIds: readonly ID[], options: { broadcast?: boolean } = {}): Promise<BatchOutcome> {
  return enqueue(tripId, async () => {
    if (!store.getTripState(tripId)) return { wishes: 0, ideas: 0, conflicts: 0 };
    let wishes = addRememberedWishes(tripId);
    let ideas = 0;
    for (const messageId of messageIds) {
      const outcome = await organizeOne(tripId, messageId);
      wishes += outcome.newWishIds.length;
      ideas += outcome.newIdeaIds.length;
    }
    const conflicts = (await afterOrganizing(tripId)).length;
    if (options.broadcast !== false) broadcast(tripId, 'organized');
    return { wishes, ideas, conflicts };
  });
}

/** "Sync now": re-runs the organizer over every message of the trip. Idempotent. */
export async function syncAll(tripId: ID): Promise<SyncResult> {
  const ids = store.listMessages(tripId).map((message) => message.id);
  const outcome = await organizeMessages(tripId, ids);
  return {
    newIdeas: outcome.ideas,
    newWishes: outcome.wishes,
    newConflicts: outcome.conflicts,
    lastSyncAt: store.getTripState(tripId)?.lastSyncAt ?? store.now(),
  };
}

/** The name the scaffold used for syncAll. */
export const syncTrip = syncAll;
