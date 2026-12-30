import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

interface ErrorBody {
  error: { code: string; message: string; details?: { path: string; message: string }[] };
}

export function registerErrorHandlers(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => {
    const body: ErrorBody = { error: { code: 'not_found', message: 'Route not found.' } };
    return reply.code(404).send(body);
  });

  app.setErrorHandler((error: FastifyError | ZodError, request, reply) => {
    if (error instanceof ZodError) {
      const body: ErrorBody = {
        error: {
          code: 'validation_error',
          message: 'Invalid request.',
          details: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      };
      return reply.code(400).send(body);
    }

    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      const body: ErrorBody = {
        error: { code: error.code || 'bad_request', message: error.message },
      };
      return reply.code(status).send(body);
    }

    // Details stay in the server log; clients only get a generic message.
    request.log.error(error);
    const body: ErrorBody = {
      error: { code: 'internal_error', message: 'Internal server error.' },
    };
    return reply.code(500).send(body);
  });
}
