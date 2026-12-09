# Vercel TMDB proxy for YKTPULSE Cinema

This is an optional API proxy for the GitHub Pages frontend. It is intentionally separate from the existing Cloudflare Worker: do not switch the live site until the Vercel deployment is verified from the target networks.

## What it does

- Proxies only the TMDB API endpoints used by the cinema site.
- Proxies TMDB poster images through `/api/image/t/p/...`.
- Keeps the TMDB bearer token in a Vercel environment variable; never commit it.
- Allows browser requests only from `https://yktpulse.github.io`.
- Exposes `/api/health` for a basic deployment check.

## Deploy

1. Import the public GitHub repository `yktpulse/yktpulse-cinema` into Vercel.
2. Select the **Hobby** plan only if this is a personal, non-commercial project and the current Vercel terms allow your use.
3. In Project Settings → Environment Variables, add:
   - Name: `TMDB_TOKEN`
   - Value: the existing TMDB API Read Access Token
   - Environments: Production (and Preview only if needed)
4. Deploy the project.
5. Check:
   - `https://YOUR-VERCEL-DOMAIN/api/health` should return JSON with `ok: true` and `tmdbConfigured: true`.
   - `https://YOUR-VERCEL-DOMAIN/api/3/search/multi?query=Inception&language=ru-RU` should return TMDB search JSON.
   - `https://YOUR-VERCEL-DOMAIN/api/image/t/p/w342/9gk7adHYeDvHkCSEqAvQNLV5Uge.jpg` should return an image (the sample path may be unavailable; use a known poster path if so).

## Important limitations

- Hobby is for personal, non-commercial use. Do not use it for a commercial project unless the applicable plan terms explicitly permit it.
- Free quotas and eligibility can change; review the current Vercel pricing and terms before deploying. Do not add a payment method or enable paid usage if avoiding charges is a requirement.
- A successful deployment does not prove availability from Russian ISPs. Test the health, search, and image URLs from a connection in Russia before changing the frontend.
- This function does not proxy video streams and does not change the embedded player.
- The current live site continues using the Cloudflare Worker until a separate, verified frontend cutover is approved.

## Rollback

No frontend changes are made by this scaffold. If deployment fails or is unreachable, simply leave the live site unchanged and do not configure a cutover.
