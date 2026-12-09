'use strict';

/**
 * YKTPULSE TMDB gateway for Yandex Cloud Functions.
 * Keeps the browser away from TMDB hosts and returns posters through a RU-hosted endpoint.
 * Set TMDB_TOKEN as a function environment variable; never commit the token.
 */
const ORIGIN = 'https://yktpulse.github.io';
const cache = new Map();
const CACHE_LIMIT = 250;

function response(statusCode, body, contentType = 'application/json; charset=utf-8', extra = {}) {
  const headers = {
    'Access-Control-Allow-Origin': ORIGIN,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'Content-Type': contentType,
    ...extra
  };
  return { statusCode, headers, body, isBase64Encoded: false };
}

function json(statusCode, data, extra = {}) {
  return response(statusCode, JSON.stringify(data), 'application/json; charset=utf-8', extra);
}

function allowedPath(path) {
  return path === '/3/search/multi' ||
    /^\/3\/find\/[A-Za-z0-9_-]+$/.test(path) ||
    path === '/3/discover/movie' ||
    path === '/3/discover/tv' ||
    /^\/3\/(movie|tv)\/\d+$/.test(path) ||
    /^\/3\/(movie|tv)\/\d+\/(credits|external_ids|watch\/providers)$/.test(path) ||
    /^\/3\/(movie|tv)\/\d+\/videos$/.test(path) ||
    /^\/3\/tv\/\d+\/(season|episode)\/\d+$/.test(path);
}

module.exports.handler = async function (event) {
  const method = String(event.httpMethod || event.requestContext?.httpMethod || 'GET').toUpperCase();
  const rawUrl = event.url || event.path || '/health';
  const url = new URL(rawUrl, 'https://yktpulse-api.invalid');
  const path = url.pathname;
  const origin = event.headers?.Origin || event.headers?.origin || '';

  if (origin && origin !== ORIGIN) return json(403, { error: 'Origin not allowed' });
  if (method === 'OPTIONS') return response(204, '');
  if (method !== 'GET') return json(405, { error: 'Method not allowed' });

  if (path === '/' || path === '/health') {
    return json(200, {
      ok: true,
      service: 'YKTPULSE TMDB gateway',
      imageProxy: true,
      tmdbConfigured: Boolean(process.env.TMDB_TOKEN)
    }, { 'Cache-Control': 'no-store' });
  }

  if (path.startsWith('/image/t/p/')) {
    const imagePath = path.slice('/image/t/p/'.length);
    if (!/^(w342|w500|w780|original)\/[A-Za-z0-9_./-]+$/.test(imagePath) || imagePath.includes('..')) {
      return json(400, { error: 'Invalid image path' });
    }
    const key = 'image:' + imagePath;
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) {
      return { statusCode: 200, headers: { ...cached.headers, 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }, body: cached.body, isBase64Encoded: true };
    }
    try {
      const upstream = await fetch('https://image.tmdb.org/t/p/' + imagePath, { signal: AbortSignal.timeout(9000) });
      if (!upstream.ok) return json(upstream.status, { error: 'Poster unavailable' }, { 'Cache-Control': 'no-store' });
      const bytes = Buffer.from(await upstream.arrayBuffer());
      const contentType = upstream.headers.get('Content-Type') || 'image/jpeg';
      const headers = {
        'Access-Control-Allow-Origin': ORIGIN,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
        'X-Content-Type-Options': 'nosniff'
      };
      const body = bytes.toString('base64');
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
      cache.set(key, { body, headers, expires: Date.now() + 86400000 });
      return { statusCode: 200, headers, body, isBase64Encoded: true };
    } catch {
      return json(502, { error: 'Poster upstream unavailable' }, { 'Cache-Control': 'no-store' });
    }
  }

  if (!allowedPath(path)) return json(404, { error: 'Endpoint not allowed' });
  const token = process.env.TMDB_TOKEN;
  if (!token) return json(503, { error: 'TMDB_TOKEN is not configured' });

  const target = new URL('https://api.themoviedb.org' + path);
  for (const [key, value] of url.searchParams) target.searchParams.set(key, value);
  const cacheKey = 'api:' + target.toString();
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return response(200, cached.body, 'application/json; charset=utf-8', { 'Cache-Control': 'public, max-age=300' });
  }

  try {
    const upstream = await fetch(target, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      signal: AbortSignal.timeout(9000)
    });
    const body = await upstream.text();
    const headers = { 'Cache-Control': 'public, max-age=300' };
    if (upstream.ok) {
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
      cache.set(cacheKey, { body, expires: Date.now() + 300000 });
    }
    return response(upstream.status, body, upstream.headers.get('Content-Type') || 'application/json; charset=utf-8', headers);
  } catch {
    return json(502, { error: 'TMDB upstream unavailable' }, { 'Cache-Control': 'no-store' });
  }
};
