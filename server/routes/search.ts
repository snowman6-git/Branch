import type { Hono } from 'hono';
import { listDocs, searchDocs, stats } from '../db';
import { serialize, isDocLocked } from '../lib/helpers';

export function registerSearchRoutes(app: Hono) {
  app.get('/api/health', (c) => {
    return c.json({ ok: true, db: 'sqlite', docs: listDocs().length });
  });

  app.get('/api/docs', (c) => {
    const summary = c.req.query('summary') === 'true';
    return c.json({ docs: listDocs({ summary }).map((r) => serialize(r, { locked: isDocLocked(c, r), summary })) });
  });

  app.get('/api/stats', (c) => c.json(stats()));

  app.get('/api/search', (c) => {
    const q = (c.req.query('q') ?? '').trim();
    const docs = q ? searchDocs(q) : listDocs();
    return c.json({ docs: docs.map((r) => serialize(r, { locked: isDocLocked(c, r) })) });
  });
}
