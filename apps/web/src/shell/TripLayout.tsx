import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useLocation } from 'react-router-dom';
import { AvatarStack, ProgressLine, Tabs, TopBar, type TabItem } from '../design/components';
import { paths } from '../paths';
import { useTripContext } from './TripRoot';
import { useDocumentTitle } from './useDocumentTitle';
import styles from './Layout.module.css';

/** The element the pinned banner renders into (null until the layout has mounted). */
const BannerSlotContext = createContext<HTMLElement | null>(null);

/**
 * Fills the pinned-banner slot under the trip tabs ("6 wishes · 2 to sort out · No plan yet").
 * Render it anywhere inside a trip tab page; it disappears when the page unmounts.
 *
 *   <PinnedBanner><TripBanner /></PinnedBanner>
 */
export function PinnedBanner({ children }: { children: ReactNode }) {
  const slot = useContext(BannerSlotContext);
  return slot ? createPortal(children, slot) : null;
}

const TAB_TITLES: Record<string, string> = { chat: 'Chat', ideas: 'Ideas', decide: 'Decide', plan: 'Plan' };

/**
 * Header for the four trip tabs: Back to trips, trip name, member names and avatars,
 * the Chat · Ideas · Decide · Plan segmented control, the stage line and the banner slot.
 */
export function TripLayout() {
  const { tripId, trip, members, bundle } = useTripContext();
  const [bannerSlot, setBannerSlot] = useState<HTMLDivElement | null>(null);
  const { pathname } = useLocation();
  const section = pathname.split('/')[3] ?? 'chat';
  useDocumentTitle(TAB_TITLES[section], trip.name);

  const openConflicts = bundle.conflicts.filter((conflict) => conflict.status === 'open').length;
  const tabs: TabItem[] = [
    { label: 'Chat', to: paths.chat(tripId) },
    { label: 'Ideas', to: paths.ideas(tripId) },
    {
      label: 'Decide',
      to: paths.decide(tripId),
      badge: openConflicts > 0 ? openConflicts : undefined,
      badgeLabel: openConflicts > 0 ? `${openConflicts} to sort out` : undefined,
    },
    { label: 'Plan', to: paths.plan(tripId) },
  ];

  return (
    <div className={styles.layout}>
      <header className={styles.tripHeader}>
        <TopBar
          back={paths.trips}
          backAriaLabel="Back to trips"
          title={trip.name}
          sub={members.map((member) => member.name).join(', ')}
          right={<AvatarStack members={members} />}
        />
        <Tabs label="Trip sections" items={tabs} className={styles.tabs} />
        <ProgressLine stage={trip.stage} className={styles.progress} />
      </header>
      <div ref={setBannerSlot} className={styles.bannerSlot} />
      <BannerSlotContext.Provider value={bannerSlot}>
        <div className={styles.content}>
          <Outlet />
        </div>
      </BannerSlotContext.Provider>
    </div>
  );
}
