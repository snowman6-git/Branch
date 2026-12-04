// 압축 미들웨어 — brotli (br) 우선, gzip/deflate 폴백
import type { Context, Next } from 'hono';

const ENCODING_TYPES = ['br', 'gzip', 'deflate'] as const;
type Encoding = (typeof ENCODING_TYPES)[number];

// text-ish + 압축 가능한 MIME (hono COMPRESSIBLE_CONTENT_TYPE_REGEX과 동일 패턴)
const COMPRESSIBLE = /^\s*(?:text\/(?!event-stream(?:[;\s]|$))[^;\s]+|application\/(?:javascript|json|xml|xml-dtd|ecmascript|dart|msgpack|postscript|rtf|tar|toml|vnd\.dart|vnd\.ms-fontobject|vnd\.ms-opentype|vnd\.msgpack|wasm|x-httpd-php|x-javascript|x-msgpack|x-ns-proxy-autoconfig|x-sh|x-tar|x-virtualbox-hdd|x-virtualbox-ova|x-virtualbox-ovf|x-virtualbox-vbox|x-virtualbox-vmdk|x-virtualbox-vhd|x-virtualbox-vmdk|x-www-form-urlencoded)|font\/(?:otf|ttf)|image\/(?:bmp|vnd\.adobe\.photoshop|vnd\.microsoft\.icon|vnd\.ms-dds|x-icon|x-ms-bmp)|message\/rfc822|model\/gltf-binary|x-shader\/x-fragment|x-shader\/x-vertex|[^;\s]+?\+(?:json|text|xml|yaml|msgpack))(?:[;\s]|$)/i;

function selectEncoding(acceptHeader: string | undefined): Encoding | undefined {
  if (!acceptHeader) return undefined;
  const accepts = new Map<string, number>();
  for (const part of acceptHeader.split(',')) {
    const [type, ...params] = part.split(';').map((s) => s.trim());
    let q = 1;
    for (const p of params) {
      const [k, v] = p.split('=').map((s) => s.trim());
      if (k === 'q') {
        const parsed = parseFloat(v);
        q = isNaN(parsed) ? 0 : parsed;
      }
    }
    accepts.set(type.toLowerCase(), q);
  }
  let best: { enc: Encoding; q: number } | undefined;
  for (const enc of ENCODING_TYPES) {
    const q = accepts.get(enc);
    if (q !== undefined && q > 0 && (!best || q > best.q || (q === best.q && ENCODING_TYPES.indexOf(enc) < ENCODING_TYPES.indexOf(best.enc)))) {
      best = { enc, q };
    }
  }
  if (best) return best.enc;
  const wildcard = accepts.get('*') ?? 0;
  if (wildcard > 0) return 'br';
  return undefined;
}

const VARY_ACCEPT_ENCODING = /(?:^|,)\s*accept-encoding\s*(?:,|$)/i;

function responseEncoding(enc: Encoding): 'brotli' | 'gzip' | 'deflate' {
  return enc === 'br' ? 'brotli' : enc;
}

// 항시 스트리밍되는 SSE와 같은 긴 라이브 스트림은 버퍼링 없이 압축만
function isStreamLike(contentType: string): boolean {
  return contentType.includes('text/event-stream');
}

export function compressMiddleware(options?: { threshold?: number }) {
  const threshold = options?.threshold ?? 1024;

  return async (c: Context, next: Next) => {
    await next();

    if (c.res.status === 206) return;
    if (c.res.headers.has('Content-Encoding')) return;
    if (c.res.headers.has('Transfer-Encoding')) return;
    if (!c.res.body) return;

    const contentType = c.res.headers.get('Content-Type') ?? '';

    // text-ish 압축 대상만 — SSE, 이미지, 폰트 등은 즉시 스킵
    if (!COMPRESSIBLE.test(contentType)) return;

    // no-transform — Cache-Control에 no-transform 있으면 건너뜀
    const cacheControl = c.res.headers.get('Cache-Control');
    if (cacheControl && /(?:^|,)\s*no-transform\s*(?:,|$)/i.test(cacheControl)) return;

    // Vary: Accept-Encoding
    const vary = c.res.headers.get('Vary');
    if (vary !== '*' && !VARY_ACCEPT_ENCODING.test(vary ?? '')) {
      c.header('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding');
    }

    const encoding = selectEncoding(c.req.header('Accept-Encoding'));
    if (!encoding) return;

    // SSE 등 라이브 스트림은 버퍼 없이 바로 압축 파이프
    if (isStreamLike(contentType)) {
      c.res = new Response(
        c.res.body.pipeThrough(new CompressionStream(responseEncoding(encoding))),
        c.res
      );
      c.res.headers.delete('Content-Length');
      c.res.headers.set('Content-Encoding', encoding);
      return;
    }

    const contentLengthHeader = c.res.headers.get('Content-Length');
    let size = contentLengthHeader ? Number(contentLengthHeader) : null;

    let buffer: ArrayBuffer | null = null;
    if (size === null) {
      // 한눈에 보고 — JSON/HTML 소형 응답은 버퍼링 비용 무시
      buffer = await new Response(c.res.body).arrayBuffer();
      size = buffer.byteLength;
    }

    if (size !== null && size < threshold) {
      // 작은 응답은 압축 효과 없거나 역효과 — 그대로 반환
      if (buffer) c.res = new Response(buffer, c.res);
      return;
    }

    const source = buffer ? new Response(buffer).body! : c.res.body!;

    c.res = new Response(
      source.pipeThrough(new CompressionStream(responseEncoding(encoding))),
      c.res
    );
    c.res.headers.delete('Content-Length');
    c.res.headers.set('Content-Encoding', encoding);

    // ETag 약화 (hono와 동일)
    const etag = c.res.headers.get('ETag');
    if (etag && !etag.startsWith('W/')) c.res.headers.set('ETag', `W/${etag}`);
  };
}
