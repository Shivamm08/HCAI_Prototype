// The ideas organizer (SPEC 3.5): sync status, group by category or by
// city and area, category filters with counts, idea cards, the unreadable-screenshot
// card, the expanded idea sheet and "Add idea". Everything follows the persona and
// updates live through the shared trip query.
import { useEffect, useState, type ReactElement } from 'react';
import { ChevronDown, Lightbulb, MapPin, MessageCircle, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { type Idea } from '@fairvoyage/shared';
import { Button, ButtonLink, Chip, EmptyState, NamedIcon, SectionHeader, SegmentedControl, cx } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { AddIdeaSheet } from './AddIdeaSheet';
import { IdeaCard, UnreadableCard } from './IdeaCard';
import { IdeaSheet } from './IdeaSheet';
import { SyncRow } from './SyncRow';
import {
  GROUP_BY_OPTIONS,
  filterChips,
  groupByCategory,
  groupByCity,
  isIdeaFilter,
  isNewSince,
  splitIdeas,
  type GroupBy,
  type IdeaFilter,
  type IdeaGroup,
} from './ideaModel';
import { useIdeaActions } from './useIdeaActions';
import styles from './IdeasPage.module.css';

const GROUP_BY_KEY = 'fv.ideas.groupBy';
/** Lets the Add sheet slide away before the idea sheet opens. */
const SHEET_SWAP_MS = 240;

function readGroupBy(): GroupBy {
  try {
    return sessionStorage.getItem(GROUP_BY_KEY) === 'city' ? 'city' : 'category';
  } catch {
    return 'category';
  }
}

/** The grouping stays as chosen while you switch between trip tabs (per browser tab). */
function useGroupBy(): [GroupBy, (value: GroupBy) => void] {
  const [groupBy, setGroupBy] = useState<GroupBy>(readGroupBy);
  const update = (value: GroupBy) => {
    setGroupBy(value);
    try {
      sessionStorage.setItem(GROUP_BY_KEY, value);
    } catch {
      // Private mode: the choice just isn't remembered.
    }
  };
  return [groupBy, update];
}

/**
 * The persona's "last visit" for the New dots: the read marker as it was when this page
 * opened, so the dots don't vanish while you look at them.
 */
function useVisitSince(since: string | undefined): string | undefined {
  const { personaId } = usePersona();
  const [state, setState] = useState({ personaId, since });
  if (state.personaId !== personaId) setState({ personaId, since });
  return state.personaId === personaId ? state.since : since;
}

export function IdeasPage() {
  const { tripId, bundle, trip } = useTripContext();
  const actions = useIdeaActions();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useState<IdeaFilter>(() => {
    const param = searchParams.get('filter');
    return isIdeaFilter(param) ? param : 'all';
  });
  const [groupBy, setGroupBy] = useGroupBy();
  const [openId, setOpenId] = useState<string | null>(() => searchParams.get('idea'));
  const [adding, setAdding] = useState(false);
  const [showDropped, setShowDropped] = useState(false);
  const since = useVisitSince(bundle.digest.since);
  const isNew = (idea: Idea) => isNewSince(idea, since);

  // Links from the chat: ?idea=<id> opens that idea, ?filter=new shows what is new since your last visit.
  useEffect(() => {
    const ideaParam = searchParams.get('idea');
    const filterParam = searchParams.get('filter');
    if (ideaParam === null && filterParam === null) return;
    if (ideaParam) setOpenId(ideaParam);
    if (isIdeaFilter(filterParam)) setFilter(filterParam);
    const next = new URLSearchParams(searchParams);
    next.delete('idea');
    next.delete('filter');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const chips = filterChips(bundle.ideas, filter, isNew);
  const lists = splitIdeas(bundle.ideas, filter, isNew);
  const groups = groupBy === 'category' ? groupByCategory(lists.active) : groupByCity(lists.active, trip.destinations);
  const empty = bundle.ideas.length === 0;
  const nothingShown = lists.active.length === 0 && lists.unreadable.length === 0;

  const openAdded = (ideaId: string) => {
    setAdding(false);
    window.setTimeout(() => setOpenId(ideaId), SHEET_SWAP_MS);
  };

  const cardFor = (idea: Idea) => <IdeaCard key={idea.id} idea={idea} isNew={isNew(idea)} onOpen={setOpenId} onVote={actions.vote} />;

  return (
    <Screen label="Ideas">
      <SyncRow onSync={actions.sync} syncing={actions.syncing} />

      {empty ? (
        <EmptyState
          icon={<Lightbulb aria-hidden />}
          title="No ideas yet"
          action={
            <div className={styles.emptyActions}>
              <Button icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>
                Add idea
              </Button>
              <ButtonLink to={paths.chat(tripId)} variant="secondary" icon={<MessageCircle aria-hidden />}>
                Open chat
              </ButtonLink>
            </div>
          }
        >
          Share links, reels or screenshots in the chat. FairVoyage sorts them here.
        </EmptyState>
      ) : (
        <>
          <div className={styles.toolbar}>
            <SegmentedControl options={GROUP_BY_OPTIONS} value={groupBy} onChange={setGroupBy} label="Group ideas by" size="sm" className={styles.groupBy} />
            <Button size="sm" variant="secondary" icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>
              Add idea
            </Button>
          </div>

          <div className={styles.filters} role="group" aria-label="Show ideas">
            {chips.map((chip) => (
              <Chip
                key={chip.id}
                size="md"
                pressed={filter === chip.id}
                onClick={() => setFilter(chip.id)}
                icon={chip.icon ? <NamedIcon name={chip.icon} aria-hidden /> : chip.id === 'new' ? <span className={styles.newDot} aria-hidden /> : undefined}
                trailing={<span className={cx(styles.count, 'fv-num')}>{chip.count}</span>}
                aria-label={`${chip.label}, ${chip.count}`}
              >
                {chip.label}
              </Chip>
            ))}
          </div>

          {lists.unreadable.length > 0 ? (
            <section className={styles.group} aria-labelledby="ideas-unreadable">
              <SectionHeader id="ideas-unreadable" title={`To check · ${lists.unreadable.length}`} />
              {lists.unreadable.map((idea) => (
                <UnreadableCard key={idea.id} idea={idea} onAddManually={setOpenId} onSkip={actions.skip} />
              ))}
            </section>
          ) : null}

          {groups.map((group) => (
            <GroupSection key={group.key} group={group} groupBy={groupBy} renderCard={cardFor} />
          ))}

          {nothingShown ? (
            <EmptyState
              compact
              tone="neutral"
              icon={<Lightbulb aria-hidden />}
              title={filter === 'new' ? 'Nothing new since your last visit' : 'Nothing here yet'}
              action={
                filter !== 'all' ? (
                  <Button size="sm" variant="secondary" onClick={() => setFilter('all')}>
                    Show all ideas
                  </Button>
                ) : undefined
              }
            >
              {filter === 'new' ? 'New links and places from the chat show up with a dot.' : 'Share a link in the chat, or add one here.'}
            </EmptyState>
          ) : null}

          {lists.dropped.length > 0 ? (
            <section className={styles.group} aria-label="Dropped ideas">
              <button
                type="button"
                className={styles.droppedToggle}
                aria-expanded={showDropped}
                aria-controls="ideas-dropped"
                onClick={() => setShowDropped((open) => !open)}
              >
                <span>Dropped · {lists.dropped.length}</span>
                <ChevronDown aria-hidden className={cx(styles.chevron, showDropped && styles.chevronOpen)} />
              </button>
              <div id="ideas-dropped" className={styles.groupList} hidden={!showDropped}>
                {showDropped ? lists.dropped.map(cardFor) : null}
              </div>
            </section>
          ) : null}
        </>
      )}

      <IdeaSheet ideaId={openId} onClose={() => setOpenId(null)} actions={actions} />
      <AddIdeaSheet open={adding} onClose={() => setAdding(false)} onAdded={openAdded} actions={actions} />
    </Screen>
  );
}

function GroupSection({ group, groupBy, renderCard }: { group: IdeaGroup; groupBy: GroupBy; renderCard: (idea: Idea) => ReactElement }) {
  const headingId = `ideas-${groupBy}-${group.key.replace(/[^a-z0-9]+/gi, '-')}`;
  return (
    <section className={styles.group} aria-labelledby={headingId}>
      <SectionHeader id={headingId} title={`${group.title} · ${group.count}`} />
      {group.clusters.map((cluster) => (
        <div key={cluster.key} className={styles.groupList}>
          {cluster.title ? (
            <p className={styles.area}>
              <MapPin aria-hidden />
              {cluster.title}
            </p>
          ) : null}
          {cluster.ideas.map(renderCard)}
        </div>
      ))}
    </section>
  );
}
