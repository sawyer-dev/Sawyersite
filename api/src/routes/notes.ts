import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

const createNoteSchema = z.strictObject({
  body: z.string().trim().min(1).max(500),
  author: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((value) => value || null),
});

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

interface NoteRow {
  id: string;
  body: string;
  author: string | null;
  created_at: Date;
}

function toNote(row: NoteRow) {
  return { id: row.id, body: row.body, author: row.author, createdAt: row.created_at };
}

export const notesRoutes: FastifyPluginAsync = async (app) => {
  app.get('/notes', async (request) => {
    const { limit, offset } = listQuerySchema.parse(request.query);
    const { rows } = await app.db.query<NoteRow>(
      `SELECT id, body, author, created_at
         FROM notes
        ORDER BY created_at DESC, id DESC
        LIMIT $1 OFFSET $2`,
      [limit, offset],
    );
    return { notes: rows.map(toNote), limit, offset };
  });

  app.post(
    '/notes',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { body, author } = createNoteSchema.parse(request.body);
      const { rows } = await app.db.query<NoteRow>(
        `INSERT INTO notes (body, author)
         VALUES ($1, $2)
         RETURNING id, body, author, created_at`,
        [body, author],
      );
      const row = rows[0];
      if (!row) throw new Error('Insert returned no row');
      return reply.code(201).send(toNote(row));
    },
  );
};
