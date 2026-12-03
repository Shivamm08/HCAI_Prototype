// Demo AI extraction (SPEC 8.1): runs the wish and idea rules over one message and
// returns candidates with exact quotes. While a plan is up for a vote (or approved),
// a message that asks to change a day becomes a change request instead.

import { normalizeText } from '@fairvoyage/shared';
import type { ActivePlanContext, ChangeRequestCandidate, ExtractInput, ExtractResult, WishCandidate } from '../types';
import { attachmentIdeas, linkIdea, maskUrls, phraseIdea, placeIdeas, proposalIdea, routeIdeas, urlIdeas, type IdeaContext, type IdeaHit } from './ideaRules';
import { clausesOf, dayIn, escapeRegExp } from './text';
import {
  avoidWish,
  budgetWish,
  datesWish,
  destinationWish,
  dietWish,
  interestWish,
  mustDoWish,
  paceWish,
  proposalsOf,
  stayStyleWish,
  type WishHit,
} from './wishRules';

// ---------- change requests (SPEC 7.6 words) ----------

type Intent = NonNullable<ChangeRequestCandidate['intent']>;

const INTENTS: [Intent, RegExp][] = [
  ['move', /\b(?:move|swap|switch|another\s+day|different\s+day|reschedule)\b/i],
  ['drop', /\b(?:skip|drop|remove|cut|leave\s+out)\b/i],
  ['add', /\b(?:add|also\s+(?:do|see|visit|go\s+to)|fit\s+in)\b/i],
  ['ease', /\b(?:rushed|too\s+(?:much|many|busy|packed|long|full)|tired|tiring|slower|ease|a\s+lot\s+for\s+me|exhausting|hectic|lighter)\b/i],
];
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_NUMBER_RE = /\bday\s+\d{1,2}\b/i;
/** Words in plan items that say nothing about which day is meant. */
const GENERIC_ITEM_WORDS = new Set([
  'arrive',
  'arrival',
  'evening',
  'morning',
  'afternoon',
  'check',
  'fly',
  'home',
  'lunch',
  'dinner',
  'breakfast',
  'walk',
  'train',
  'hotel',
  'stay',
  'free',
  'time',
  'trip',
  'with',
  'from',
  'back',
  'early',
  'slow',
  'market',
]);

/** The words that say which day or item is meant: "Friday", "day 3", "Jun 18", "Nara". */
function planReference(text: string, plan: ActivePlanContext, needsDay: boolean): string | undefined {
  for (const day of WEEKDAYS) {
    const match = new RegExp(`\\b${day}\\b`, 'i').exec(text);
    if (match) return match[0];
  }
  const dayNumber = DAY_NUMBER_RE.exec(text);
  if (dayNumber) return dayNumber[0];
  const window = { from: plan.days[0]?.date ?? '2000-01-01', to: plan.days.at(-1)?.date ?? '2000-01-01' };
  const date = dayIn(text, window);
  if (date && !/^the\s/i.test(date.raw) && plan.days.some((day) => day.date === date.date)) return date.raw;
  if (needsDay) return undefined;
  for (const day of plan.days) {
    for (const item of day.items) {
      for (const word of item.split(/[^\p{L}]+/u).filter((part) => part.length >= 4 && !GENERIC_ITEM_WORDS.has(part.toLowerCase()))) {
        const match = new RegExp(`(?<![\\p{L}])${escapeRegExp(word)}(?![\\p{L}])`, 'iu').exec(text);
        if (match) return match[0];
      }
    }
  }
  return undefined;
}

/** "Friday with Nara and Fushimi Inari feels rushed for me" while v1 is up for a vote. */
export function detectChangeRequest(text: string, plan: ActivePlanContext | undefined): ChangeRequestCandidate | undefined {
  if (!plan || (plan.status !== 'voting' && plan.status !== 'approved')) return undefined;
  const intent = INTENTS.find(([, pattern]) => pattern.test(text));
  if (!intent) return undefined;
  // Adding something only changes the plan when a day is named; otherwise it is a new idea.
  const dayHint = planReference(text, plan, intent[0] === 'add');
  if (!dayHint) return undefined;
  const sentences = text.split(/(?<=[.!?])\s+/);
  const quote = (sentences.find((sentence) => intent[1].test(sentence)) ?? text).trim();
  return { quote, intent: intent[0], dayHint };
}

// ---------- extraction ----------

function sameTitle(a: IdeaHit, b: IdeaHit): boolean {
  return normalizeText(a.idea.title) === normalizeText(b.idea.title) || (!!a.idea.url && a.idea.url === b.idea.url);
}

function overlaps(a: IdeaHit, b: IdeaHit): boolean {
  return !!a.span && !!b.span && a.span[0] < b.span[1] && a.span[1] > b.span[0];
}

/** Wish and idea candidates for one message (deterministic; no network). */
export function extract(input: ExtractInput): ExtractResult {
  const { message, trip } = input;
  const empty: ExtractResult = { wishes: [], ideas: [], engine: 'rule' };
  if (message.authorId === 'fairvoyage' || message.authorId === 'system') return empty;
  const text = message.text ?? '';

  const changeRequest = detectChangeRequest(text, input.activePlan);
  if (changeRequest) return { ...empty, changeRequest };

  const ctx: IdeaContext = {
    text,
    masked: maskUrls(text),
    clauses: clausesOf(text),
    author: message.authorId,
    authorName: trip.members.find((member) => member.id === message.authorId)?.name ?? 'Someone',
    trip,
    usedMoney: new Set<number>(),
  };

  // Wishes first: a budget's amount must not be read as the price of an idea.
  const hits: WishHit[] = [];
  for (const rule of [budgetWish, datesWish, paceWish, dietWish, mustDoWish, avoidWish, destinationWish, interestWish]) {
    const hit = rule(ctx);
    if (hit) hits.push(hit);
  }

  const ideas: IdeaHit[] = [];
  const add = (hit: IdeaHit | undefined): void => {
    if (!hit || ideas.some((other) => sameTitle(other, hit) || overlaps(other, hit))) return;
    ideas.push(hit);
  };
  if (message.link) add(linkIdea(ctx, message.link));
  for (const hit of urlIdeas(ctx, message.link?.url)) add(hit);
  for (const hit of attachmentIdeas(message.attachments)) add(hit);
  const mustDo = hits.find((hit) => hit.wish.type === 'mustDo');
  if (mustDo?.idea) add(phraseIdea(ctx, mustDo.idea));
  for (const proposal of proposalsOf(ctx).filter((item) => item.kind === 'food')) add(proposalIdea(ctx, proposal));
  for (const hit of routeIdeas(ctx)) add(hit);
  for (const hit of placeIdeas(ctx, ideas)) add(hit);

  // "Found our Kyoto stay!" needs the stay the message links to.
  const stay = ideas.find((hit) => hit.idea.category === 'stay');
  const stayStyle = stayStyleWish(ctx, stay ? { title: `${stay.idea.title} ${message.link?.title ?? ''}`, ...(stay.idea.city ? { city: stay.idea.city } : {}) } : undefined);
  if (stayStyle) hits.push(stayStyle);

  const wishes: WishCandidate[] = hits.sort((a, b) => a.index - b.index).map((hit) => hit.wish);
  return { wishes, ideas: ideas.map((hit) => hit.idea), engine: 'rule' };
}

export async function extractFromMessage(input: ExtractInput): Promise<ExtractResult> {
  return extract(input);
}
