import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/pool.js';

const config = loadConfig();
const db = createDb(config.db, (error) => app.log.error(error, 'idle database client error'));
const app = await buildApp({ config, db });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down');
    app.close().then(
      () => process.exit(0),
      (error: unknown) => {
        app.log.error(error, 'error during shutdown');
        process.exit(1);
      },
    );
  });
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
