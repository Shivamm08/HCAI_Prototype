import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type AIMode = 'demo' | 'anthropic' | 'openai-compatible' | 'off';
export const AI_MODES: readonly AIMode[] = ['demo', 'anthropic', 'openai-compatible', 'off'];

export interface AppConfig {
  /** HTTP port. Defaults to 8787 under `npm run dev`, otherwise 8080. */
  port: number;
  aiMode: AIMode;
  anthropic: { apiKey?: string; model?: string };
  openaiCompat: { baseUrl?: string; model?: string; apiKey?: string };
  /** When set, the store is persisted as JSON snapshots in this folder. */
  dataDir?: string;
  /** The built web app; served with an SPA fallback when it exists. */
  webDist: string;
  /** Folder with sample files such as the WhatsApp export. */
  samplesDir: string;
  /** Repository root (in Docker: /app). */
  rootDir: string;
}

// This file runs from apps/server/src (dev, tests) or is bundled into apps/server/dist,
// so the repository root is three levels up in both cases.
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(moduleDir, '../../..');

/** Values copied from .env.example may still carry an inline "# comment". */
function clean(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.replace(/\s+#.*$/, '').trim();
  return trimmed === '' ? undefined : trimmed;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  // npm sets npm_lifecycle_event to the running script, so `npm run dev` gets port 8787.
  const defaultPort = env.npm_lifecycle_event === 'dev' ? 8787 : 8080;
  const rawPort = clean(env.PORT);
  const port = rawPort === undefined ? defaultPort : Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be a port number, got "${env.PORT}"`);
  }

  const rawMode = (clean(env.AI_MODE) ?? 'demo').toLowerCase();
  const known = (AI_MODES as readonly string[]).includes(rawMode);
  if (!known) console.warn(`[config] Unknown AI_MODE "${rawMode}". Using demo.`);
  const aiMode = known ? (rawMode as AIMode) : 'demo';

  const dataDir = clean(env.DATA_DIR);
  return {
    port,
    aiMode,
    anthropic: { apiKey: clean(env.ANTHROPIC_API_KEY), model: clean(env.ANTHROPIC_MODEL) },
    openaiCompat: {
      baseUrl: clean(env.OPENAI_COMPAT_BASE_URL),
      model: clean(env.OPENAI_COMPAT_MODEL),
      apiKey: clean(env.OPENAI_COMPAT_API_KEY),
    },
    dataDir: dataDir ? path.resolve(dataDir) : undefined,
    webDist: path.resolve(clean(env.WEB_DIST) ?? path.join(ROOT_DIR, 'apps/web/dist')),
    samplesDir: path.resolve(clean(env.SAMPLES_DIR) ?? path.join(ROOT_DIR, 'samples')),
    rootDir: ROOT_DIR,
  };
}

/** Loads the repository's .env into process.env (existing variables win). */
export function loadDotEnv(file = path.join(ROOT_DIR, '.env')): boolean {
  if (!existsSync(file)) return false;
  try {
    process.loadEnvFile(file);
    return true;
  } catch (error) {
    console.warn(`[config] Could not read ${file}: ${(error as Error).message}`);
    return false;
  }
}

let current: AppConfig | undefined;

/** The active configuration (read from process.env on first use). */
export function getConfig(): AppConfig {
  current ??= readConfig();
  return current;
}

export function setConfig(next: AppConfig): void {
  current = next;
}

/** One line for the startup log. Never includes secrets. */
export function describeConfig(config: AppConfig): string {
  const model =
    config.aiMode === 'anthropic'
      ? config.anthropic.model
      : config.aiMode === 'openai-compatible'
        ? config.openaiCompat.model
        : undefined;
  const ai = `AI ${config.aiMode}${model ? ` · ${model}` : ''}`;
  const data = config.dataDir ? `snapshots in ${config.dataDir}` : 'in-memory data';
  return `${ai} · ${data}`;
}
