// The agreed plan: day picker, items, booking tasks, calendar export and Reopen (SPEC 3.7, design screen 14).
import { useState } from 'react';
import { CalendarDays, CircleCheck, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MEMBER_COLORS, dayOfMonth, formatDayHeading, weekdayShort, type Conflict, type Member, type PlanVersion } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Button, Card, Chip, PageHeader, Sheet, cx, useToast } from '../../design/components';
import { paths } from '../../paths';
import { cityColors, isBookable, placeOfDay, routeOfDay, solvedConflictIds } from './planModel';
import { PlanItemRow } from './PlanItemRow';
import styles from './Plan.module.css';

interface FinalPlanProps {
  tripId: string;
  plan: PlanVersion;
  members: Member[];
  conflicts: Conflict[];
}

export function FinalPlan({ tripId, plan, members, conflicts }: FinalPlanProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const [selected, setSelected] = useState(0);
  const [reopenOpen, setReopenOpen] = useState(false);
  const colors = cityColors(plan);
  const index = Math.min(selected, plan.days.length - 1);
  const day = plan.days[index];
  const solved = solvedConflictIds(plan).length;
  const bookable = plan.days.flatMap((entry) => entry.items).filter(isBookable);
  const booked = bookable.filter((item) => item.booking?.status === 'booked').length;
  const editable = plan.status === 'approved';

  const reopen = useMutation(() => api.restorePlan(tripId, plan.version), {
    refetch: [apiPaths.trip(tripId)],
    onSuccess: (next) => {
      setReopenOpen(false);
      toast.success(`Reopened: v${next.version} is a new draft`);
      navigate(paths.plan(tripId));
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <>
      <PageHeader
        title="Your schedule"
        right={
          <Chip size="sm" variant="green" icon={<CircleCheck aria-hidden />}>
            v{plan.version} · {plan.fairness.group}% fair
          </Chip>
        }
        sub={`Confirmed by all ${members.length}${solved > 0 ? ` · ${solved} ${solved === 1 ? 'conflict' : 'conflicts'} solved` : ''}`}
      />

      <div className={styles.dayPicker} role="group" aria-label="Pick a day">
        {plan.days.map((entry, dayIndex) => {
          const place = placeOfDay(entry);
          const color = colors.get(place);
          return (
            <button
              key={entry.date}
              type="button"
              className={cx(styles.dayTile, dayIndex === index && styles.dayTileActive)}
              aria-pressed={dayIndex === index}
              aria-controls="final-day"
              aria-label={`${formatDayHeading(entry.date)}, ${place}`}
              onClick={() => setSelected(dayIndex)}
            >
              <span className={styles.tileDow}>{weekdayShort(entry.date)}</span>
              <span className={styles.tileDom}>{dayOfMonth(entry.date)}</span>
              <span className={styles.tileCity} style={dayIndex === index || !color ? undefined : { color: MEMBER_COLORS[color].ink }}>
                {place}
              </span>
            </button>
          );
        })}
      </div>

      {day ? (
        <Card as="section" padding="none" className={styles.dayCard} aria-labelledby="final-day-title">
          <div id="final-day" className={styles.dayCardHead}>
            <h2 id="final-day-title" className="fv-title-card">
              {formatDayHeading(day.date)}
            </h2>
            <span className="fv-meta">{routeOfDay(day, index > 0 ? plan.days[index - 1] : undefined)}</span>
          </div>
          <p className={styles.dayCardTitle}>{day.title}</p>
          <ul className={styles.itemList}>
            {day.items.map((item) => (
              <PlanItemRow key={item.id} item={item} members={members} conflicts={conflicts} booking={{ tripId, version: plan.version, editable }} />
            ))}
          </ul>
        </Card>
      ) : null}

      {bookable.length > 0 ? (
        <p className={styles.bookingSummary} aria-live="polite">
          <CircleCheck aria-hidden />
          {booked} of {bookable.length} bookings done. Stays and transport each have a booking task.
        </p>
      ) : null}

      <Card padding="md" className={styles.reopenCard}>
        <p className="fv-title-card">Plans can still change</p>
        <p className="fv-meta">Reopen makes a new draft from this final plan. v{plan.version} stays the agreed plan until the group approves a new one.</p>
        <Button variant="secondary" icon={<RotateCcw aria-hidden />} onClick={() => setReopenOpen(true)}>
          Reopen the plan
        </Button>
      </Card>

      <Sheet
        open={reopenOpen}
        onClose={() => setReopenOpen(false)}
        title="Reopen the plan?"
        description={`FairVoyage makes a new draft based on the final v${plan.version} and tells the group in the chat.`}
        icon={<RotateCcw />}
        footer={
          <>
            <Button size="lg" block loading={reopen.pending} onClick={() => void reopen.mutate()}>
              Reopen as a new draft
            </Button>
            <Button variant="ghost" block onClick={() => setReopenOpen(false)}>
              Keep the final plan
            </Button>
          </>
        }
      >
        <p className="fv-body">Everyone will be asked to approve the new version. Bookings in v{plan.version} are copied over.</p>
      </Sheet>
    </>
  );
}

/** "Export .ics": the agreed plan as a calendar file (SPEC 7.9). Shown in the final plan's footer. */
export function ExportIcsButton({ tripId, plan }: { tripId: string; plan: PlanVersion }) {
  const toast = useToast();
  const exportIcs = useMutation(() => api.downloadIcs(tripId, plan.version), {
    onSuccess: () => toast.success('Calendar file downloaded'),
    onError: (error) => toast.error(error.message),
  });
  return (
    <Button size="lg" block variant="secondary" icon={<CalendarDays aria-hidden />} loading={exportIcs.pending} onClick={() => void exportIcs.mutate()}>
      Export .ics
    </Button>
  );
}
