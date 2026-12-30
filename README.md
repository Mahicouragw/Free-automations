# ReplyFlow

A responsive, dark-mode Instagram automation dashboard with an Android WebView wrapper. Demo mode supports sample Reels, building rules, simulated sends, and local activity history.

## Run locally

```bash
cp .env.example .env
npm ci
npm run dev
```

The Vite app proxies `/api` requests to Express on port 3001. Run `npm test` for the Graph API service tests and `npm run build` for a production frontend build.

## Instagram connection status

The first live-connection step is implemented for the app's **Unified Login** token. Set `META_ACCESS_TOKEN` in the server environment (never in the browser/APK); `GET /api/instagram/account` resolves assigned professional accounts and `GET /api/reels` fetches their Reel/video media. Optionally set `IG_ACCOUNT_ID` to pin and verify an account. When a token is configured, account endpoints require a single-owner password session (`REPLYFLOW_ADMIN_PASSWORD` plus `REPLYFLOW_SESSION_SECRET`). The access token is never returned to the browser. Vercel serverless routing is configured in `api/[...all].js` and `vercel.json`. See [SETUP.md](./SETUP.md) for the rest.

**Live comment-to-DM automation is not ready yet.** The webhook receiver verifies and acknowledges events but does not process rules or send DMs/replies. Rules and logs currently use in-memory API storage and local browser storage. Do not switch to live sending until persistent storage, auth/ownership controls, webhook deduplication/queueing, policy checks, delivery handling, and Meta end-to-end tests are complete.

## Android

See [ANDROID_APK.md](./ANDROID_APK.md) for the Android Studio/CLI steps and the GitHub Actions APK workflow. The APK contains only the frontend; API credentials stay server-side.
