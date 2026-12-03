import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  MEMBER_COLOR_CYCLE,
  initialOf,
  normalizeText,
  slugify,
  type ActivityEvent,
  type Conflict,
  type ID,
  type Idea,
  type Member,
  type MemberColor,
  type MemberId,
  type Message,
  type PlanVersion,
  type Poll,
  type Profile,
  type ProfilePatch,
  type Trip,
  type Wish,
} from '@fairvoyage/shared';
import { badRequest, notFound } from './http';
import { buildSeed } from './seed';

// In-memory store for the whole demo. Getters return the live objects, so
// callers must copy before masking anything for a persona (see views.ts).
// Every mutator marks the store dirty; with DATA_DIR set, a debounced JSON
// snapshot is written.

export const STORE_SCHEMA_VERSION = 1;
const SNAPSHOT_FILE = 'fairvoyage-store.json';
const SAVE_DELAY_MS = 300;
/** Trip ids that would clash with fixed API paths (/trips/import, /trips/new). */
const RESERVED_TRIP_IDS = new Set(['import', 'new']);

/** Server-only poll record: blind votes never leave the server before the reveal. */
export interface StoredPoll extends Poll {
  votes: Record<MemberId, ID>;
}

export interface ReadMarker {
  at: string;
  messageId?: ID;
}

export interface TripState {
  trip: Trip;
  messages: Message[];
  wishes: Wish[];
  ideas: Idea[];
  conflicts: Conflict[];
  polls: StoredPoll[];
  plans: PlanVersion[];
  activity: ActivityEvent[];
  /** Per member: when they last looked at the trip (drives unread counts and the catch-up card). */
  readMarkers: Record<MemberId, ReadMarker>;
  lastSyncAt?: string;
  /** Members whose remembered profile wishes were already added to this trip. */
  profileWishesAddedFor: MemberId[];
  /** Dedupe keys of ideas someone deleted, so "Sync now" never brings them back. */
  deletedIdeaKeys: string[];
  /** Messages the organizer has already processed. */
  organizedMessageIds: ID[];
}

export interface StoreData {
  schemaVersion: number;
  members: Member[];
  profiles: Record<MemberId, Profile>;
  trips: Record<ID, TripState>;
}

export type NewMessage = Omit<Message, 'id' | 'tripId' | 'at'> & { id?: ID; at?: string };
export type NewWish = Omit<Wish, 'id' | 'tripId' | 'createdAt' | 'updatedAt'> & { id?: ID; createdAt?: string };
export type NewIdea = Omit<Idea, 'id' | 'tripId' | 'createdAt' | 'updatedAt'> & { id?: ID; createdAt?: string };
export type NewConflict = Omit<Conflict, 'tripId' | 'createdAt'> & { createdAt?: string };
export type NewPoll = Omit<StoredPoll, 'id' | 'tripId'> & { id?: ID };
export type NewPlan = Omit<PlanVersion, 'id' | 'tripId' | 'createdAt'> & { id?: ID; createdAt?: string };
export type NewActivity = Omit<ActivityEvent, 'id' | 'tripId' | 'at'> & { at?: string };

export interface NewTrip {
  id?: ID;
  name: string;
  destinations: string[];
  destinationUndecided: boolean;
  dateWindow: Trip['dateWindow'];
  currency: Trip['currency'];
  memberIds: MemberId[];
  createdBy: MemberId;
  source: Trip['source'];
}

export function defaultProfile(memberId: MemberId): Profile {
  return {
    memberId,
    stayStyles: [],
    pace: 'balanced',
    interests: [],
    diet: 'none',
    learnedFromTrips: 0,
    useInEveryTrip: true,
    permissions: { chat: true, calendar: true, bookingMaps: true, aiProcessing: true },
  };
}

function emptyTripState(trip: Trip): TripState {
  return {
    trip,
    messages: [],
    wishes: [],
    ideas: [],
    conflicts: [],
    polls: [],
    plans: [],
    activity: [],
    readMarkers: {},
    profileWishesAddedFor: [],
    deletedIdeaKeys: [],
    organizedMessageIds: [],
  };
}

function freshData(): StoreData {
  return { schemaVersion: STORE_SCHEMA_VERSION, ...buildSeed() };
}

const byTime = (a: { at: string }, b: { at: string }): number => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);

export class Store {
  private data?: StoreData;
  private dataDir?: string;
  private saveTimer?: NodeJS.Timeout;
  private clock: () => Date = () => new Date();

  private get state(): StoreData {
    this.data ??= freshData();
    return this.data;
  }

  // ---------- lifecycle ----------

  /** Loads the last snapshot from `dataDir` when there is one, otherwise the seed. */
  init(options: { dataDir?: string } = {}): 'snapshot' | 'seed' {
    this.dataDir = options.dataDir;
    const loaded = this.dataDir ? this.loadSnapshot(this.dataDir) : undefined;
    if (loaded) {
      this.data = loaded;
      return 'snapshot';
    }
    this.data = freshData();
    this.markDirty();
    return 'seed';
  }

  /** Back to the seeded demo (POST /api/admin/reset). */
  reset(): void {
    this.data = freshData();
    this.markDirty();
  }

  /** Replaces the clock (tests). */
  setClock(clock: () => Date): void {
    this.clock = clock;
  }

  now(): string {
    return this.clock().toISOString();
  }

  newId(prefix: string): ID {
    return `${prefix}-${randomUUID().slice(0, 8)}`;
  }

  /** A deep copy of everything (snapshots, debugging). */
  snapshot(): StoreData {
    return structuredClone(this.state);
  }

  /** Schedules a snapshot write when DATA_DIR is set. Call after mutating objects directly. */
  markDirty(): void {
    if (!this.dataDir) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
    this.saveTimer.unref();
  }

  /** Writes the snapshot now (also used on shutdown). */
  flush(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    if (!this.dataDir || !this.data) return;
    try {
      mkdirSync(this.dataDir, { recursive: true });
      const file = path.join(this.dataDir, SNAPSHOT_FILE);
      const temp = `${file}.tmp`;
      writeFileSync(temp, JSON.stringify(this.data));
      renameSync(temp, file);
    } catch (error) {
      console.error('[store] Could not save the snapshot:', error);
    }
  }

  private loadSnapshot(dir: string): StoreData | undefined {
    const file = path.join(dir, SNAPSHOT_FILE);
    if (!existsSync(file)) return undefined;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as StoreData;
      if (parsed.schemaVersion !== STORE_SCHEMA_VERSION) {
        console.warn('[store] Snapshot has an older format. Starting from the seed.');
        return undefined;
      }
      return parsed;
    } catch (error) {
      console.warn('[store] Ignoring an unreadable snapshot:', error);
      return undefined;
    }
  }

  // ---------- members and profiles ----------

  listMembers(): Member[] {
    return this.state.members;
  }

  getMember(id: MemberId): Member | undefined {
    return this.state.members.find((member) => member.id === id);
  }

  requireMember(id: MemberId): Member {
    const member = this.getMember(id);
    if (!member) throw notFound(`There is no member "${id}".`, 'member_not_found');
    return member;
  }

  findMemberByName(name: string): Member | undefined {
    const wanted = normalizeText(name);
    return this.state.members.find((member) => normalizeText(member.name) === wanted);
  }

  memberName(id: MemberId | 'fairvoyage' | 'system'): string {
    if (id === 'fairvoyage') return 'FairVoyage';
    if (id === 'system') return 'FairVoyage';
    return this.getMember(id)?.name ?? id;
  }

  /**
   * Creates a contact with a unique id, the next colour and a default profile.
   * `avoidColors` are the colours of the people they join a trip with, so that two
   * avatars in the same chat never share a colour while another one is free.
   */
  addMember(name: string, avoidColors: readonly MemberColor[] = []): Member {
    const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!clean) throw badRequest('A member needs a name.', 'invalid_name');
    const base = slugify(clean) || 'member';
    let id = base;
    // Member ids are keys of plain objects (votes, read markers, profiles), so a name such as
    // "Constructor" must not become an id that Object.prototype already has.
    const reserved = (candidate: string): boolean => candidate === 'fairvoyage' || candidate === 'system' || candidate in Object.prototype;
    for (let n = 2; this.getMember(id) || reserved(id); n += 1) id = `${base}-${n}`;
    const start = this.state.members.length % MEMBER_COLOR_CYCLE.length;
    const cycle = [...MEMBER_COLOR_CYCLE.slice(start), ...MEMBER_COLOR_CYCLE.slice(0, start)];
    const member: Member = {
      id,
      name: clean,
      initial: initialOf(clean) || '?',
      color: cycle.find((color) => !avoidColors.includes(color)) ?? cycle[0]!,
    };
    this.state.members.push(member);
    this.state.profiles[id] = defaultProfile(id);
    this.markDirty();
    return member;
  }

  getProfile(memberId: MemberId): Profile {
    this.requireMember(memberId);
    this.state.profiles[memberId] ??= defaultProfile(memberId);
    return this.state.profiles[memberId]!;
  }

  updateProfile(memberId: MemberId, patch: ProfilePatch): Profile {
    const current = this.getProfile(memberId);
    const { permissions, typicalBudget, ...rest } = patch;
    const next: Profile = {
      ...current,
      ...rest,
      memberId,
      permissions: { ...current.permissions, ...(permissions ?? {}) },
    };
    if (typicalBudget === null) delete next.typicalBudget;
    else if (typicalBudget !== undefined) next.typicalBudget = typicalBudget;
    this.state.profiles[memberId] = next;
    this.markDirty();
    return next;
  }

  // ---------- trips ----------

  listTripStates(): TripState[] {
    return Object.values(this.state.trips);
  }

  getTripState(tripId: ID): TripState | undefined {
    return this.state.trips[tripId];
  }

  requireTripState(tripId: ID): TripState {
    const state = this.getTripState(tripId);
    if (!state) throw notFound(`There is no trip "${tripId}".`, 'trip_not_found');
    return state;
  }

  getTrip(tripId: ID): Trip {
    return this.requireTripState(tripId).trip;
  }

  tripMembers(tripId: ID): Member[] {
    return this.getTrip(tripId)
      .memberIds.map((id) => this.getMember(id))
      .filter((member): member is Member => member !== undefined);
  }

  isTripMember(tripId: ID, memberId: MemberId): boolean {
    return this.getTripState(tripId)?.trip.memberIds.includes(memberId) ?? false;
  }

  /** Creates an empty trip with a readable, unique id ("iceland-road-trip"). */
  createTrip(input: NewTrip): TripState {
    const base = input.id ?? (slugify(input.name) || 'trip');
    let id = base;
    for (let n = 2; this.state.trips[id] || RESERVED_TRIP_IDS.has(id); n += 1) id = `${base}-${n}`;
    const now = this.now();
    const trip: Trip = {
      id,
      name: input.name,
      destinations: input.destinations,
      destinationUndecided: input.destinationUndecided,
      dateWindow: input.dateWindow,
      currency: input.currency,
      memberIds: [...new Set(input.memberIds)],
      createdBy: input.createdBy,
      createdAt: now,
      stage: 'gathering',
      lastActivityAt: now,
      source: input.source,
    };
    const state = emptyTripState(trip);
    this.state.trips[id] = state;
    this.markDirty();
    return state;
  }

  updateTrip(tripId: ID, patch: Partial<Omit<Trip, 'id'>>): Trip {
    const trip = this.getTrip(tripId);
    Object.assign(trip, patch);
    this.markDirty();
    return trip;
  }

  addTripMember(tripId: ID, memberId: MemberId): void {
    this.requireMember(memberId);
    const trip = this.getTrip(tripId);
    if (!trip.memberIds.includes(memberId)) trip.memberIds.push(memberId);
    this.markDirty();
  }

  private touchTrip(state: TripState, at: string): void {
    if (at > state.trip.lastActivityAt) state.trip.lastActivityAt = at;
  }

  // ---------- messages ----------

  listMessages(tripId: ID): Message[] {
    return this.requireTripState(tripId).messages;
  }

  getMessage(tripId: ID, messageId: ID): Message | undefined {
    return this.requireTripState(tripId).messages.find((message) => message.id === messageId);
  }

  requireMessage(tripId: ID, messageId: ID): Message {
    const message = this.getMessage(tripId, messageId);
    if (!message) throw notFound('That message does not exist.', 'message_not_found');
    return message;
  }

  /** Adds a message, keeping the list in time order. */
  addMessage(tripId: ID, input: NewMessage): Message {
    const state = this.requireTripState(tripId);
    const message: Message = { ...input, id: input.id ?? this.newId('msg'), tripId, at: input.at ?? this.now() };
    const last = state.messages[state.messages.length - 1];
    state.messages.push(message);
    if (last && message.at < last.at) state.messages.sort(byTime);
    this.touchTrip(state, message.at);
    this.markDirty();
    return message;
  }

  updateMessage(tripId: ID, messageId: ID, patch: Partial<Omit<Message, 'id' | 'tripId'>>): Message {
    const message = this.requireMessage(tripId, messageId);
    Object.assign(message, patch);
    this.markDirty();
    return message;
  }

  removeMessage(tripId: ID, messageId: ID): void {
    const state = this.requireTripState(tripId);
    state.messages = state.messages.filter((message) => message.id !== messageId);
    this.markDirty();
  }

  // ---------- wishes ----------

  listWishes(tripId: ID): Wish[] {
    return this.requireTripState(tripId).wishes;
  }

  getWish(tripId: ID, wishId: ID): Wish | undefined {
    return this.requireTripState(tripId).wishes.find((wish) => wish.id === wishId);
  }

  requireWish(tripId: ID, wishId: ID): Wish {
    const wish = this.getWish(tripId, wishId);
    if (!wish) throw notFound('That wish does not exist.', 'wish_not_found');
    return wish;
  }

  addWish(tripId: ID, input: NewWish): Wish {
    const state = this.requireTripState(tripId);
    const at = input.createdAt ?? this.now();
    const wish: Wish = { ...input, id: input.id ?? this.newId('wish'), tripId, createdAt: at, updatedAt: at };
    state.wishes.push(wish);
    this.markDirty();
    return wish;
  }

  updateWish(tripId: ID, wishId: ID, patch: Partial<Omit<Wish, 'id' | 'tripId' | 'createdAt'>>): Wish {
    const wish = this.requireWish(tripId, wishId);
    Object.assign(wish, patch, { updatedAt: this.now() });
    this.markDirty();
    return wish;
  }

  removeWish(tripId: ID, wishId: ID): void {
    const state = this.requireTripState(tripId);
    state.wishes = state.wishes.filter((wish) => wish.id !== wishId);
    this.markDirty();
  }

  // ---------- ideas ----------

  listIdeas(tripId: ID): Idea[] {
    return this.requireTripState(tripId).ideas;
  }

  getIdea(tripId: ID, ideaId: ID): Idea | undefined {
    return this.requireTripState(tripId).ideas.find((idea) => idea.id === ideaId);
  }

  requireIdea(tripId: ID, ideaId: ID): Idea {
    const idea = this.getIdea(tripId, ideaId);
    if (!idea) throw notFound('That idea does not exist.', 'idea_not_found');
    return idea;
  }

  addIdea(tripId: ID, input: NewIdea): Idea {
    const state = this.requireTripState(tripId);
    const at = input.createdAt ?? this.now();
    const idea: Idea = { ...input, id: input.id ?? this.newId('idea'), tripId, createdAt: at, updatedAt: at };
    state.ideas.push(idea);
    this.markDirty();
    return idea;
  }

  updateIdea(tripId: ID, ideaId: ID, patch: Partial<Omit<Idea, 'id' | 'tripId' | 'createdAt'>>): Idea {
    const idea = this.requireIdea(tripId, ideaId);
    Object.assign(idea, patch, { updatedAt: this.now() });
    this.markDirty();
    return idea;
  }

  /** Removes an idea and remembers its keys so the organizer will not recreate it. */
  removeIdea(tripId: ID, ideaId: ID, tombstoneKeys: string[] = []): void {
    const state = this.requireTripState(tripId);
    state.ideas = state.ideas.filter((idea) => idea.id !== ideaId);
    for (const key of tombstoneKeys) if (!state.deletedIdeaKeys.includes(key)) state.deletedIdeaKeys.push(key);
    this.markDirty();
  }

  // ---------- conflicts ----------

  listConflicts(tripId: ID): Conflict[] {
    return this.requireTripState(tripId).conflicts;
  }

  getConflict(tripId: ID, conflictId: ID): Conflict | undefined {
    return this.requireTripState(tripId).conflicts.find((item) => item.id === conflictId);
  }

  requireConflict(tripId: ID, conflictId: ID): Conflict {
    const found = this.getConflict(tripId, conflictId);
    if (!found) throw notFound('That conflict does not exist.', 'conflict_not_found');
    return found;
  }

  addConflict(tripId: ID, input: NewConflict): Conflict {
    const state = this.requireTripState(tripId);
    const created: Conflict = { ...input, tripId, createdAt: input.createdAt ?? this.now() };
    state.conflicts.push(created);
    this.markDirty();
    return created;
  }

  updateConflict(tripId: ID, conflictId: ID, patch: Partial<Omit<Conflict, 'id' | 'tripId'>>): Conflict {
    const found = this.requireConflict(tripId, conflictId);
    Object.assign(found, patch);
    this.markDirty();
    return found;
  }

  removeConflict(tripId: ID, conflictId: ID): void {
    const state = this.requireTripState(tripId);
    state.conflicts = state.conflicts.filter((item) => item.id !== conflictId);
    this.markDirty();
  }

  // ---------- polls ----------

  listPolls(tripId: ID): StoredPoll[] {
    return this.requireTripState(tripId).polls;
  }

  getPoll(tripId: ID, pollId: ID): StoredPoll | undefined {
    return this.requireTripState(tripId).polls.find((poll) => poll.id === pollId);
  }

  requirePoll(tripId: ID, pollId: ID): StoredPoll {
    const poll = this.getPoll(tripId, pollId);
    if (!poll) throw notFound('That vote does not exist.', 'poll_not_found');
    return poll;
  }

  addPoll(tripId: ID, input: NewPoll): StoredPoll {
    const state = this.requireTripState(tripId);
    const poll: StoredPoll = { ...input, id: input.id ?? this.newId('poll'), tripId };
    state.polls.push(poll);
    this.markDirty();
    return poll;
  }

  updatePoll(tripId: ID, pollId: ID, patch: Partial<Omit<StoredPoll, 'id' | 'tripId'>>): StoredPoll {
    const poll = this.requirePoll(tripId, pollId);
    Object.assign(poll, patch);
    this.markDirty();
    return poll;
  }

  // ---------- plan versions ----------

  /** All versions, oldest first. */
  listPlans(tripId: ID): PlanVersion[] {
    return [...this.requireTripState(tripId).plans].sort((a, b) => a.version - b.version);
  }

  getPlan(tripId: ID, version: number): PlanVersion | undefined {
    return this.requireTripState(tripId).plans.find((plan) => plan.version === version);
  }

  requirePlan(tripId: ID, version: number): PlanVersion {
    const plan = this.getPlan(tripId, version);
    if (!plan) throw notFound(`There is no plan v${version}.`, 'plan_not_found');
    return plan;
  }

  latestPlan(tripId: ID): PlanVersion | undefined {
    const plans = this.listPlans(tripId);
    return plans[plans.length - 1];
  }

  nextPlanVersion(tripId: ID): number {
    return (this.latestPlan(tripId)?.version ?? 0) + 1;
  }

  addPlan(tripId: ID, input: NewPlan): PlanVersion {
    const state = this.requireTripState(tripId);
    const plan: PlanVersion = {
      ...input,
      id: input.id ?? `${tripId}-plan-v${input.version}`,
      tripId,
      createdAt: input.createdAt ?? this.now(),
    };
    state.plans.push(plan);
    this.markDirty();
    return plan;
  }

  updatePlan(tripId: ID, version: number, patch: Partial<Omit<PlanVersion, 'id' | 'tripId' | 'version'>>): PlanVersion {
    const plan = this.requirePlan(tripId, version);
    Object.assign(plan, patch);
    this.markDirty();
    return plan;
  }

  // ---------- activity log ----------

  recordActivity(tripId: ID, input: NewActivity): ActivityEvent {
    const state = this.requireTripState(tripId);
    const event: ActivityEvent = { ...input, id: this.newId('evt'), tripId, at: input.at ?? this.now() };
    state.activity.push(event);
    this.touchTrip(state, event.at);
    this.markDirty();
    return event;
  }

  /** Events after `since` (all when omitted), oldest first. */
  listActivity(tripId: ID, since?: string): ActivityEvent[] {
    const events = this.requireTripState(tripId).activity;
    return since ? events.filter((event) => event.at > since) : events;
  }

  // ---------- read markers ----------

  getReadMarker(tripId: ID, memberId: MemberId): ReadMarker | undefined {
    return this.requireTripState(tripId).readMarkers[memberId];
  }

  setReadMarker(tripId: ID, memberId: MemberId, marker: ReadMarker): void {
    this.requireTripState(tripId).readMarkers[memberId] = marker;
    this.markDirty();
  }

  /** Marks everything up to now (and the latest message) as read. */
  markRead(tripId: ID, memberId: MemberId): ReadMarker {
    const state = this.requireTripState(tripId);
    const last = state.messages[state.messages.length - 1];
    const now = this.now();
    const marker: ReadMarker = { at: last && last.at > now ? last.at : now, messageId: last?.id };
    state.readMarkers[memberId] = marker;
    this.markDirty();
    return marker;
  }

  // ---------- organizer bookkeeping ----------

  isOrganized(tripId: ID, messageId: ID): boolean {
    return this.requireTripState(tripId).organizedMessageIds.includes(messageId);
  }

  markOrganized(tripId: ID, messageId: ID): void {
    const state = this.requireTripState(tripId);
    if (!state.organizedMessageIds.includes(messageId)) state.organizedMessageIds.push(messageId);
    this.markDirty();
  }

  setLastSyncAt(tripId: ID, at: string): void {
    this.requireTripState(tripId).lastSyncAt = at;
    this.markDirty();
  }
}

/** The single store instance used by the server. */
export const store = new Store();
