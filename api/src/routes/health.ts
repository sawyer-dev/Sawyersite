import type { FastifyPluginAsync } from 'fastify';

export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get('/health', async () => ({ status: 'ok' }));

  app.get('/db-health', async (request, reply) => {
    try {
      await app.db.query('SELECT 1');
      return { status: 'ok' };
    } catch (error) {
      request.log.error(error, 'database health check failed');
      return reply.code(503).send({ status: 'error', message: 'Database unavailable.' });
    }
  });
};
