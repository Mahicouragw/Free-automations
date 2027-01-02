# ReplyFlow

A responsive Instagram automation dashboard with a safe Demo/Simulation mode. Demo mode supports sample Reels, building comment-to-DM rules, simulated sends, and local activity history. The Android package is a WebView wrapper, not a native implementation; see [ANDROID_APK.md](./ANDROID_APK.md).

## Run locally

```bash
cp .env.example .env
npm ci
npm run dev
```

The Vite app proxies `/api` requests to Express on port 3001. Run `npm test` for backend and OAuth regression tests and `npm run build` for a production frontend build.

## Instagram connection

Production connection uses **Meta Unified Login**. There is no separate ReplyFlow password. The server starts Meta OAuth, validates a CSRF state value, exchanges the authorization code server-side, and puts the Instagram access token in an encrypted HttpOnly cookie. The token is never returned to page JavaScript or embedded in the APK. Configure the Meta App ID, App Secret, Unified Login configuration ID, exact callback URI, and session secret privately; see [CONNECT_INSTAGRAM.md](./CONNECT_INSTAGRAM.md).

The exact OAuth callback is `https://replyflow-free-automations.vercel.app/api/auth/instagram/callback`. Configure it in Meta and in Vercel's `META_OAUTH_REDIRECT_URI` variable.

## Automation status

**Live comment-to-DM automation is not ready.** Account/Reel reads and simulated workflows are supported after connecting. A server-only TiDB Cloud adapter and SQL migration now provide the foundation for per-account rules, activity history, and webhook-event deduplication, but they are inactive until a dedicated TiDB database is configured. The webhook still does not process comments into real actions, and no public replies or DMs are sent. Follower status cannot generally be verified for arbitrary commenters. Keep Demo mode on until storage is configured, the webhook processor and Meta delivery are implemented, and end-to-end tests pass. TiDB is storage only; automation logic remains in ReplyFlow. Meta's API and a public server are unavoidable for Instagram events.

## Android

See [ANDROID_APK.md](./ANDROID_APK.md) for build steps and the GitHub Actions APK workflow. The APK contains frontend assets only. Meta credentials stay server-side.
