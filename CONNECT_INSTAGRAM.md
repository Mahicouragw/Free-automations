# Connect your Unified Login account

You created the Meta app and generated an Instagram professional-account token. **Never paste that token into chat or a browser form, include it in the APK, expose it as a `VITE_*` variable, or commit it to Git.**

## Backend work completed

- `META_ACCESS_TOKEN` is read server-side only.
- `GET /api/instagram/account` checks assigned Instagram professional accounts using the Unified Login token.
- `GET /api/reels` fetches your own Reel/video media.
- When a token is configured, the account API requires a private single-owner password session. It uses `REPLYFLOW_ADMIN_PASSWORD` and `REPLYFLOW_SESSION_SECRET`; the password session is an HttpOnly signed cookie.
- Vercel serverless entry and static frontend build are configured.
- Demo mode remains fail-closed; public comments and DMs are not sent.

## Secure host settings

After the Vercel project is deployed, add these in **Project → Settings → Environment Variables**. Do not put secret values in chat.

1. `META_ACCESS_TOKEN` — the token from Meta. Mark it Sensitive/Encrypted.
2. `REPLYFLOW_ADMIN_PASSWORD` — create a long unique password for your ReplyFlow sign-in.
3. `REPLYFLOW_SESSION_SECRET` — generate a separate random string at least 32 characters long.
4. `APP_ALLOWED_ORIGINS` — set to `capacitor://localhost,https://localhost` for the Android WebView.
5. Keep `DEMO_MODE` as `true`.
6. Later, before configuring webhooks, add `META_APP_SECRET` and a random `META_WEBHOOK_VERIFY_TOKEN`. Both must stay server-side.

If Meta's assigned-account lookup fails, the app may also need `IG_ACCOUNT_ID` configured in the same private settings. Do not add it unless the API response tells us to.

## Safe connection check

After the server variables are set and the Vercel deployment has been redeployed, open the site, sign in with your `REPLYFLOW_ADMIN_PASSWORD`, and check the account status. Or, while signed in, open these paths on the deployed host:

- `/api/health` — safe status (never returns a token).
- `/api/instagram/account` — should show your account username and ID, but never the token.
- `/api/reels` — should list your own Reel/video media.

If Meta returns `NO_ASSIGNED_INSTAGRAM_ACCOUNT`, verify that the same professional account is assigned to the Unified Login configuration that generated the token. If it returns a permissions error, inspect the configuration's permissions in Meta. Do not fix it by sharing a more privileged token.

## Still not live automation

This stage reads account/Reel data only. It does not persist rules durably, process comments into actions, send private replies/DMs or public replies, or check whether a commenter follows you. The webhook receiver currently only verifies and acknowledges events. Keep Demo mode on and do not expect automated messages until those features are finished and tested against Meta's current policy and permissions.
