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

**Live comment-to-DM automation is not ready.** Account/Reel reads and simulated workflows are supported after connecting. The webhook only acknowledges events; automation rules/logs are not durably stored, comments are not processed into real actions, and no public replies or DMs are sent. Follower status cannot generally be verified for arbitrary commenters. Keep Demo mode on until durable storage, webhook signature validation and deduplication, policy handling, and Meta end-to-end tests are complete.

## Android

See [ANDROID_APK.md](./ANDROID_APK.md) for build steps and the GitHub Actions APK workflow. The APK contains frontend assets only. Meta credentials stay server-side.
