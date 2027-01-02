# ReplyFlow setup

## Local development

```bash
cp .env.example .env
npm ci
npm run dev
```

Use the website in Demo mode to build and simulate rules. The app does not send real replies or DMs yet. Do not set `DEMO_MODE=false`; the server intentionally rejects that until live automation is implemented and verified.

## Instagram connection

Production uses Meta Unified Login, not a separate ReplyFlow password. Follow [CONNECT_INSTAGRAM.md](./CONNECT_INSTAGRAM.md) to configure the Meta login callback and add the required server variables privately in Vercel. Never put an App Secret or access token in a `VITE_*` variable, the APK, source control, or chat.

The OAuth callback is:

```text
https://replyflow-free-automations.vercel.app/api/auth/instagram/callback
```

The exact callback must be registered in the Meta Unified Login configuration and set as `META_OAUTH_REDIRECT_URI` in Vercel. After changing production environment variables, redeploy so the function receives them.

## What is and is not implemented

- Meta Unified Login authorization and an encrypted HttpOnly session cookie are implemented in the server code.
- After a successful Meta authorization, ReplyFlow verifies the shared Instagram professional account and reads its Reels.
- Demo mode remains on. Rule editing and test actions are simulations; comment webhook processing, actual public replies/DMs, follower verification, and end-to-end live delivery are not implemented.
- A server-only TiDB Cloud adapter is present for durable per-account rules, activity history, and idempotent webhook-event records. It creates its ReplyFlow-prefixed tables automatically on first use, so no SQL-editor steps are required.
- To prepare storage, create a TiDB Cloud Starter instance and save its connection string as the sensitive **server-only** Vercel variable `TIDB_DATABASE_URL`. ReplyFlow explicitly selects its existing `test` database, so you do not need to select it in TiDB's connection panel. Never use a `VITE_` prefix or paste the connection string into chat. The SQL file in `database/tidb-migrations/` documents the schema but is not necessary to run manually.
- The free allowance is not unlimited: TiDB publishes a monthly free quota for row/column storage and request units; when a free quota is exhausted, operations may be throttled until the quota resets. See the [official quota details](https://www.pingcap.com/tidb-cloud-starter-pricing-details/).
- TiDB stores application state only. ReplyFlow remains responsible for automation logic; Meta's API/webhooks and a publicly reachable server are required to receive Instagram events. A valid Meta setup must share the intended Business or Creator account and grant the relevant permissions.

Run `npm test` and `npm run build` to check the project. See [CONNECT_INSTAGRAM.md](./CONNECT_INSTAGRAM.md) for the secure Meta and Vercel setup steps.
