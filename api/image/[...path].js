/** YKTPULSE Cinema — dedicated TMDB image proxy. */
const ALLOWED_ORIGIN = "https://yktpulse.github.io";
const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};
export default async function handler(req, res) {
  Object.entries(cors).forEach(([key, value]) => res.setHeader(key, value));
  if (req.method === "OPTIONS") return res.status(204).end();
  const origin = req.headers.origin || "";
  if (origin && origin !== ALLOWED_ORIGIN) return res.status(403).send("Origin not allowed");
  if (req.method !== "GET" && req.method !== "HEAD") return res.status(405).send("Method not allowed");
  const parts = Array.isArray(req.query.path) ? req.query.path : String(req.query.path || "").split("/").filter(Boolean);
  const imagePath = parts.join("/");
  if (!/^t\/p\/(w185|w342|w500|w780|original)\/[A-Za-z0-9_./-]+$/.test(imagePath) || imagePath.includes("..") || imagePath.includes("\\")) return res.status(400).send("Invalid image path");
  try {
    const upstream = await fetch("https://image.tmdb.org/" + imagePath, { method: req.method, headers: { Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8" }, signal: AbortSignal.timeout(12000) });
    if (!upstream.ok) { res.setHeader("Cache-Control", "no-store"); return res.status(upstream.status).send("Poster unavailable"); }
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "image/jpeg");
    const length = upstream.headers.get("content-length"); if (length) res.setHeader("Content-Length", length);
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method === "HEAD") return res.status(200).end();
    return res.status(200).send(Buffer.from(await upstream.arrayBuffer()));
  } catch { res.setHeader("Cache-Control", "no-store"); return res.status(502).send("Poster upstream unavailable"); }
}
