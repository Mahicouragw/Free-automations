# ReplyFlow

A responsive, dark-mode Instagram comment-to-DM automation dashboard, built to work well on phones and inside a WebView. The repository starts in safe demo mode: explore sample Reels, configure automations, pause/edit/delete rules, test simulated sends, and inspect activity without contacting anyone.

## Run locally

```bash
cp .env.example .env
npm install
npm run dev
```

Open the Vite URL shown in the terminal. The Vite app proxies `/api` requests to the Express API on port 3001. Demo rules and logs are saved in the current browser's local storage. For deployment, build with `npm run build` and start the server with `NODE_ENV=production npm start`.

## Before going live

Read [SETUP.md](./SETUP.md) for the step-by-step Meta setup, required configuration, permission caveats, webhook setup, and a live-readiness checklist. Live Instagram delivery is deliberately **not** enabled by this scaffold: the OAuth callback and webhook receiver need production token exchange/storage, API event processing, and account/app approvals before they can safely message users. Do not turn off demo mode until those pieces are implemented and verified.

### Current integration boundary

- `GET /api/auth/instagram` constructs a server-side Meta OAuth URL when configured. Its callback is intentionally a 501 placeholder until secure code exchange and encrypted token persistence are implemented.
- `GET/POST /api/webhooks/instagram` provide the verification/signature-validation scaffold. The POST currently acknowledges and logs events; it does not send real replies or DMs.
- `/api/reels` and `/api/simulate` currently serve safe sample data and simulation; live Graph API media fetching and comment-to-DM delivery are not implemented.
- The follower gate is surfaced honestly: Instagram's standard APIs do not provide a general-purpose follower lookup for arbitrary commenters. Live eligibility/status must be confirmed for your account and the current Meta permissions; do not treat an unavailable check as verified-following.
- The API's sample rules/logs are in memory; browser demo state is persisted locally. A production deployment requires a durable database, auth, tenant isolation, encrypted token storage, rate limits, and webhook deduplication.
