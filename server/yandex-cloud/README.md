# YKTPULSE TMDB gateway — migration away from Cloudflare

This is the prepared replacement for the existing `yktpulse-tmdb` Worker. It uses Yandex Cloud Functions + API Gateway, so visitors reach a Russian-hosted API endpoint rather than `workers.dev`. No custom domain is required: Yandex issues an `apigw.yandexcloud.net` endpoint.

## Why this migration is needed

Cloudflare documents that Russian ISPs throttle connections to Cloudflare-protected services and that Cloudflare cannot fix ISP-level restrictions. Changing a Worker URL or adding a custom domain to Cloudflare does not solve that network-level problem.

## Files

- `index.js` — same API paths the cinema currently calls: `/3/...`, `/image/t/p/...`, and `/health`.
- `apigw.yaml` — API Gateway specification template. Replace both placeholder IDs before creating the gateway.

## One-time setup in Yandex Cloud

1. Create a Cloud Functions function named `yktpulse-tmdb`, runtime Node.js 22, entry point `index.handler`, and upload this `index.js`.
2. In the function environment variables, set `TMDB_TOKEN` to the same TMDB Bearer token currently stored in the Cloudflare Worker. Do not put it in GitHub or this repository.
3. Create a service account with `functions.functionInvoker` permission for that function. Copy its ID.
4. In `apigw.yaml`, replace `REPLACE_WITH_FUNCTION_ID` and `REPLACE_WITH_INVOKER_SERVICE_ACCOUNT_ID`, then create an API Gateway from this specification.
5. Make sure the function allows the API Gateway service account to invoke it. The API Gateway URL will look like `https://<gateway-id>.apigw.yandexcloud.net`.

## Cutover

Do not change the live site to the new endpoint until the gateway health check returns `ok: true` and a real TMDB search plus a poster image have been verified. After that, update the API base in `index.html`, `live-search.js`, and `title.js` together. Keep the existing Cloudflare Worker as rollback until the new endpoint passes checks.

## Important limits

This migration moves the API and poster proxy endpoint to Yandex Cloud. It does not make third-party video hosts accessible if an ISP or the host blocks them. It also cannot guarantee that TMDB's upstream servers are reachable from Yandex Cloud at all times. Test the function before switching production.
