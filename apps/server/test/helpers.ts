import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PERSONA_HEADER } from '@fairvoyage/shared';
import { setAIProviderForTests } from '../src/ai';
import { createApp } from '../src/app';
import { readConfig, setConfig } from '../src/config';
import { organizerIdle } from '../src/domain/organizer';
import { store } from '../src/store';

/** Demo AI, no snapshots, no .env: tests never depend on the developer's setup. */
export function useDemoConfig(): void {
  setConfig(readConfig({ AI_MODE: 'demo', PORT: '0' }));
  setAIProviderForTests(undefined);
}

export interface ApiResponse<T> {
  status: number;
  body: T;
  text: string;
  headers: Headers;
}

export interface TestServer {
  url: string;
  request<T = unknown>(method: string, path: string, options?: { as?: string; body?: unknown }): Promise<ApiResponse<T>>;
  close(): Promise<void>;
}

/** Fresh seed + the real Express app on a random local port. */
export async function startTestServer(): Promise<TestServer> {
  useDemoConfig();
  await organizerIdle();
  store.reset();
  const server = createServer(createApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  return {
    url,
    async request<T>(method: string, path: string, options: { as?: string; body?: unknown } = {}): Promise<ApiResponse<T>> {
      const response = await fetch(`${url}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(options.as ? { [PERSONA_HEADER]: options.as } : {}),
        },
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      });
      const text = await response.text();
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        body = undefined;
      }
      return { status: response.status, body: body as T, text, headers: response.headers };
    },
    async close() {
      await organizerIdle();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

export { organizerIdle };
