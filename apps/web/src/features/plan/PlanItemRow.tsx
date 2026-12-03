// One plan item: time, kind, title, sub-line, links, "solved by" chips,
// participants and (on the final plan) its booking task (SPEC 3.7, design screen 14).
import { useState, type FormEvent } from 'react';
import { CircleCheck, Pencil, Sparkles, TriangleAlert, Users } from 'lucide-react';
import { PLAN_ITEM_KIND_INFO, formatMoney, type Conflict, type Member, type MemberId, type PlanItem } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Button, Chip, ExternalLinkButton, SelectField, StatusBadge, TextField, cx, useToast } from '../../design/components';
import { bookingTitle, isBookable, participantsLine } from './planModel';
import { KindTile } from './planParts';
import { usePersona } from '../../state/persona';
import styles from './Plan.module.css';

interface PlanItemRowProps {
  item: PlanItem;
  members: Member[];
  conflicts: Conflict[];
  /** Set on the final plan: shows the editable booking task for stays and transit. */
  booking?: { tripId: string; version: number; editable: boolean };
}

export function PlanItemRow({ item, members, conflicts, booking }: PlanItemRowProps) {
  const kind = PLAN_ITEM_KIND_INFO[item.kind];
  const who = participantsLine(item, members);
  const solved = (item.solvedBy ?? []).map((id) => conflicts.find((conflict) => conflict.id === id)).filter((conflict): conflict is Conflict => !!conflict);
  const showPrice = item.price?.value && item.kind !== 'stay';
  const pickedFor = item.pickedFor ? members.find((member) => member.id === item.pickedFor!.memberId) : undefined;

  return (
    <li className={styles.item}>
      <div className={styles.itemTime}>
        <span className="fv-num">{item.time ?? ''}</span>
        <KindTile kind={item.kind} />
      </div>
      <div className={styles.itemBody}>
        <span className={cx(styles.kindLabel, styles[`kindInk-${item.kind}`])}>{kind.label}</span>
        <p className={styles.itemTitle}>{item.title}</p>
        {item.sub ? <p className={styles.itemSub}>{item.sub}</p> : null}
        {showPrice ? (
          <p className={styles.itemPrice}>
            {item.price!.value!.amount === 0 ? 'Free' : `≈ ${formatMoney(item.price!.value!)}`}
            <StatusBadge status={item.price!.status} />
          </p>
        ) : null}
        {who ? (
          <p className={styles.itemWho}>
            <Users aria-hidden />
            Only {who}
          </p>
        ) : null}
        {item.note ? (
          <p className={styles.itemNote}>
            <TriangleAlert aria-hidden />
            {item.note}
          </p>
        ) : null}
        {item.source === 'template' || pickedFor ? (
          <p className={styles.itemSuggested}>
            <Sparkles aria-hidden />
            {item.source === 'template' ? 'Suggested by FairVoyage' : 'Added by FairVoyage'}
            {pickedFor ? ` · picked for ${pickedFor.name} (${item.pickedFor!.interest})` : ''}
          </p>
        ) : null}
        {item.links.length > 0 || solved.length > 0 ? (
          <div className={styles.itemChips}>
            {item.links.map((link) => (
              <ExternalLinkButton key={link.url} href={link.url} size="sm">
                {link.label}
              </ExternalLinkButton>
            ))}
            {solved.map((conflict) => (
              <Chip key={conflict.id} size="sm" variant="green" icon={<CircleCheck aria-hidden />} title="Solved by this item">
                {conflict.title}
              </Chip>
            ))}
          </div>
        ) : null}
        {booking && isBookable(item) ? <BookingTask item={item} members={members} {...booking} /> : null}
      </div>
    </li>
  );
}

interface BookingTaskProps {
  item: PlanItem;
  members: Member[];
  tripId: string;
  version: number;
  editable: boolean;
}

/** "Who books?", To book / Booked ✓ and an optional confirmation link (P1: confirmations linked to the plan). */
function BookingTask({ item, members, tripId, version, editable }: BookingTaskProps) {
  const toast = useToast();
  const task = item.booking ?? { status: 'todo' as const };
  const [editingLink, setEditingLink] = useState(false);
  const [link, setLink] = useState(task.confirmationUrl ?? '');
  const [linkError, setLinkError] = useState<string | undefined>();
  const update = useMutation(
    (patch: { assigneeId?: MemberId | null; status?: 'todo' | 'booked'; confirmationUrl?: string | null }) => api.updateBooking(tripId, version, item.id, patch),
    {
      refetch: [apiPaths.trip(tripId)],
      onError: (error) => toast.error(error.message),
    },
  );
  const { personaId } = usePersona();
  const assignee = members.find((member) => member.id === task.assigneeId);
  const title = bookingTitle(item);
  const fieldId = `booking-${version}-${item.id}`;

  const saveLink = async (event: FormEvent) => {
    event.preventDefault();
    const value = link.trim();
    if (value && !/^https?:\/\/\S+$/i.test(value)) {
      setLinkError('Paste a link that starts with https://');
      return;
    }
    setLinkError(undefined);
    const result = await update.mutate({ confirmationUrl: value || null });
    if (result) {
      setEditingLink(false);
      toast.success(value ? 'Confirmation link saved' : 'Confirmation link removed');
    }
  };

  return (
    <div className={styles.booking} role="group" aria-label={title}>
      <div className={styles.bookingHead}>
        <p className={styles.bookingTitle}>{title}</p>
        <Chip
          size="md"
          variant={task.status === 'booked' ? 'green' : 'neutral'}
          icon={task.status === 'booked' ? <CircleCheck aria-hidden /> : undefined}
          pressed={task.status === 'booked'}
          disabled={!editable || update.pending}
          aria-label={`${title}: ${task.status === 'booked' ? 'booked' : 'to book'}`}
          onClick={() => void update.mutate({ status: task.status === 'booked' ? 'todo' : 'booked' })}
        >
          {task.status === 'booked' ? 'Booked' : 'To book'}
        </Chip>
      </div>
      <SelectField
        id={`${fieldId}-who`}
        label="Who books?"
        value={task.assigneeId ?? ''}
        disabled={!editable || update.pending}
        onChange={(event) => void update.mutate({ assigneeId: event.target.value || null })}
        options={[{ value: '', label: 'Nobody yet' }, ...members.map((member) => ({ value: member.id, label: member.id === personaId ? `${member.name} (you)` : member.name }))]}
      />
      {assignee && task.status !== 'booked' ? <p className="fv-meta">{assignee.id === personaId ? 'You book this.' : `${assignee.name} books this.`}</p> : null}
      {editingLink ? (
        <form className={styles.linkForm} noValidate onSubmit={(event) => void saveLink(event)}>
          <TextField
            id={`${fieldId}-link`}
            label="Confirmation link"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={link}
            error={linkError}
            onChange={(event) => setLink(event.target.value)}
          />
          <div className={styles.linkActions}>
            <Button size="sm" type="submit" loading={update.pending}>
              Save link
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditingLink(false);
                setLink(task.confirmationUrl ?? '');
                setLinkError(undefined);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className={styles.linkRow}>
          {task.confirmationUrl ? (
            <ExternalLinkButton href={task.confirmationUrl} size="sm">
              Confirmation
            </ExternalLinkButton>
          ) : (
            <span className="fv-meta">No confirmation link yet</span>
          )}
          {editable ? (
            <Button size="sm" variant="ghost" icon={<Pencil aria-hidden />} onClick={() => setEditingLink(true)}>
              {task.confirmationUrl ? 'Edit link' : 'Add link'}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
