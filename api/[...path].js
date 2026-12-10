/**
 * YKTPULSE Cinema — TMDB proxy for Vercel Functions.
 * Set TMDB_TOKEN in Vercel Project Settings → Environment Variables.
 * Never commit the token.
 */
const ALLOWED_ORIGIN = "https://yktpulse.github.io";
const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};

function allowedPath(path) {
  return path === "/3/search/multi" ||
    /^\/3\/find\/[A-Za-z0-9_-]+$/.test(path) ||
    path === "/3/discover/movie" ||
    path === "/3/discover/tv" ||
    /^\/3\/(movie|tv)\/\d+$/.test(path) ||
    /^\/3\/(movie|tv)\/\d+\/(credits|external_ids|watch\/providers|reviews)$/.test(path) ||
    /^\/3\/(movie|tv)\/\d+\/videos$/.test(path) ||
    /^\/3\/person\/\d+$/.test(path) ||
    /^\/3\/person\/\d+\/combined_credits$/.test(path) ||
    /^\/3\/tv\/\d+\/(season|episode)\/\d+$/.test(path);
}

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  Object.entries(cors).forEach(([key, value]) => res.setHeader(key, value));
  if (req.method === "OPTIONS") return res.status(204).end();
  if (origin && origin !== ALLOWED_ORIGIN) return res.status(403).send("Origin not allowed");
  if (req.method !== "GET") return res.status(405).send("Method not allowed");

  // Read the URL path directly. Vercel's req.query.path shape can vary
  // between catch-all routing and preview/production requests.
  const requestUrl = new URL(req.url || "/", "https://" + (req.headers.host || "localhost"));
  let path = requestUrl.pathname.replace(/^\/api(?=\/|$)/, "");
  if (!path) path = "/";

  if (path === "/health") {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      ok: true,
      service: "YKTPULSE TMDB proxy",
      imageProxy: true,
      tmdbConfigured: Boolean(process.env.TMDB_TOKEN)
    });
  }

  if (path.startsWith("/image/t/p/")) {
    const imagePath = path.slice("/image/t/p/".length);
    if (!/^(w185|w342|w500|w780|original)\/[A-Za-z0-9_./-]+$/.test(imagePath) || imagePath.includes("..")) {
      return res.status(400).send("Invalid image path");
    }
    try {
      const upstream = await fetch("https://image.tmdb.org/t/p/" + imagePath);
      if (!upstream.ok) return res.status(upstream.status).send("Poster unavailable");
      res.setHeader("Content-Type", upstream.headers.get("content-type") || "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400");
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.status(200).send(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      return res.status(502).send("Poster upstream unavailable");
    }
  }

  if (!allowedPath(path)) return res.status(404).send("Endpoint not allowed");
  if (!process.env.TMDB_TOKEN) return res.status(503).json({ error: "TMDB_TOKEN is not configured" });

  try {
    const target = new URL("https://api.themoviedb.org" + path);
    requestUrl.searchParams.forEach((value, key) => {
      target.searchParams.append(key, value);
    });
    const upstream = await fetch(target, {
      headers: { Authorization: "Bearer " + process.env.TMDB_TOKEN, Accept: "application/json" }
    });
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/json");
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.status(upstream.status).send(await upstream.text());
  } catch {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "TMDB upstream unavailable" });
  }
}
