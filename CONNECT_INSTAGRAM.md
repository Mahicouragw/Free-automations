# Connect the Unified Login token you generated

The Instagram app account connection is being done server-side; **never send the token in chat**, paste it into a browser field, commit it, or embed it in an APK.

## What is implemented now

- Server-side token config name: `META_ACCESS_TOKEN` (also accepts `IG_ACCESS_TOKEN`).
- `GET /api/instagram/account` asks Meta for Instagram professional accounts assigned to the Unified Login integration. It can use `IG_ACCOUNT_ID` if account lookup needs pinning.
- `GET /api/reels` uses the selected account ID to fetch owned Reel/video media.
- Demo mode starts on. The current API tests and frontend build pass without Meta credentials.

## Next setup steps after a secure backend is deployed

1. In the host's project environment settings—not in the APK or a client-side `VITE_` variable—add `META_ACCESS_TOKEN` with the token you copied from Meta. Choose **Production** and Preview only if you intentionally want to expose the same Meta account to test deployments.
2. Keep `DEMO_MODE=true` while verifying. Account/Reel reads can be tested with Demo mode still on, but writes remain simulated; do not set `DEMO_MODE=false` to enable automated sending because live comment delivery is not implemented yet.
3. Add `META_GRAPH_API_VERSION=v27.0` if you want to pin the default Graph API version; otherwise the server currently uses v27.0.
4. Open `/api/instagram/account` on the deployed API. A successful response lists the account username and account ID. If it reports no assigned account, check the Unified Login business configuration's Instagram assets/permissions, or set the `IG_ACCOUNT_ID` in the host settings and retry.
5. Open `/api/reels` to test read access. The current app will be extended to use these live Reels in its selector.

The dashboard-generated token may be a business integration/system-user token rather than the OAuth token described in older tutorials. Do not exchange it at an Instagram Login endpoint. Use the Meta API host and permissions that match **Unified Login**.

## Important limitations before sending

Fetching account/Reel data is only the first connection milestone. This repository does not yet persist automation rules across server restarts, process comment webhooks, send private replies/DMs or public replies, or support per-commenter follower status checks. The current webhook route is only a verification/signature receiver. Finish those pieces and test them before enabling any live action. Meta's messaging/private-reply rules and access review requirements apply.
