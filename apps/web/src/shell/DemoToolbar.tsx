import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, ExternalLink, FlaskConical, RotateCcw, Sparkles, WandSparkles } from 'lucide-react';
import { Link, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { DEFAULT_PERSONA_ID, type DemoAction, type Member } from '@fairvoyage/shared';
import { api, invalidateAll, toApiError, useAIInfo, useDemoActions, useRealtimeStatus, useTrip, useTrips } from '../api/hooks';
import { Avatar, Button, cx, useAboutAIOpener, useToast } from '../design/components';
import { paths } from '../paths';
import { resetOnboarding } from '../state/onboarding';
import { usePersona } from '../state/persona';
import { aiModeLabel } from './AboutAI';
import styles from './DemoToolbar.module.css';

// Helper bar for demos and the oral exam, shown above the phone frame on desktop only.
// It is not part of the product UI (SPEC section 2).

/** The trip in the URL, if any ("/trips/new" is not a trip). */
function useCurrentTripId(): string | undefined {
  const match = useMatch('/trips/:tripId/*');
  const tripId = match?.params.tripId;
  return tripId && tripId !== 'new' ? tripId : undefined;
}

export function DemoToolbar() {
  const tripId = useCurrentTripId();
  return (
    <div className={styles.toolbar} role="region" aria-label="Demo toolbar (not part of the app)">
      <span className={styles.brand}>
        <FlaskConical aria-hidden />
        Demo
      </span>
      <PersonaMenu tripId={tripId} />
      <AIModeButton />
      <LiveStatus />
      <span className={styles.spacer} />
      <DemoActionsMenu tripId={tripId} />
      <ResetDemo tripId={tripId} />
    </div>
  );
}

// ---------- Popover (disclosure button + panel) ----------

interface PopoverProps {
  /** Accessible name of the trigger. */
  label: string;
  trigger: ReactNode;
  children: (close: (restoreFocus?: boolean) => void) => ReactNode;
  align?: 'start' | 'end';
}

function Popover({ label, trigger, children, align = 'start' }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    const frame = requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>('button:not([disabled]), a[href], input:not([disabled])')?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  return (
    <div className={styles.popover} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={cx(styles.trigger, open && styles.triggerOpen)}
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger}
      </button>
      {open ? (
        <div ref={panelRef} className={cx(styles.panel, align === 'end' && styles.panelEnd)}>
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

// ---------- Viewing as ----------

function PersonaMenu({ tripId }: { tripId?: string }) {
  const { personaId, persona, members, setPersona } = usePersona();
  const { data: trip } = useTrip(tripId);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const [waitingFor, setWaitingFor] = useState<Member | null>(null);
  const tripMemberIds = trip?.trip.memberIds;
  const name = persona?.name ?? personaId;

  // Switching to someone outside the open trip: leave the trip first, then switch,
  // so the trip is never requested as a person who is not in it.
  useEffect(() => {
    if (!waitingFor || tripId) return;
    setPersona(waitingFor.id);
    toast.show({ message: `Viewing as ${waitingFor.name}` });
    setWaitingFor(null);
  }, [waitingFor, tripId, setPersona, toast]);

  function choose(member: Member) {
    if (member.id === personaId) return;
    if (tripMemberIds && !tripMemberIds.includes(member.id)) {
      setWaitingFor(member);
      navigate(paths.trips);
      return;
    }
    setPersona(member.id);
    toast.show({ message: `Viewing as ${member.name}` });
  }

  return (
    <Popover
      label={`Viewing as ${name}. Change who you view the app as`}
      trigger={
        <>
          <span className={styles.triggerHint}>Viewing as</span>
          <Avatar member={persona} size={24} decorative />
          <span className={styles.triggerValue}>{name}</span>
          <ChevronDown className={styles.chevron} aria-hidden />
        </>
      }
    >
      {(close) => (
        <div className={styles.menu}>
          <p className={styles.menuHeading}>View the app as</p>
          <ul className={styles.menuList}>
            {members.map((member) => {
              const current = member.id === personaId;
              const inTrip = !tripMemberIds || tripMemberIds.includes(member.id);
              return (
                <li key={member.id} className={styles.personaRow}>
                  <button
                    type="button"
                    className={cx(styles.menuItem, current && styles.menuItemCurrent)}
                    aria-pressed={current}
                    onClick={() => {
                      close();
                      choose(member);
                    }}
                  >
                    <Avatar member={member} size={32} decorative />
                    <span className={styles.menuItemText}>
                      <span className={styles.menuItemTitle}>{member.name}</span>
                      {!inTrip ? <span className={styles.menuItemSub}>Not in this trip</span> : null}
                    </span>
                    {current ? <Check className={styles.check} aria-hidden /> : null}
                  </button>
                  <a
                    className={styles.newTab}
                    href={`${pathname}?as=${encodeURIComponent(member.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open a new tab as ${member.name}`}
                    title={`Open a new tab as ${member.name}`}
                  >
                    <ExternalLink aria-hidden />
                  </a>
                </li>
              );
            })}
          </ul>
          <p className={styles.menuNote}>Each tab keeps its own person, so two windows can show two group members.</p>
        </div>
      )}
    </Popover>
  );
}

// ---------- AI mode and live sync ----------

function AIModeButton() {
  const { data } = useAIInfo();
  const openAboutAI = useAboutAIOpener();
  const tone = !data ? 'neutral' : data.mode === 'off' ? 'off' : data.mode === 'demo' ? 'demo' : data.available ? 'live' : 'off';
  return (
    <button
      type="button"
      className={cx(styles.aiMode, styles[`ai-${tone}`])}
      onClick={() => openAboutAI?.()}
      title={data?.privacyNote ?? 'How the AI works'}
    >
      <Sparkles aria-hidden />
      {aiModeLabel(data)}
    </button>
  );
}

function LiveStatus() {
  const status = useRealtimeStatus();
  const label = status === 'open' ? 'Live sync' : status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…';
  return (
    <span className={cx(styles.live, status === 'open' && styles.liveOn)} role="status" title="Changes from other tabs appear live">
      <span className={styles.liveDot} aria-hidden />
      {label}
    </span>
  );
}

// ---------- Demo actions ----------

function DemoActionsMenu({ tripId }: { tripId?: string }) {
  return (
    <Popover
      label="Demo actions"
      align="end"
      trigger={
        <>
          <WandSparkles className={styles.triggerIcon} aria-hidden />
          <span className={styles.triggerValue}>Demo actions</span>
          <ChevronDown className={styles.chevron} aria-hidden />
        </>
      }
    >
      {(close) => (tripId ? <TripActions tripId={tripId} onDone={() => close(false)} /> : <PickATrip onPick={() => close(false)} />)}
    </Popover>
  );
}

function TripActions({ tripId, onDone }: { tripId: string; onDone: () => void }) {
  const { data: actions, loading, error } = useDemoActions(tripId);
  const { data: trip } = useTrip(tripId);
  const [running, setRunning] = useState<string | null>(null);
  const toast = useToast();

  async function run(action: DemoAction) {
    setRunning(action.id);
    try {
      await api.runDemoAction(tripId, action.id);
      toast.success(`Done: ${action.label}`);
      onDone();
    } catch (caught) {
      toast.error(toApiError(caught).message);
    } finally {
      setRunning(null);
    }
  }

  return (
    <div className={styles.menu}>
      <p className={styles.menuHeading}>Demo actions{trip ? ` · ${trip.trip.name}` : ''}</p>
      {loading ? <p className={styles.menuNote}>Loading…</p> : null}
      {error ? <p className={styles.menuError}>{error.message}</p> : null}
      {actions && actions.length === 0 ? <p className={styles.menuNote}>No demo actions for this trip.</p> : null}
      <ul className={styles.menuList}>
        {actions?.map((action) => {
          const reasonId = `demo-reason-${action.id}`;
          return (
            <li key={action.id}>
              <button
                type="button"
                className={styles.menuItem}
                disabled={!action.enabled || running !== null}
                aria-describedby={action.reason ? reasonId : undefined}
                onClick={() => void run(action)}
              >
                <span className={styles.menuItemText}>
                  <span className={styles.menuItemTitle}>{running === action.id ? `${action.label}…` : action.label}</span>
                  {action.reason ? (
                    <span id={reasonId} className={styles.menuItemSub}>
                      {action.reason}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PickATrip({ onPick }: { onPick: () => void }) {
  const { data: trips } = useTrips();
  return (
    <div className={styles.menu}>
      <p className={styles.menuHeading}>Demo actions</p>
      <p className={styles.menuNote}>Open a trip to use its demo actions.</p>
      <ul className={styles.menuList}>
        {trips?.map((summary) => (
          <li key={summary.trip.id}>
            <Link className={styles.menuItem} to={paths.chat(summary.trip.id)} onClick={onPick}>
              <span className={styles.menuItemText}>
                <span className={styles.menuItemTitle}>{summary.trip.name}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- Reset ----------

function ResetDemo({ tripId }: { tripId?: string }) {
  const [showWelcome, setShowWelcome] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const { setPersona } = usePersona();

  async function reset(close: (restoreFocus?: boolean) => void) {
    setBusy(true);
    try {
      await api.resetDemo();
      setPersona(DEFAULT_PERSONA_ID);
      invalidateAll();
      close(false);
      if (showWelcome) {
        resetOnboarding();
        navigate(paths.welcome);
      } else if (tripId) {
        // Trips created during the demo are gone after a reset.
        const trips = await api.trips();
        if (!trips.some((summary) => summary.trip.id === tripId)) navigate(paths.trips);
      }
      toast.success('Demo reset. You are viewing as Alex.');
    } catch (caught) {
      toast.error(toApiError(caught).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Popover
      label="Reset demo"
      align="end"
      trigger={
        <>
          <RotateCcw className={styles.triggerIcon} aria-hidden />
          <span className={styles.triggerValue}>Reset demo</span>
        </>
      }
    >
      {(close) => (
        <div className={styles.menu}>
          <p className={styles.confirmTitle}>Reset the demo?</p>
          <p className={styles.menuNote}>Every trip goes back to the starting data, in all open tabs, and you view as Alex again.</p>
          <label className={styles.checkbox}>
            <input type="checkbox" checked={showWelcome} onChange={(event) => setShowWelcome(event.target.checked)} />
            Show the welcome screens again
          </label>
          <div className={styles.confirmActions}>
            <Button size="sm" variant="secondary" onClick={() => close()}>
              Cancel
            </Button>
            <Button size="sm" variant="danger" loading={busy} onClick={() => void reset(close)}>
              Reset demo
            </Button>
          </div>
        </div>
      )}
    </Popover>
  );
}
