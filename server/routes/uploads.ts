import type { Hono } from 'hono';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { UPLOADS_DIR, EXT_BY_MIME, MIME_BY_EXT, sniffImageMime } from '../lib/uploads';
import { requireAuth } from '../lib/session';

export function registerUploadRoutes(app: Hono) {
  app.post('/api/uploads', requireAuth(), async (c) => {
    let form: FormData;
    try { form = await c.req.formData(); } catch { return c.json({ error: 'multipart 형식이 필요해요.' }, 400); }
    const file = form.get('file');
    if (!(file instanceof File)) return c.json({ error: '파일이 필요해요.' }, 400);
    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) return c.json({ error: '파일은 5MB 이하여야 해요.' }, 400);
    const buffer = Buffer.from(await file.arrayBuffer());
    const sniffed = sniffImageMime(buffer);
    if (!sniffed || !EXT_BY_MIME[sniffed]) {
      return c.json({ error: '파일 내용이 지원하지 않는 이미지 형식이에요 (PNG/JPEG/GIF/WebP).' }, 400);
    }
    const ext = EXT_BY_MIME[sniffed];
    mkdirSync(UPLOADS_DIR, { recursive: true });
    const filename = `${Date.now()}-${randomBytes(6).toString('hex')}.${ext}`;
    writeFileSync(resolve(UPLOADS_DIR, filename), buffer);
    return c.json({ url: `/api/uploads/${filename}` }, 201);
  });

  app.get('/api/uploads/:filename', (c) => {
    const filename = c.req.param('filename');
    if (!/^[\w.-]+$/.test(filename) || filename.includes('..')) return c.json({ error: '잘못된 파일명이에요.' }, 400);
    const filePath = resolve(UPLOADS_DIR, filename);
    if (!filePath.startsWith(UPLOADS_DIR) || !existsSync(filePath)) return c.json({ error: '파일을 찾을 수 없어요.' }, 404);
    const ext = filename.split('.').pop() ?? '';
    const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
    const body = readFileSync(filePath);
    const headers: Record<string, string> = {
      'content-type': contentType,
      'cache-control': 'public, max-age=86400',
    };
    if (ext === 'svg') {
      headers['content-disposition'] = 'attachment';
      headers['content-security-policy'] = "script-src 'none'";
    }
    return new Response(body, { headers });
  });
}
