// The trip's group chat (SPEC 3.4): pinned banner, catch-up card, messages
// with AI chips, "What FairVoyage picked up", and the composer with voice input.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, BotOff, MessageCircleQuestion, Sparkles } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Digest, Message, TripBundle } from '@fairvoyage/shared';
import { api, apiPaths, optimistic, useAIInfo, useMutation, useProfile } from '../../api/hooks';
import { Notice, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { PinnedBanner } from '../../shell/TripLayout';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { CatchUpCard } from './CatchUpCard';
import { ChatSheet, type ChatSheetView } from './ChatSheet';
import {
  PENDING_PREFIX,
  chipView,
  digestHasNews,
  isPersonMessage,
  isReading,
  messageElementId,
  summaryPillText,
  toRows,
  type ChipView,
} from './chatModel';
import { Composer, type ComposerHandle } from './Composer';
import { MessageList } from './MessageList';
import { TripBanner } from './TripBanner';
import styles from './ChatPage.module.css';

/** How close to the end (px) still counts as "reading the newest messages". */
const NEAR_BOTTOM_PX = 140;
/** Messages you send show "FairVoyage is reading…" at least this long, so the step is visible. */
const MIN_READING_MS = 900;
/** Time for a sheet to slide away before the chat moves focus. */
const SHEET_EXIT_MS = 260;
const HIGHLIGHT_MS = 2600;
/** Messages that arrive while you watch the chat count as read after this pause. */
const AUTO_READ_MS = 1200;

const prefersReducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** The digest after "Mark as read": no news left (waiting items stay until they are done). */
function readDigest(digest: Digest): Digest {
  const { firstNewMessageId: _first, ...rest } = digest;
  const waiting = digest.items.filter((item) => !/\/chat\?|\/ideas\?filter=new|new conflict|plan update/.test(`${item.to} ${item.label}`));
  return { ...rest, newMessages: 0, newIdeas: 0, newConflicts: 0, planEvents: 0, items: waiting };
}

/** True while this browser tab is in front (several tabs show several members in the demo). */
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return visible;
}

export function ChatPage() {
  const { personaId } = usePersona();
  // A new persona starts a new visit: catch-up, scroll position and sheets start over.
  return <ChatScreen key={personaId} />;
}

function ChatScreen() {
  const { tripId, bundle, memberById } = useTripContext();
  const { personaId } = usePersona();
  const toast = useToast();
  const pageVisible = usePageVisible();
  const { data: profile } = useProfile();
  const { data: aiInfo } = useAIInfo();
  const [searchParams, setSearchParams] = useSearchParams();

  const scrollRef = useRef<HTMLElement>(null);
  const composerRef = useRef<ComposerHandle>(null);
  const [sheet, setSheet] = useState<ChatSheetView | null>(null);
  const [highlightedId, setHighlightedId] = useState<string>();
  const [newBelow, setNewBelow] = useState(false);
  const [readingUntil, setReadingUntil] = useState<Record<string, number>>({});
  const nearBottom = useRef(true);

  const aiOffForEveryone = aiInfo?.mode === 'off';
  const aiOffForMe = profile ? !profile.permissions.aiProcessing || !profile.permissions.chat : false;

  // ---------- data changes ----------

  const send = useMutation(({ text }: { text: string; sentAt: number }) => api.sendMessage(tripId, { text }), {
    optimistic: ({ text, sentAt }) =>
      optimistic<TripBundle>(apiPaths.trip(tripId), (current) => ({
        ...current,
        messages: [
          ...current.messages,
          {
            id: `${PENDING_PREFIX}${sentAt}`,
            tripId,
            authorId: personaId,
            text,
            at: new Date(sentAt).toISOString(),
            kind: 'text',
            source: 'app',
            ...(aiOffForMe || aiOffForEveryone ? {} : { organizer: 'reading' as const }),
          },
        ],
      })),
    refetch: [apiPaths.trip(tripId), apiPaths.trips],
    onSuccess: (message, { sentAt }) => {
      if (message.organizer === 'reading') setReadingUntil((current) => ({ ...current, [message.id]: sentAt + MIN_READING_MS }));
    },
    onError: (error, { text }) => {
      composerRef.current?.restore(text);
      toast.error(error.status === 0 ? "Couldn't send. Check the connection and try again." : error.message);
    },
  });

  // The catch-up card is about what happened while you were away. Once you are caught up
  // (nothing new when the chat opened, "Mark as read", or you wrote something), messages
  // that arrive while you watch are marked read quietly instead of bringing the card back.
  const hasNews = digestHasNews(bundle.digest);
  const [caughtUp, setCaughtUp] = useState(() => !hasNews);
  useEffect(() => {
    if (!hasNews) setCaughtUp(true);
  }, [hasNews]);

  const clearNews = () => optimistic<TripBundle>(apiPaths.trip(tripId), (current) => ({ ...current, digest: readDigest(current.digest) }));
  const markRead = useMutation(() => api.markRead(tripId), {
    optimistic: clearNews,
    refetch: [apiPaths.trip(tripId), apiPaths.trips],
    onSuccess: () => setCaughtUp(true),
    onError: (error) => toast.error(error.message),
  });
  // The server broadcasts the new marker, which refreshes this trip and the trips list.
  // If that fails, the card comes back so the news is not lost.
  const markSeen = useMutation(() => api.markRead(tripId), { optimistic: clearNews, refetch: [], onError: () => setCaughtUp(false) });

  // Drop the minimum "reading" time once it has passed.
  useEffect(() => {
    const ends = Object.values(readingUntil);
    if (ends.length === 0) return undefined;
    const timer = window.setTimeout(() => {
      const now = Date.now();
      setReadingUntil((current) => Object.fromEntries(Object.entries(current).filter(([, until]) => until > now)));
    }, Math.max(0, Math.min(...ends) - Date.now()) + 20);
    return () => window.clearTimeout(timer);
  }, [readingUntil]);

  // ---------- derived view data ----------

  const rows = useMemo(() => toRows(bundle.messages), [bundle.messages]);
  const showCatchUp = hasNews && !caughtUp;
  const firstNewMessageId = showCatchUp ? bundle.digest.firstNewMessageId : undefined;
  const pillText = summaryPillText(bundle, personaId);
  const hasPersonMessages = bundle.messages.some(isPersonMessage);

  const readingFor = useCallback(
    (message: Message) => (isReading(message) || (readingUntil[message.id] ?? 0) > Date.now()) && !aiOffForEveryone,
    [readingUntil, aiOffForEveryone],
  );
  const chipsFor = useCallback(
    (message: Message): ChipView[] =>
      (message.chips ?? []).map((chip) => chipView(chip, bundle, personaId)).filter((view): view is ChipView => view !== undefined),
    [bundle, personaId],
  );

  const openChip = useCallback((view: ChipView, message: Message) => {
    if (view.wish) setSheet({ type: 'wish', wishId: view.wish.id });
    else if (view.idea) setSheet({ type: 'idea', ideaId: view.idea.id });
    else if (view.plan) setSheet({ type: 'plan', planId: view.plan.id, messageId: message.id });
  }, []);

  // ---------- scrolling ----------

  const scrollToBottom = useCallback((smooth: boolean) => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
    nearBottom.current = true;
    setNewBelow(false);
  }, []);

  const jumpTo = useCallback(
    (messageId: string): boolean => {
      const element = document.getElementById(messageElementId(messageId));
      if (!element) return false;
      // Leaving the end on purpose: don't let layout changes pull the view back down.
      nearBottom.current = false;
      element.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      element.focus({ preventScroll: true });
      setHighlightedId(messageId);
      return true;
    },
    [],
  );

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return undefined;
    let lastTop = element.scrollTop;
    const onScroll = () => {
      const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
      const movedUp = element.scrollTop < lastTop - 1;
      lastTop = element.scrollTop;
      // Layout changes (the catch-up card appearing above) fire scroll events too;
      // only scrolling up leaves the end of the chat.
      nearBottom.current = distance < NEAR_BOTTOM_PX || (nearBottom.current && !movedUp);
      if (nearBottom.current) setNewBelow(false);
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => element.removeEventListener('scroll', onScroll);
  }, []);

  // Stay at the newest message while the layout around it settles: the banner and the
  // catch-up card mounting above, web fonts, chips arriving, the composer growing.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (nearBottom.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    for (const child of Array.from(element.children)) observer.observe(child);
    return () => observer.disconnect();
  }, []);

  // News that arrives while you watch the end of the chat counts as read (see caughtUp).
  const autoRead = caughtUp && hasNews && pageVisible && !newBelow;
  useEffect(() => {
    if (!autoRead) return undefined;
    const timer = window.setTimeout(() => void markSeen.mutate(), AUTO_READ_MS);
    return () => window.clearTimeout(timer);
  }, [autoRead, bundle.digest, markSeen.mutate]);

  // First paint: start at the newest message (again once the web fonts have settled),
  // unless the link asks for a specific message.
  const startedRef = useRef(false);
  useLayoutEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (searchParams.get('message')) {
      nearBottom.current = false;
      return;
    }
    scrollToBottom(false);
    void document.fonts?.ready.then(() => {
      if (nearBottom.current) scrollToBottom(false);
    });
  }, [scrollToBottom, searchParams]);

  // New messages: follow them when the reader is at the end (or wrote them); otherwise offer a jump.
  const lastMessage = bundle.messages[bundle.messages.length - 1];
  const lastIdRef = useRef(lastMessage?.id);
  useLayoutEffect(() => {
    const lastId = lastMessage?.id;
    const isNew = lastId !== lastIdRef.current;
    lastIdRef.current = lastId;
    if (!lastMessage) return;
    if (nearBottom.current || (isNew && lastMessage.authorId === personaId)) scrollToBottom(isNew);
    else if (isNew) setNewBelow(true);
  }, [bundle, lastMessage, personaId, scrollToBottom]);

  // Deep links: /trips/:id/chat?message=<id> (catch-up items, "Show in chat" from other screens).
  const targetId = searchParams.get('message');
  useEffect(() => {
    if (!targetId) return;
    const found = bundle.messages.some((message) => message.id === targetId);
    if (found) window.requestAnimationFrame(() => jumpTo(targetId));
    else toast.show({ message: "That message isn't in this chat any more." });
    const next = new URLSearchParams(searchParams);
    next.delete('message');
    setSearchParams(next, { replace: true });
  }, [targetId, bundle.messages, jumpTo, searchParams, setSearchParams, toast]);

  useEffect(() => {
    if (!highlightedId) return undefined;
    const timer = window.setTimeout(() => setHighlightedId(undefined), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [highlightedId]);

  // ---------- sheet helpers ----------

  const showMessage = useCallback(
    (messageId: string) => {
      setSheet(null);
      window.setTimeout(() => jumpTo(messageId), SHEET_EXIT_MS);
    },
    [jumpTo],
  );

  const typeInstead = useCallback(() => {
    setSheet(null);
    window.setTimeout(() => composerRef.current?.focus(), SHEET_EXIT_MS);
  }, []);

  // ---------- render ----------

  const footerNotice = aiOffForEveryone ? (
    <Notice tone="neutral" icon={<BotOff aria-hidden />} className={styles.notice}>
      AI is off in this demo, so FairVoyage doesn't read messages and no chips appear.
    </Notice>
  ) : aiOffForMe ? (
    <Notice
      tone="neutral"
      icon={<BotOff aria-hidden />}
      className={styles.notice}
      action={
        <Link to={paths.permissions} className={styles.noticeLink}>
          Turn on
        </Link>
      }
    >
      <strong>AI is off for you.</strong> FairVoyage won't read your messages, so no chips appear under them.
    </Notice>
  ) : null;

  return (
    <>
      <PinnedBanner>
        <TripBanner bundle={bundle} personaId={personaId} />
        {showCatchUp ? (
          <CatchUpCard
            digest={bundle.digest}
            onJumpToMessage={(messageId) => {
              if (!jumpTo(messageId)) toast.show({ message: "That message isn't in this chat any more." });
            }}
            onMarkRead={() => void markRead.mutate()}
            marking={markRead.pending}
          />
        ) : null}
      </PinnedBanner>

      <Screen
        flush
        scrollRef={scrollRef}
        label="Group chat"
        bodyClassName={styles.body}
        footerClassName={styles.footer}
        footer={
          <>
            {newBelow ? (
              <button type="button" className={styles.newBelow} onClick={() => scrollToBottom(true)}>
                <ArrowDown aria-hidden />
                New messages
              </button>
            ) : null}
            {footerNotice}
            <Composer ref={composerRef} onSend={(text) => void send.mutate({ text, sentAt: Date.now() })} onVoiceUnsupported={() => setSheet({ type: 'voice' })} />
          </>
        }
      >
        <MessageList
          rows={rows}
          personaId={personaId}
          memberById={memberById}
          chipsFor={chipsFor}
          readingFor={readingFor}
          onChip={openChip}
          firstNewMessageId={firstNewMessageId}
          highlightedId={highlightedId}
          aiOff={aiOffForEveryone ? 'off-for-everyone' : 'off-for-author'}
          footer={
            pillText ? (
              <button type="button" className={styles.pill} onClick={() => setSheet({ type: 'summary' })} aria-haspopup="dialog">
                <Sparkles aria-hidden />
                {pillText}
              </button>
            ) : undefined
          }
        />
        {!hasPersonMessages ? (
          <div className={styles.hint}>
            <MessageCircleQuestion aria-hidden />
            <p>
              Plan here like in any group chat. FairVoyage picks up wishes such as budgets, dates and must-dos, and sorts shared links into Ideas. Each wish shows
              up as a chip that its owner confirms.
            </p>
          </div>
        ) : null}
      </Screen>

      <ChatSheet
        view={sheet}
        onClose={() => setSheet(null)}
        onView={setSheet}
        onShowMessage={showMessage}
        onTypeInstead={typeInstead}
      />
    </>
  );
}
