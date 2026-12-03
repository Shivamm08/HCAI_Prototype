import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { UNDO_TIMEOUT_MS } from '@fairvoyage/shared';
import { cx } from '../cx';
import { useOverlayHost } from './Overlay';
import styles from './Toast.module.css';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  message: string;
  /** One action button, usually Undo. */
  action?: ToastAction;
  tone?: 'neutral' | 'success' | 'error';
  /** Milliseconds before it disappears: 6000 with an action, 4000 without; 0 keeps it until dismissed. */
  duration?: number;
}

export interface UndoToastOptions {
  /** Button text (default "Undo"). */
  actionLabel?: string;
  tone?: ToastOptions['tone'];
  duration?: number;
}

export interface ToastApi {
  /** Shows a toast (it replaces the current one) and returns its id. */
  show(options: ToastOptions): number;
  /** "Plan updated · Undo" for 6 s (SPEC principle 7). `onUndo` runs only if the person taps Undo. */
  undo(message: string, onUndo: () => void, options?: UndoToastOptions): number;
  success(message: string): number;
  error(message: string): number;
  /** Hides the toast with this id, or the current toast. */
  dismiss(id?: number): void;
}

const ToastContext = createContext<ToastApi | null>(null);

interface ActiveToast extends ToastOptions {
  id: number;
}

/** Holds the current toast and renders it inside the phone frame, in a polite live region. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const nextId = useRef(1);
  const host = useOverlayHost();

  const dismiss = useCallback((id?: number) => {
    setToast((current) => (id === undefined || current?.id === id ? null : current));
  }, []);

  const api = useMemo<ToastApi>(() => {
    const show = (options: ToastOptions) => {
      const id = nextId.current++;
      setToast({ ...options, id });
      return id;
    };
    return {
      show,
      undo: (message, onUndo, options = {}) =>
        show({
          message,
          tone: options.tone ?? 'neutral',
          duration: options.duration ?? UNDO_TIMEOUT_MS,
          action: { label: options.actionLabel ?? 'Undo', onClick: onUndo },
        }),
      success: (message) => show({ message, tone: 'success' }),
      error: (message) => show({ message, tone: 'error', duration: 6000 }),
      dismiss,
    };
  }, [dismiss]);

  const viewport = (
    <div className={cx(styles.viewport, !host && styles.fixed)} role="status" aria-live="polite" aria-atomic="true">
      {toast ? <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} /> : null}
    </div>
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(viewport, host ?? document.body)}
    </ToastContext.Provider>
  );
}

/** The toast API. Outside a ToastProvider it falls back to console output, so tests and stories still run. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  return api ?? FALLBACK_API;
}

const FALLBACK_API: ToastApi = {
  show: (options) => {
    console.info(`[toast] ${options.message}`);
    return 0;
  },
  undo: (message) => {
    console.info(`[toast] ${message}`);
    return 0;
  },
  success: (message) => {
    console.info(`[toast] ${message}`);
    return 0;
  },
  error: (message) => {
    console.warn(`[toast] ${message}`);
    return 0;
  },
  dismiss: () => undefined,
};

function ToastCard({ toast, onDismiss }: { toast: ActiveToast; onDismiss: (id: number) => void }) {
  const duration = toast.duration ?? (toast.action ? UNDO_TIMEOUT_MS : 4000);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const remaining = useRef(duration);

  // The timer pauses while the pointer or keyboard focus is on the toast.
  useEffect(() => {
    if (duration <= 0 || paused) return undefined;
    const startedAt = Date.now();
    const timer = window.setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
    };
  }, [duration, paused, onDismiss, toast.id]);

  const Icon = toast.tone === 'error' ? CircleAlert : toast.tone === 'success' ? CircleCheck : null;
  const timerStyle = { animationDuration: `${duration}ms`, animationPlayState: paused ? 'paused' : 'running' } as CSSProperties;

  return (
    <div
      className={cx(styles.toast, toast.tone && styles[toast.tone])}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDismiss(toast.id);
      }}
    >
      {Icon ? <Icon className={styles.icon} aria-hidden /> : null}
      <span className={styles.message}>{toast.message}</span>
      {toast.action ? (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            toast.action?.onClick();
            onDismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      ) : null}
      {toast.action && duration > 0 ? <span className={styles.timer} style={timerStyle} aria-hidden /> : null}
    </div>
  );
}
