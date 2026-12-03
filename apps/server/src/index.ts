import http from 'node:http';
import { createApp } from './app';
import { describeConfig, loadDotEnv, readConfig, setConfig } from './config';
import { attachRealtime, closeRealtime, WS_PATH } from './realtime';
import { store } from './store';

// Entry point: reads the configuration, loads the data (snapshot or seed) and starts
// the HTTP server with the API, the web app (when built) and the WebSocket at /ws.

function main(): void {
  loadDotEnv();
  const config = readConfig();
  setConfig(config);

  const loaded = store.init({ dataDir: config.dataDir });
  const server = http.createServer(createApp({ webDist: config.webDist }));
  attachRealtime(server);

  server.on('error', (error: NodeJS.ErrnoException) => {
    const hint = error.code === 'EADDRINUSE' ? ` Port ${config.port} is in use; set PORT to another port.` : '';
    console.error(`[server] Could not start: ${error.message}.${hint}`);
    process.exit(1);
  });

  server.listen(config.port, () => {
    const data = loaded === 'snapshot' ? 'restored the last snapshot' : 'loaded the demo data';
    console.log(`FairVoyage is running on http://localhost:${config.port} (WebSocket ${WS_PATH}; ${describeConfig(config)}; ${data})`);
  });

  let closing = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (closing) return;
    closing = true;
    console.log(`[server] ${signal}: saving and shutting down.`);
    store.flush();
    void closeRealtime();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
