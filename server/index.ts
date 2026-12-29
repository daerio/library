import { createApp } from './app.js';

const { app, config, close } = createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(`[server] Bokhyllan running on http://${config.host}:${config.port} (${config.nodeEnv})`);
  console.log(`[server] Data directory: ${config.dataDir}`);
});

function shutdown(signal: string): void {
  console.log(`[server] Received ${signal}, shutting down...`);
  server.close(() => {
    close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
