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
- Demo mode remains on. Rule editing and test actions are simulations; persistent rule storage, comment webhook processing, actual public replies/DMs, follower verification, and end-to-end live delivery are not implemented.
- A valid Meta setup must share exactly one Instagram account for this current build. The user must have a Business or Creator Instagram account and the Meta configuration must grant the appropriate access.

Run `npm test` and `npm run build` to check the project. See [CONNECT_INSTAGRAM.md](./CONNECT_INSTAGRAM.md) for the secure Meta and Vercel setup steps.
