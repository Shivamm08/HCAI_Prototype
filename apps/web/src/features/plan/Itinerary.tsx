// Day list with lock toggles and a day sheet with the items (SPEC 3.7, design screen 10).
import { useState } from 'react';
import { ChevronRight, Lock, LockOpen } from 'lucide-react';
import { formatDayHeading, weekdayLong, type Conflict, type Member, type PlanVersion } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Card, Chip, IconButton, Sheet, cx, useToast } from '../../design/components';
import { cityColors, routeOfDay } from './planModel';
import { CityLabel, DayBlock } from './planParts';
import { PlanItemRow } from './PlanItemRow';
import styles from './Plan.module.css';

interface ItineraryProps {
  tripId: string;
  plan: PlanVersion;
  members: Member[];
  conflicts: Conflict[];
  /** Lock toggles are shown on versions that are still open (draft or up for approval). */
  canLock: boolean;
  /** Section heading id (for aria-labelledby). */
  headingId: string;
}

export function Itinerary({ tripId, plan, members, conflicts, canLock, headingId }: ItineraryProps) {
  const toast = useToast();
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [lastDate, setLastDate] = useState<string | null>(null);
  const colors = cityColors(plan);
  const lock = useMutation(({ date, locked }: { date: string; locked: boolean }) => api.lockDay(tripId, plan.version, date, locked), {
    refetch: [apiPaths.trip(tripId)],
    onSuccess: (_, { date, locked }) => toast.show({ message: locked ? `${weekdayLong(date)} is locked. It stays as is in future versions.` : `${weekdayLong(date)} is unlocked.` }),
    onError: (error) => toast.error(error.message),
  });

  // Keep showing the last day while the sheet closes.
  const shownDate = openDate ?? lastDate;
  const index = plan.days.findIndex((day) => day.date === shownDate);
  const shown = index >= 0 ? plan.days[index] : undefined;

  return (
    <>
      <Card as="ul" padding="none" aria-labelledby={headingId}>
        {plan.days.map((day) => (
          <li key={day.date} className={styles.dayRow}>
            <button
              type="button"
              className={styles.dayButton}
              onClick={() => {
                setOpenDate(day.date);
                setLastDate(day.date);
              }}
              aria-label={`${formatDayHeading(day.date)}: ${day.title}, ${day.city}${day.locked ? ', locked' : ''}. Show the day`}
            >
              <DayBlock date={day.date} />
              <span className={styles.dayText}>
                <span className={styles.dayTitle}>{day.title}</span>
                <CityLabel city={day.city} color={colors.get(day.city)} />
              </span>
              {day.change ? (
                <Chip size="sm" variant="primary">
                  {day.change}
                </Chip>
              ) : null}
              <ChevronRight className={styles.dayChevron} aria-hidden />
            </button>
            {canLock ? (
              <IconButton
                className={cx(styles.lockButton, day.locked && styles.locked)}
                label={day.locked ? `Unlock ${weekdayLong(day.date)}` : `Lock ${weekdayLong(day.date)}`}
                icon={day.locked ? <Lock aria-hidden /> : <LockOpen aria-hidden />}
                variant={day.locked ? 'tint' : 'plain'}
                size="sm"
                aria-pressed={day.locked}
                disabled={lock.pending}
                onClick={() => void lock.mutate({ date: day.date, locked: !day.locked })}
              />
            ) : day.locked ? (
              <span className={styles.lockedNote} title="Locked">
                <Lock aria-hidden />
                <span className="fv-sr-only">Locked</span>
              </span>
            ) : null}
          </li>
        ))}
      </Card>
      {canLock ? <p className={styles.hint}>Lock a day to keep it as is in future versions.</p> : null}

      <Sheet
        open={openDate !== null}
        onClose={() => setOpenDate(null)}
        title={shown ? formatDayHeading(shown.date) : 'Day'}
        description={shown ? `${shown.title} · ${routeOfDay(shown, index > 0 ? plan.days[index - 1] : undefined)}` : undefined}
        size="tall"
      >
        {shown ? (
          shown.items.length > 0 ? (
            <ul className={styles.itemList}>
              {shown.items.map((item) => (
                <PlanItemRow key={item.id} item={item} members={members} conflicts={conflicts} />
              ))}
            </ul>
          ) : (
            <p className="fv-meta">A free day. Nothing is planned yet.</p>
          )
        ) : null}
      </Sheet>
    </>
  );
}
