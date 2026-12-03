// "Votes" in Decide (SPEC 3.6): poll cards and "Ask the group".
import { useEffect, useState } from 'react';
import { Check, CircleCheck, Clock, Plus, Scale, Vote, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { CreatePollInput, MemberId, PollView } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Button, Card, Chip, IconButton, ListRow, SectionHeader, Sheet, Switch, TextField, useToast } from '../../design/components';
import { paths } from '../../paths';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { MAX_POLL_OPTIONS, decidedLabel, pollInputFrom, pollStatusLine, sectionId, sortedPolls, type PollFormErrors } from './decideModel';
import styles from './Decide.module.css';

export function VotesSection() {
  const { tripId, bundle, members } = useTripContext();
  const { personaId } = usePersona();
  const [asking, setAsking] = useState(false);
  const polls = sortedPolls(bundle.polls);

  return (
    <section id={sectionId('votes')} tabIndex={-1} className={styles.section} aria-labelledby="decide-votes-title">
      <SectionHeader
        id="decide-votes-title"
        variant="title"
        title="Votes"
        action={
          <Button size="sm" variant="secondary" icon={<Plus aria-hidden />} onClick={() => setAsking(true)}>
            Ask the group
          </Button>
        }
      />
      {polls.length === 0 ? (
        <Card padding="md" className={styles.votesEmpty}>
          <span className={styles.pollIcon} aria-hidden>
            <Vote />
          </span>
          <p className={styles.votesEmptyText}>
            <strong>No votes yet.</strong> Ask the group when you need a quick decision. Votes are blind by default, so nobody is swayed
            by early answers.
          </p>
        </Card>
      ) : (
        <Card as="ul" padding="none" aria-label="Votes">
          {polls.map((poll) => (
            <ListRow
              as="li"
              key={poll.id}
              align="top"
              to={paths.poll(tripId, poll.id)}
              chevron
              leading={
                <span className={styles.pollIcon} aria-hidden>
                  {poll.status === 'tied' ? <Scale /> : <Vote />}
                </span>
              }
              title={poll.question}
              sub={<span className={styles.wrapText}>{pollStatusLine(poll, members.length)}</span>}
            >
              <PollStateChip poll={poll} meId={personaId} />
            </ListRow>
          ))}
        </Card>
      )}
      <AskGroupSheet open={asking} onClose={() => setAsking(false)} />
    </section>
  );
}

/** What this persona should know at a glance: voted, waiting for you, tie, decided. */
function PollStateChip({ poll, meId }: { poll: PollView; meId: MemberId }) {
  if (poll.status === 'decided') {
    return (
      <Chip size="sm" variant="green" icon={<CircleCheck aria-hidden />}>
        Decided: {decidedLabel(poll)}
      </Chip>
    );
  }
  if (poll.status === 'tied') {
    const picked = poll.tieBreaker?.picks[meId] !== undefined;
    return (
      <Chip size="sm" variant={picked ? 'green' : 'amber'} icon={picked ? <Check aria-hidden /> : <Scale aria-hidden />}>
        {picked ? 'Tie · you picked a compromise' : 'Tie · pick a compromise'}
      </Chip>
    );
  }
  return poll.myVote ? (
    <Chip size="sm" variant="green" icon={<Check aria-hidden />}>
      You voted
    </Chip>
  ) : (
    <Chip size="sm" variant="amber" icon={<Clock aria-hidden />}>
      Waiting for your vote
    </Chip>
  );
}

export interface AskGroupSheetProps {
  open: boolean;
  onClose: () => void;
}

/** "Ask the group": a question with 2–4 options, blind by default (SPEC 3.6). */
export function AskGroupSheet({ open, onClose }: AskGroupSheetProps) {
  const { tripId, trip } = useTripContext();
  const navigate = useNavigate();
  const toast = useToast();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [blind, setBlind] = useState(true);
  const [picksDestination, setPicksDestination] = useState(trip.destinationUndecided);
  const [errors, setErrors] = useState<PollFormErrors>({});

  // A fresh form every time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setQuestion('');
    setOptions(['', '']);
    setBlind(true);
    setPicksDestination(trip.destinationUndecided);
    setErrors({});
  }, [open, trip.destinationUndecided]);

  const create = useMutation((input: CreatePollInput) => api.createPoll(tripId, input), {
    refetch: [apiPaths.trip(tripId), apiPaths.trips],
    onSuccess: (poll) => {
      onClose();
      toast.success('Vote started. FairVoyage posted it in the chat.');
      navigate(paths.poll(tripId, poll.id));
    },
    onError: (error) => toast.error(error.message),
  });

  function submit() {
    const check = pollInputFrom({ question, options, blind, picksDestination });
    setErrors(check.errors);
    if (check.input) void create.mutate(check.input);
  }

  // Any edit clears the old errors; they come back on the next "Start the vote" if still true.
  const editOptions = (update: (current: string[]) => string[]) => {
    setOptions(update);
    setErrors((current) => (current.options ? { ...current, options: undefined } : current));
  };
  const setOption = (index: number, value: string) => editOptions((current) => current.map((option, at) => (at === index ? value : option)));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="tall"
      title="Ask the group"
      description="Everyone gets the question in the chat and votes here."
      icon={<Vote aria-hidden />}
      iconTone="primary"
      footer={
        <Button type="submit" form="ask-group-form" block size="lg" loading={create.pending}>
          Start the vote
        </Button>
      }
    >
      <form
        id="ask-group-form"
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextField
          label="Question"
          value={question}
          maxLength={140}
          placeholder="Spain or Portugal?"
          error={errors.question}
          onChange={(event) => {
            setQuestion(event.target.value);
            setErrors((current) => (current.question ? { ...current, question: undefined } : current));
          }}
        />
        <fieldset className={styles.optionFields}>
          <legend className="fv-label">Options</legend>
          {options.map((option, index) => (
            <TextField
              key={index}
              label={`Option ${index + 1}`}
              hideLabel
              value={option}
              maxLength={60}
              placeholder={`Option ${index + 1}`}
              onChange={(event) => setOption(index, event.target.value)}
              trailing={
                options.length > 2 ? (
                  <IconButton
                    size="sm"
                    variant="plain"
                    label={`Remove option ${index + 1}`}
                    icon={<X />}
                    onClick={() => editOptions((current) => current.filter((_, at) => at !== index))}
                  />
                ) : undefined
              }
            />
          ))}
          {errors.options ? (
            <p className={styles.formError} role="alert">
              {errors.options}
            </p>
          ) : null}
          {options.length < MAX_POLL_OPTIONS ? (
            <Button variant="ghost" size="sm" icon={<Plus aria-hidden />} onClick={() => editOptions((current) => [...current, ''])}>
              Add an option
            </Button>
          ) : null}
        </fieldset>

        <div className={styles.switchRow}>
          <div>
            <p className={styles.switchTitle}>Blind vote</p>
            <p id="ask-blind-hint" className={styles.formHint}>
              Votes stay hidden until everyone has voted.
            </p>
          </div>
          <Switch checked={blind} onChange={setBlind} label="Blind vote" describedBy="ask-blind-hint" />
        </div>
        <div className={styles.switchRow}>
          <div>
            <p className={styles.switchTitle}>Decides where we go</p>
            <p id="ask-destination-hint" className={styles.formHint}>
              The winning option becomes the trip's destination.
            </p>
          </div>
          <Switch checked={picksDestination} onChange={setPicksDestination} label="Decides where we go" describedBy="ask-destination-hint" />
        </div>
      </form>
    </Sheet>
  );
}
