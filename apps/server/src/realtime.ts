import type { Server } from 'node:http';
import type { ID, RealtimeEvent } from '@fairvoyage/shared';
import { WebSocket, WebSocketServer } from 'ws';

// WebSocket at /ws. The server only tells clients *what* changed; clients refetch
// the data (and the trips list) themselves. A ping every 25 s drops dead sockets.

export const WS_PATH = '/ws';
export const HEARTBEAT_MS = 25_000;
/** Clients never send data on the socket, so anything larger than a tiny frame is refused. */
export const MAX_CLIENT_FRAME_BYTES = 1024;

let wss: WebSocketServer | undefined;
let heartbeat: NodeJS.Timeout | undefined;
const alive = new WeakMap<WebSocket, boolean>();

export function attachRealtime(server: Server): WebSocketServer {
  wss = new WebSocketServer({ server, path: WS_PATH, maxPayload: MAX_CLIENT_FRAME_BYTES });
  wss.on('connection', (socket) => {
    alive.set(socket, true);
    socket.on('pong', () => alive.set(socket, true));
    socket.on('error', () => socket.terminate());
    send(socket, { type: 'hello' });
  });
  heartbeat = setInterval(() => {
    for (const socket of wss?.clients ?? []) {
      if (alive.get(socket) === false) {
        socket.terminate();
        continue;
      }
      alive.set(socket, false);
      socket.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();
  return wss;
}

function send(socket: WebSocket, event: RealtimeEvent): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
}

function broadcastEvent(event: RealtimeEvent): void {
  for (const socket of wss?.clients ?? []) send(socket, event);
}

/** Something in a trip changed (`reason` is a short hint such as "message" or "organized"). */
export function broadcast(tripId: ID, reason: string): void {
  broadcastEvent({ type: 'trip', tripId, reason });
}

/** The list of trips changed (a trip was created or imported). */
export function broadcastTrips(): void {
  broadcastEvent({ type: 'trips' });
}

/** The demo was reset: clients reload everything. */
export function broadcastReset(): void {
  broadcastEvent({ type: 'reset' });
}

export function clientCount(): number {
  return wss?.clients.size ?? 0;
}

export function closeRealtime(): Promise<void> {
  clearInterval(heartbeat);
  heartbeat = undefined;
  const server = wss;
  wss = undefined;
  if (!server) return Promise.resolve();
  for (const socket of server.clients) socket.terminate();
  return new Promise((resolve) => server.close(() => resolve()));
}
