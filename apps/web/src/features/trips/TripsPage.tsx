// See SPEC 3.1 "Welcome back" and 3.2 Trips list.
import { useMemo, useState } from 'react';
import { ChevronRight, History, Map as MapIcon, Plus, SearchX, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateRange, plural, type TripSummary } from '@fairvoyage/shared';
import { useTrips } from '../../api/hooks';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  Chip,
  CountBadge,
  EmptyState,
  IconButtonLink,
  Notice,
  PageHeader,
  SearchField,
  SectionHeader,
  Skeleton,
  TopBar,
  cx,
} from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { usePersona } from '../../state/persona';
import { fold, lastMessagePreview, listTime, matchesTrip, summaryChipLook, tripColor } from './tripDisplay';
import styles from './TripsPage.module.css';

export function TripsPage() {
  useDocumentTitle('Trips');
  const { data: trips, loading, error, refetch } = useTrips();
  const { persona, personaId } = usePersona();
  const [query, setQuery] = useState('');

  const needle = fold(query);
  const shown = useMemo(() => (trips ?? []).filter((summary) => matchesTrip(summary, needle)), [trips, needle]);
  // The server lists trips by latest activity, so the first one is where the group left off.
  const latest = trips?.[0];

  return (
    <Screen header={<TopBar right={<IconButtonLink to={paths.newTrip} label="New trip" icon={<Plus />} variant="tint" />} />}>
      <PageHeader title={persona ? `Welcome, ${persona.name}` : 'Welcome'} sub="Pick up where your group left off, or start a new trip." />

      {latest ? <ContinueCard summary={latest} /> : null}

      <section className={styles.section} aria-labelledby="trips-heading">
        <SectionHeader id="trips-heading" title="Trips" variant="title" />
        {trips && trips.length > 0 ? (
          <SearchField label="Search trips" placeholder="Search trips" value={query} onChange={(event) => setQuery(event.target.value)} />
        ) : null}

        {loading ? (
          <TripListSkeleton />
        ) : error && !trips ? (
          <Notice
            tone="danger"
            title="Couldn't load your trips"
            role="alert"
            action={
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          >
            {error.message}
          </Notice>
        ) : !trips || trips.length === 0 ? (
          <EmptyState
            icon={<Sparkles />}
            title="No trips yet"
            action={
              <ButtonLink to={paths.newTrip} icon={<Plus />}>
                New trip
              </ButtonLink>
            }
          >
            Start a group chat with your friends to gather ideas and plan together.
          </EmptyState>
        ) : shown.length === 0 ? (
          <EmptyState
            compact
            icon={<SearchX />}
            tone="neutral"
            title={`No trip matches “${query.trim()}”`}
            action={
              <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
                Clear search
              </Button>
            }
          >
            Search by trip name, place or friend.
          </EmptyState>
        ) : (
          <Card as="ul" padding="none" aria-label="Your trips" className={styles.list}>
            {shown.map((summary) => (
              <TripRow key={summary.trip.id} summary={summary} meId={personaId} />
            ))}
          </Card>
        )}
      </section>

      <p className={styles.footnote}>
        <History aria-hidden />
        Every trip has its own organizer and plan. They share one FairVoyage profile, so it remembers each friend&apos;s travel style.
      </p>
    </Screen>
  );
}

/** "Continue Japan Trip": a shortcut to the most recently active trip (the team's "Welcome back" screen). */
function ContinueCard({ summary }: { summary: TripSummary }) {
  const { trip } = summary;
  const status = summary.unread > 0 ? `${plural(summary.unread, 'new message')}` : summary.chips[0]?.label;
  return (
    <Link to={paths.chat(trip.id)} className={styles.continue}>
      <span className={cx(styles.continueIcon, styles[`tile-${tripColor(trip.id)}`])}>
        <MapIcon aria-hidden />
      </span>
      <span className={styles.continueText}>
        <span className={styles.continueTitle}>Continue {trip.name}</span>
        <span className={styles.continueSub}>{[formatDateRange(trip.dateWindow.from, trip.dateWindow.to), status].filter(Boolean).join(' · ')}</span>
      </span>
      <ChevronRight className={styles.chevron} aria-hidden />
    </Link>
  );
}

/** One trip, as in the design's chat list: tile, name and time, last message and unread count, status chips. */
function TripRow({ summary, meId }: { summary: TripSummary; meId: string }) {
  const { trip, lastMessage, unread } = summary;
  return (
    <li className={styles.item}>
      <Link to={paths.chat(trip.id)} className={styles.row}>
        <Avatar member={{ name: trip.name, color: tripColor(trip.id) }} shape="rounded" size={48} decorative />
        <span className={styles.main}>
          <span className={styles.line}>
            <span className={styles.name}>{trip.name}</span>
            {lastMessage ? (
              <time className={styles.time} dateTime={lastMessage.at}>
                {listTime(lastMessage.at)}
              </time>
            ) : null}
          </span>
          <span className={styles.line}>
            <span className={cx(styles.preview, unread > 0 && styles.previewUnread)}>{lastMessagePreview(summary, meId)}</span>
            <CountBadge count={unread} label={plural(unread, 'unread message')} />
          </span>
          {summary.chips.length > 0 ? (
            <span className={styles.chips}>
              {summary.chips.map((chip) => {
                const look = summaryChipLook(chip);
                return (
                  <Chip key={chip.label} size="sm" variant={look.variant} ai={look.ai} icon={look.icon}>
                    {chip.label}
                  </Chip>
                );
              })}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

function TripListSkeleton() {
  return (
    <Card padding="none" aria-hidden className={styles.list}>
      {[0, 1, 2].map((row) => (
        <div key={row} className={styles.skeletonRow}>
          <Skeleton width={48} height={48} radius={16} />
          <div className={styles.skeletonLines}>
            <Skeleton width="50%" height={17} />
            <Skeleton width="80%" height={14} />
            <Skeleton width="40%" height={22} radius={11} />
          </div>
        </div>
      ))}
    </Card>
  );
}
