# YKTPULSE Cinema — TMDB proxy

This project is hosted on GitHub Pages, which cannot keep API credentials secret. The browser must call a small server-side proxy.

## Deploy the proxy (free Cloudflare Workers plan)

1. Sign in to Cloudflare and open **Workers & Pages**.
2. Create a Worker named `yktpulse-tmdb`.
3. Replace its starter code with the contents of `tmdb-worker.js`, then Deploy.
4. Open the Worker **Settings → Variables and Secrets**.
5. Add a secret named `TMDB_TOKEN` and paste the TMDB **API Read Access Token** as its value. Do not put the token in this repository or in browser code.
6. Copy the Worker URL, which looks like `https://yktpulse-tmdb.<your-subdomain>.workers.dev`.

The Worker only permits the TMDB search, movie/TV detail, and TV season/episode endpoints needed by this site, and allows browser requests from `https://yktpulse.github.io`.

## Connect the site

After deploying the Worker, set its URL as `TMDB_PROXY_URL` in `live-search.js` (the frontend will be switched to use this proxy in the next integration change). Do not add the TMDB token to `live-search.js`.
