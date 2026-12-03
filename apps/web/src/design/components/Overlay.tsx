import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

// Sheets and toasts render into an "overlay host" inside the phone frame, so on
// desktop they stay inside the phone instead of covering the whole page.
// The host also makes the app behind an open sheet inert (no focus, no clicks).

interface ModalHandle {
  /** True while this modal is the topmost one (only it reacts to Esc and Tab). */
  isTop(): boolean;
  release(): void;
}

interface OverlayContextValue {
  host: HTMLElement | null;
  setHost(element: HTMLElement | null): void;
  setAppRoot(element: HTMLElement | null): void;
  pushModal(): ModalHandle;
}

const OverlayContext = createContext<OverlayContextValue | null>(null);

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [appRoot, setAppRoot] = useState<HTMLElement | null>(null);
  const [modalCount, setModalCount] = useState(0);
  const stack = useRef<number[]>([]);
  const nextId = useRef(1);

  const pushModal = useCallback((): ModalHandle => {
    const id = nextId.current++;
    stack.current = [...stack.current, id];
    setModalCount(stack.current.length);
    return {
      isTop: () => stack.current[stack.current.length - 1] === id,
      release: () => {
        stack.current = stack.current.filter((other) => other !== id);
        setModalCount(stack.current.length);
      },
    };
  }, []);

  useEffect(() => {
    if (!appRoot) return;
    appRoot.toggleAttribute('inert', modalCount > 0);
  }, [appRoot, modalCount]);

  const value = useMemo(() => ({ host, setHost, setAppRoot, pushModal }), [host, pushModal]);
  return <OverlayContext.Provider value={value}>{children}</OverlayContext.Provider>;
}

/** The element overlays portal into (null before the frame mounts or outside the provider). */
export function useOverlayHost(): HTMLElement | null {
  return useContext(OverlayContext)?.host ?? null;
}

/** For the phone frame: callback refs for the overlay host and the app root. */
export function useOverlayTargets(): { hostRef: (element: HTMLElement | null) => void; appRootRef: (element: HTMLElement | null) => void } {
  const context = useContext(OverlayContext);
  const setHost = context?.setHost;
  const setAppRoot = context?.setAppRoot;
  const hostRef = useCallback((element: HTMLElement | null) => setHost?.(element), [setHost]);
  const appRootRef = useCallback((element: HTMLElement | null) => setAppRoot?.(element), [setAppRoot]);
  return { hostRef, appRootRef };
}

/**
 * Registers a modal layer while `active` and returns a check for "is this the topmost modal?".
 * Inactive layers (for example a sheet playing its closing animation) are never on top.
 */
export function useModalLayer(active: boolean): () => boolean {
  const pushModal = useContext(OverlayContext)?.pushModal;
  const handle = useRef<ModalHandle | null>(null);
  const hasProvider = pushModal !== undefined;

  useEffect(() => {
    if (!active || !pushModal) return undefined;
    const current = pushModal();
    handle.current = current;
    return () => {
      current.release();
      if (handle.current === current) handle.current = null;
    };
  }, [active, pushModal]);

  // Without a provider there is no stack, so a single active modal counts as the top one.
  return useCallback(() => (handle.current ? handle.current.isTop() : !hasProvider && active), [hasProvider, active]);
}
