import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx } from '../cx';
import { IconButton } from './IconButton';
import { useModalLayer, useOverlayHost } from './Overlay';
import styles from './Sheet.module.css';

export interface SheetProps {
  open: boolean;
  /** Called for Esc, the backdrop, the close button and a downward drag on the grabber. */
  onClose: () => void;
  /** Dialog title (visible heading and accessible name). */
  title: ReactNode;
  /** Short text under the title (aria-describedby). */
  description?: ReactNode;
  /** Optional icon tile above the title, as in the design's "2 things to sort out" sheet. */
  icon?: ReactNode;
  iconTone?: 'primary' | 'amber' | 'green' | 'rose' | 'neutral';
  children?: ReactNode;
  /** Actions pinned to the bottom of the sheet. */
  footer?: ReactNode;
  /** Keep the title for assistive tech only. */
  hideTitle?: boolean;
  /** Element to focus when the sheet opens (default: the sheet itself, so the title is read first). */
  initialFocusRef?: RefObject<HTMLElement>;
  /** auto (fits the content, up to the frame height) or tall (nearly full height). */
  size?: 'auto' | 'tall';
  /** Accessible name of the close button (default "Close"). */
  closeLabel?: string;
  className?: string;
}

const EXIT_MS = 220;
const DRAG_CLOSE_PX = 90;

/**
 * Bottom sheet dialog: grabber, focus trap, Esc to close, focus returns to the opener.
 * Keep it mounted and toggle `open`, so the closing animation can play.
 */
export function Sheet(props: SheetProps) {
  const { open } = props;
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return undefined;
    }
    if (!mounted) return undefined;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  if (!mounted) return null;
  return <SheetPanel {...props} closing={closing} />;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => element.getClientRects().length > 0);
}

function SheetPanel({
  onClose,
  title,
  description,
  icon,
  iconTone = 'primary',
  children,
  footer,
  hideTitle = false,
  initialFocusRef,
  size = 'auto',
  closeLabel = 'Close',
  className,
  closing,
}: SheetProps & { closing: boolean }) {
  const host = useOverlayHost();
  const isTop = useModalLayer(!closing);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const drag = useRef<{ startY: number; startTime: number; dy: number; pointerId: number } | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Focus moves into the sheet on open and back to the opener when the sheet goes away.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => {
      const target = initialFocusRef?.current ?? panelRef.current;
      target?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
    // Runs once per opening: the initial focus target is read when the sheet mounts.
  }, []);

  // Esc closes and Tab stays inside, but only for the topmost sheet.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isTop()) return;
      const panel = panelRef.current;
      if (!panel) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableIn(panel);
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
        panel.focus();
      } else if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (!(active instanceof Node) || !panel.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isTop]);

  // Dragging the grabber down closes the sheet (touch and mouse).
  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || closing) return;
    drag.current = { startY: event.clientY, startTime: performance.now(), dy: 0, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    panelRef.current?.classList.add(styles.dragging);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.dy = Math.max(0, event.clientY - current.startY);
    if (panelRef.current) panelRef.current.style.transform = `translateY(${current.dy}px)`;
  }

  function onPointerEnd() {
    const current = drag.current;
    drag.current = null;
    const panel = panelRef.current;
    if (!current || !panel) return;
    panel.classList.remove(styles.dragging);
    const velocity = current.dy / Math.max(1, performance.now() - current.startTime);
    if (current.dy > DRAG_CLOSE_PX || (current.dy > 24 && velocity > 0.6)) {
      onCloseRef.current();
    } else {
      panel.style.transform = '';
    }
  }

  const sheet = (
    <div className={cx(styles.root, !host && styles.fixed)}>
      <div className={cx(styles.backdrop, closing && styles.backdropOut)} onClick={() => onCloseRef.current()} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cx(styles.panel, size === 'tall' && styles.tall, closing && styles.panelOut, className)}
      >
        <div
          className={styles.grabberZone}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          aria-hidden
        >
          <span className={styles.grabber} />
        </div>
        <IconButton className={styles.close} label={closeLabel} icon={<X />} variant="plain" size="sm" onClick={() => onCloseRef.current()} />
        <div className={styles.scroll}>
          <div className={cx(styles.header, hideTitle && !icon && !description && styles.headerHidden)}>
            {icon ? <span className={cx(styles.iconTile, styles[`tone-${iconTone}`])}>{icon}</span> : null}
            <h2 id={titleId} className={cx(styles.title, hideTitle && 'fv-sr-only')}>
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className={styles.description}>
                {description}
              </p>
            ) : null}
          </div>
          {children !== undefined && children !== null ? <div className={styles.body}>{children}</div> : null}
        </div>
        {footer ? <div className={styles.footer}>{footer}</div> : null}
      </div>
    </div>
  );

  return createPortal(sheet, host ?? document.body);
}
