import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { RealtimeEvent } from '@fairvoyage/shared';

// One WebSocket to /ws for the whole tab. The server only says *what* changed
// ({type:'trip', tripId, reason}, {type:'trips'}, {type:'reset'}); the query cache refetches.
// The socket reconnects with exponential backoff. After a reconnect, listeners get a
// {type:'hello'} event, because changes may have been missed while offline.

export type RealtimeStatus = 'idle' | 'connecting' | 'open' | 'reconnecting';
export type RealtimeListener = (event: RealtimeEvent) => void;

const WS_PATH = '/ws';
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 10_000;

let socket: WebSocket | null = null;
let status: RealtimeStatus = 'idle';
let attempts = 0;
let everOpened = false;
let retryTimer: number | undefined;
const listeners = new Set<RealtimeListener>();
const statusListeners = new Set<() => void>();

function setStatus(next: RealtimeStatus): void {
  if (next === status) return;
  status = next;
  for (const listener of statusListeners) listener();
}

function socketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${WS_PATH}`;
}

function isRealtimeEvent(value: unknown): value is RealtimeEvent {
  const type = (value as { type?: unknown } | null)?.type;
  return type === 'trip' || type === 'trips' || type === 'reset' || type === 'hello';
}

function emit(event: RealtimeEvent): void {
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch (error) {
      console.error('[realtime] A listener failed:', error);
    }
  }
}

function scheduleReconnect(): void {
  window.clearTimeout(retryTimer);
  const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempts) * (0.8 + Math.random() * 0.4);
  attempts += 1;
  setStatus('reconnecting');
  retryTimer = window.setTimeout(connect, delay);
}

function connect(): void {
  window.clearTimeout(retryTimer);
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
  setStatus(everOpened ? 'reconnecting' : 'connecting');

  let ws: WebSocket;
  try {
    ws = new WebSocket(socketUrl());
  } catch {
    scheduleReconnect();
    return;
  }
  socket = ws;

  ws.onopen = () => {
    attempts = 0;
    setStatus('open');
  };
  ws.onmessage = (message: MessageEvent<unknown>) => {
    if (typeof message.data !== 'string') return;
    let event: unknown;
    try {
      event = JSON.parse(message.data);
    } catch {
      return;
    }
    if (!isRealtimeEvent(event)) return;
    if (event.type === 'hello') {
      // The first hello is just the greeting; later ones mean "reconnected, refetch".
      const reconnected = everOpened;
      everOpened = true;
      if (reconnected) emit(event);
      return;
    }
    emit(event);
  };
  ws.onclose = () => {
    if (socket === ws) socket = null;
    scheduleReconnect();
  };
  ws.onerror = () => {
    // onclose follows and schedules the retry.
  };
}

let started = false;

function start(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  connect();
  // Come back quickly when the network or the tab returns.
  window.addEventListener('online', () => {
    attempts = 0;
    connect();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && status !== 'open') {
      attempts = 0;
      connect();
    }
  });
}

/** Calls `listener` for every realtime event; returns an unsubscribe function. Opens the socket on first use. */
export function subscribeRealtime(listener: RealtimeListener): () => void {
  listeners.add(listener);
  start();
  return () => {
    listeners.delete(listener);
  };
}

export function getRealtimeStatus(): RealtimeStatus {
  return status;
}

function subscribeStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  start();
  return () => {
    statusListeners.delete(listener);
  };
}

/** Connection state for a small "Live" / "Reconnecting…" indicator. */
export function useRealtimeStatus(): RealtimeStatus {
  return useSyncExternalStore(subscribeStatus, getRealtimeStatus);
}

/** Runs `listener` for each realtime event while the component is mounted (always the latest listener). */
export function useRealtimeEvents(listener: RealtimeListener): void {
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  }, [listener]);
  useEffect(() => subscribeRealtime((event) => latest.current(event)), []);
}
