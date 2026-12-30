import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db/pool.js';
import { registerErrorHandlers } from './plugins/error-handler.js';
import { registerSecurity } from './plugins/security.js';
import { healthRoutes } from './routes/health.js';
import { notesRoutes } from './routes/notes.js';

export interface AppDeps {
  config: Config;
  db: Db;
}

export async function buildApp({ config, db }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.nodeEnv === 'test' ? false : { level: config.logLevel },
    trustProxy: config.trustProxy,
    bodyLimit: 16 * 1024,
  });

  app.decorate('db', db);
  app.addHook('onClose', async () => {
    await db.end();
  });

  registerErrorHandlers(app);
  await registerSecurity(app, config);

  // Add new route modules here; each is a self-contained plugin.
  await app.register(
    async (api) => {
      await api.register(healthRoutes);
      await api.register(notesRoutes);
    },
    { prefix: '/api' },
  );

  return app;
}
