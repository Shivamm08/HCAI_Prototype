// A vote in four states (SPEC 3.6): blind vote, revealed, tie with the AI tie-breaker, decided.
import { useState } from 'react';
import { ArrowLeft, Check, CircleCheck, Clock, EyeOff, Lightbulb, MapPin, Vote } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { listNames, type Member, type MemberId, type PollView } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { AIBadge, Avatar, AvatarStack, Button, ButtonLink, Chip, EmptyState, Notice, PageHeader, TopBar, cx, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useTripContext } from '../../shell/TripRoot';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { usePersona } from '../../state/persona';
import { useDraftPlan } from './AllSorted';
import { decidedLabel, ideasForOption, majorityOf, pickedByLine, pickers, pollStatusLine, scoreLine, voteCounts, votesLabel } from './decideModel';
import { SuggestionCard } from './SuggestionCard';
import styles from './Decide.module.css';

export function PollPage() {
  const { pollId = '' } = useParams();
  const { tripId, bundle, trip, members, nameOf } = useTripContext();
  const { personaId } = usePersona();
  const toast = useToast();
  const poll = bundle.polls.find((candidate) => candidate.id === pollId);
  useDocumentTitle(poll?.question, trip.name);
  // "Back to options" during a tie: show the options again so anyone can change their vote.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const draft = useDraftPlan(tripId);

  const refetch = [apiPaths.trip(tripId)];
  const fail = (error: { message: string }) => toast.error(error.message);
  const vote = useMutation((optionId: string | null) => api.vote(tripId, pollId, optionId), { refetch, onError: fail });
  const pick = useMutation((suggestionId: string | null) => api.pickCompromise(tripId, pollId, suggestionId), { refetch, onError: fail });

  const back = `${paths.decide(tripId)}?section=votes`;
  if (!poll) {
    return (
      <Screen header={<TopBar back={back} backAriaLabel="Back to Decide" />}>
        <EmptyState
          icon={<Vote aria-hidden />}
          tone="neutral"
          title="This vote is gone"
          action={
            <ButtonLink to={back} variant="primary">
              Back to Decide
            </ButtonLink>
          }
        >
          It may have been removed when the demo was reset.
        </EmptyState>
      </Screen>
    );
  }

  const current = poll;
  const busy = vote.pending || pick.pending;

  async function castVote(optionId: string | null) {
    const previous = current.myVote ?? null;
    if (optionId === previous) return;
    const result = await vote.mutate(optionId);
    if (!result) return;
    const message =
      result.status === 'decided'
        ? `Decided: ${decidedLabel(result) ?? 'done'}`
        : result.status === 'tied'
          ? `It's a tie, ${scoreLine(result)}`
          : optionId === null
            ? 'Vote taken back'
            : previous
              ? 'Vote changed'
              : 'Vote saved';
    if (result.status !== 'tied') setOptionsOpen(false);
    toast.undo(message, () => void vote.mutate(previous));
  }

  async function choose(suggestionId: string | null) {
    const previous = current.tieBreaker?.picks[personaId] ?? null;
    const result = await pick.mutate(suggestionId);
    if (!result) return;
    const message = result.status === 'decided' ? `Decided: ${decidedLabel(result) ?? 'done'}` : suggestionId === null ? 'Pick taken back' : 'Pick saved';
    toast.undo(message, () => void pick.mutate(previous));
  }

  const decided = poll.status === 'decided';
  const tied = poll.status === 'tied';
  const showOptions = poll.status === 'open' || (tied && (optionsOpen || !poll.tieBreaker?.suggestions.length));
  const setsDestinations = poll.topic !== 'other';
  const hasPlan = bundle.plans.length > 0;
  const starter = poll.createdBy === personaId ? 'you' : nameOf(poll.createdBy);

  const footer = decided ? (
    hasPlan ? (
      <ButtonLink to={paths.plan(tripId)} size="lg" block>
        Open plan
      </ButtonLink>
    ) : setsDestinations && !trip.destinationUndecided ? (
      <Button size="lg" block loading={draft.pending} onClick={() => void draft.mutate()}>
        Draft plan v1
      </Button>
    ) : (
      <ButtonLink to={back} size="lg" block variant="secondary">
        Back to Decide
      </ButtonLink>
    )
  ) : undefined;

  return (
    <Screen header={<TopBar back={back} backAriaLabel="Back to Decide" />} footer={footer}>
      <PageHeader
        eyebrow={`${poll.blind ? 'Blind vote' : 'Open vote'} · started by ${starter}`}
        title={poll.question}
        sub={<span aria-live="polite">{pollStatusLine(poll, members.length, true)}</span>}
      />

      {decided ? <DecidedBanner poll={poll} destinations={setsDestinations ? trip.destinations : []} /> : null}

      {poll.status === 'open' && poll.blind && !poll.results ? (
        <Notice tone="neutral" icon={<EyeOff aria-hidden />}>
          Votes stay hidden until everyone has voted. You can change or take back your vote until then.
        </Notice>
      ) : null}

      {tied && optionsOpen ? (
        <Notice tone="info" action={<Button size="sm" variant="secondary" icon={<ArrowLeft aria-hidden />} onClick={() => setOptionsOpen(false)}>Compromises</Button>}>
          Changing your vote can settle the tie.
        </Notice>
      ) : null}

      {showOptions ? (
        <section className={styles.stack} aria-labelledby="poll-options">
          <h2 id="poll-options" className="fv-sr-only">
            Options
          </h2>
          {poll.options.map((option) => {
            const mine = poll.myVote === option.id;
            const related = ideasForOption(option, bundle.ideas);
            return (
              <div key={option.id} className={cx(styles.option, mine && styles.optionMine)}>
                <button type="button" className={styles.optionButton} aria-pressed={mine} disabled={busy} onClick={() => void castVote(option.id)}>
                  <span className={cx(styles.radio, mine && styles.radioOn)} aria-hidden>
                    {mine ? <Check /> : null}
                  </span>
                  <span className={styles.optionText}>
                    <span className={styles.optionLabel}>{option.label}</span>
                    {option.description ? <span className={styles.optionDescription}>{option.description}</span> : null}
                  </span>
                  {mine ? (
                    <Chip size="sm" variant="primary">
                      Your vote
                    </Chip>
                  ) : null}
                </button>
                {related.length > 0 ? (
                  <div className={styles.optionIdeas}>
                    {related.map((idea) => (
                      <Link key={idea.id} to={`${paths.ideas(tripId)}?idea=${encodeURIComponent(idea.id)}`} className={styles.ideaLink}>
                        <Lightbulb aria-hidden />
                        {idea.title}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
          {poll.myVote && poll.status === 'open' ? (
            <Button variant="ghost" disabled={busy} onClick={() => void castVote(null)}>
              Take back my vote
            </Button>
          ) : null}
        </section>
      ) : null}

      {poll.results ? <Results poll={poll} members={members} /> : null}

      {poll.status === 'open' ? <VoterList poll={poll} members={members} meId={personaId} /> : null}

      {tied && !optionsOpen ? (
        <TieBreaker
          poll={poll}
          members={members}
          meId={personaId}
          nameOf={nameOf}
          busy={busy}
          onPick={(id) => void choose(id)}
          onBack={() => setOptionsOpen(true)}
        />
      ) : null}

      {decided ? <DecidedCompromise poll={poll} members={members} meId={personaId} nameOf={nameOf} /> : null}
    </Screen>
  );
}


interface PeopleProps {
  poll: PollView;
  members: Member[];
  meId: MemberId;
  nameOf: (id: MemberId) => string;
}

function membersOf(ids: readonly MemberId[], members: Member[]): Member[] {
  return ids.map((id) => members.find((member) => member.id === id)).filter((member): member is Member => member !== undefined);
}

interface TieBreakerProps extends PeopleProps {
  busy: boolean;
  onPick: (suggestionId: string | null) => void;
  onBack: () => void;
}

/** "It's a tie, 2–2." and the AI's compromise cards for a quick, open second round. */
function TieBreaker({ poll, members, meId, nameOf, busy, onPick, onBack }: TieBreakerProps) {
  const suggestions = poll.tieBreaker?.suggestions ?? [];
  const picks = pickers(poll);
  const needed = majorityOf(members.length);
  const myPick = poll.tieBreaker?.picks[meId];
  if (suggestions.length === 0) {
    return (
      <Notice tone="warning" title={`It's a tie, ${scoreLine(poll)}.`}>
        Talk it over in the chat, then change a vote to settle it.
      </Notice>
    );
  }
  return (
    <section className={styles.stack} aria-labelledby="tie-title">
      <div className={styles.tieHead}>
        <h2 id="tie-title" className={styles.tieTitle}>
          It's a tie, {scoreLine(poll)}.
        </h2>
        <p className={styles.tieSub}>
          <AIBadge /> FairVoyage suggests {suggestions.length} compromises. Pick the one you can live with: {needed} of {members.length} picks decide.
        </p>
      </div>
      {suggestions.map((suggestion, index) => {
        const chosenBy = picks.get(suggestion.id) ?? [];
        const mine = myPick === suggestion.id;
        const titleId = `compromise-${suggestion.id}`;
        return (
          <SuggestionCard
            key={suggestion.id}
            suggestion={suggestion}
            members={members}
            focusIds={members.map((member) => member.id)}
            meId={meId}
            nameOf={nameOf}
            variant="compromise"
            titleAs="h3"
            titleId={titleId}
            selected={mine}
            header={
              <div className={styles.cardHead}>
                <span className={styles.cardCount}>Compromise {index + 1}</span>
              </div>
            }
          >
            <div className={styles.pickRow}>
              <span className={styles.pickers}>
                {chosenBy.length > 0 ? <AvatarStack members={membersOf(chosenBy, members)} size={24} /> : null}
                <span className="fv-meta">{pickedByLine(chosenBy, nameOf, meId)}</span>
              </span>
              <Button
                size="sm"
                variant={mine ? 'primary' : 'secondary'}
                icon={mine ? <Check aria-hidden /> : undefined}
                aria-pressed={mine}
                aria-describedby={titleId}
                disabled={busy}
                onClick={() => onPick(mine ? null : suggestion.id)}
              >
                {mine ? 'Your pick' : 'Pick this'}
              </Button>
            </div>
          </SuggestionCard>
        );
      })}
      {myPick ? <p className={styles.centerNote}>Tap “Your pick” again to take it back.</p> : null}
      <Button variant="ghost" icon={<ArrowLeft aria-hidden />} onClick={onBack}>
        Back to options
      </Button>
    </section>
  );
}

/** The compromise the group picked, once the tie-breaker decided the vote. */
function DecidedCompromise({ poll, members, meId, nameOf }: PeopleProps) {
  const suggestion = poll.tieBreaker?.suggestions.find((item) => item.id === poll.decidedSuggestionId);
  if (!suggestion) return null;
  const chosenBy = pickers(poll).get(suggestion.id) ?? [];
  return (
    <SuggestionCard
      suggestion={suggestion}
      members={members}
      focusIds={members.map((member) => member.id)}
      meId={meId}
      nameOf={nameOf}
      variant="compromise"
      selected
      header={
        <div className={styles.cardHead}>
          <Chip size="sm" variant="green" icon={<CircleCheck aria-hidden />}>
            The group picked this ({chosenBy.length} of {members.length})
          </Chip>
        </div>
      }
    />
  );
}

function DecidedBanner({ poll, destinations }: { poll: PollView; destinations: string[] }) {
  const label = decidedLabel(poll) ?? 'Decided';
  return (
    <div className={styles.decided} role="status">
      <Chip size="lg" variant="green" icon={<CircleCheck aria-hidden />}>
        {label}
      </Chip>
      {destinations.length > 0 ? (
        <p className={styles.decidedTrip}>
          <MapPin aria-hidden />
          The trip is now {listNames(destinations)}.
        </p>
      ) : null}
    </div>
  );
}

/** A bar per option with the voters' avatars (only once votes are revealed). */
function Results({ poll, members }: { poll: PollView; members: Member[] }) {
  const counts = voteCounts(poll);
  const top = Math.max(0, ...[...counts.values()].map((voters) => voters.length));
  const byId = new Map(members.map((member) => [member.id, member]));
  return (
    <section className={styles.results} aria-labelledby="poll-results">
      <h2 id="poll-results" className={styles.resultsTitle}>
        {poll.status === 'open' ? 'Votes so far' : 'Results'}
      </h2>
      <ul className={styles.resultList}>
        {poll.options.map((option) => {
          const voters = counts.get(option.id) ?? [];
          const winner = poll.status === 'decided' ? poll.decidedOptionId === option.id : voters.length === top && top > 0;
          const share = members.length > 0 ? voters.length / members.length : 0;
          return (
            <li key={option.id} className={styles.result}>
              <div className={styles.resultHead}>
                <span className={styles.resultLabel}>{option.label}</span>
                <span className={styles.resultCount}>{votesLabel(voters.length)}</span>
              </div>
              <div className={styles.barTrack} aria-hidden>
                <div className={cx(styles.bar, winner && styles.barLead)} style={{ width: `${Math.max(share * 100, voters.length ? 8 : 0)}%` }} />
              </div>
              {voters.length > 0 ? (
                <div className={styles.voters}>
                  <AvatarStack members={voters.map((id) => byId.get(id)).filter((member): member is Member => member !== undefined)} size={24} max={6} />
                  <span className="fv-meta">{listNames(voters.map((id) => byId.get(id)?.name ?? 'Someone'))}</span>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Who has voted, without what they voted for. */
function VoterList({ poll, members, meId }: { poll: PollView; members: Member[]; meId: MemberId }) {
  return (
    <section aria-labelledby="poll-voters" className={styles.voterSection}>
      <h2 id="poll-voters" className={styles.resultsTitle}>
        Who has voted
      </h2>
      <ul className={styles.voterList}>
        {members.map((member) => {
          const voted = poll.votedMemberIds.includes(member.id);
          return (
            <li key={member.id} className={styles.voter}>
              <Avatar member={member} size={32} decorative />
              <span className={styles.voterName}>{member.id === meId ? 'You' : member.name}</span>
              <span className={cx(styles.voterStatus, voted && styles.voterDone)}>
                {voted ? <Check aria-hidden /> : <Clock aria-hidden />}
                {voted ? 'Voted' : 'Waiting'}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
