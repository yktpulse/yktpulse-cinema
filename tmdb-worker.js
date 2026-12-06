
/**
 * YKTPULSE Cinema — TMDB proxy for Cloudflare Workers
 * Configure secret TMDB_TOKEN in Worker settings. Never commit the token.
 */
const ALLOWED_ORIGIN = "https://yktpulse.github.io";

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (origin && origin !== ALLOWED_ORIGIN) {
      return new Response("Origin not allowed", { status: 403, headers: cors });
    }

    if (request.method !== "GET") {
      return new Response("Method not allowed", { status: 405, headers: cors });
    }

    if (!env.TMDB_TOKEN) {
      return new Response(JSON.stringify({ error: "TMDB_TOKEN is not configured" }), {
        status: 503,
        headers: { ...cors, "Content-Type": "application/json" }
      });
    }

    const incoming = new URL(request.url);
    const path = incoming.pathname;

    const allowed =
      path === "/3/search/multi" ||
      path === "/3/discover/movie" ||
      path === "/3/discover/tv" ||
      /^\/3\/(movie|tv)\/\d+$/.test(path) ||
      /^\/3\/(movie|tv)\/\d+\/videos$/.test(path) ||
      /^\/3\/tv\/\d+\/(season|episode)\/\d+$/.test(path);

    if (!allowed) {
      return new Response("Endpoint not allowed", { status: 404, headers: cors });
    }

    const target = new URL("https://api.themoviedb.org" + path);

    for (const [key, value] of incoming.searchParams) {
      target.searchParams.set(key, value);
    }

    const upstream = await fetch(target.toString(), {
      headers: {
        Authorization: "Bearer " + env.TMDB_TOKEN,
        Accept: "application/json"
      }
    });

    const headers = new Headers(cors);
    headers.set("Content-Type", upstream.headers.get("Content-Type") || "application/json");
    headers.set("Cache-Control", "public, max-age=300");

    return new Response(upstream.body, {
      status: upstream.status,
      headers
    });
  }
};
