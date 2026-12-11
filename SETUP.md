# Live Instagram setup — step by step

**Do not paste access tokens, app secrets, or database service keys into chat, browser forms, source code, screenshots, or Git.** Put secrets only in local `.env` (excluded from Git) or your hosting provider's encrypted server-side environment settings. The APK/WebView contains only the public frontend; it must never contain Meta app secrets, access tokens, or Supabase service-role keys.

This repository is a safe demo plus integration scaffold, not a ready-to-message production integration. Meta access is subject to app review, permissions, account eligibility, messaging policies, and webhook subscription. The callback and event-to-send pipeline still need implementation and verification before live mode is used.

## Step 1 — Create a Meta app

1. Open [Meta for Developers](https://developers.facebook.com/) and sign in with the account that manages your Facebook Page and professional Instagram account.
2. Create an app and add the Instagram Graph API / Instagram API and Facebook Login products as applicable to the current Meta setup flow.
3. In **App settings → Basic**, copy the **App ID** into server variable `META_APP_ID` and the **App Secret** into `META_APP_SECRET`. Keep the secret server-only.
4. Add the app's Privacy Policy URL, Terms URL, app domains, and contact email before requesting review or switching app mode as Meta requires.

## Step 2 — Prepare Instagram and Page

1. Use an Instagram **Business or Creator** account; a personal account is not sufficient for this Graph API workflow.
2. Link it to the Facebook Page that the app user manages.
3. In Meta's Graph API Explorer / Business settings, identify the connected Instagram professional-account ID (`IG_ACCOUNT_ID`) and Facebook Page ID (`META_PAGE_ID`). These are IDs, not passwords, but keep them in server configuration.
4. Generate or obtain the appropriate user/page access token for your app and account, then set `META_ACCESS_TOKEN` server-side. Prefer the supported OAuth/token lifecycle and least privilege rather than manually pasting a short-lived test token. Implement expiration, refresh, revocation, and encrypted storage before production.

## Step 3 — Request the right permissions

Review the current Instagram API documentation for your app type and API version. The OAuth URL scaffold asks for these commonly relevant scopes: `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`, `pages_show_list`, and `pages_read_engagement`. Meta changes permission names, products, and eligibility; confirm these in the app dashboard and current docs before deploying. Advanced access / App Review and business verification may be required to serve accounts beyond app-role testers.

Comment retrieval/replies typically need the approved Instagram comment-management and account permissions. Instagram Messaging requires the applicable messaging permission and the recipient's eligibility / messaging window. A comment does **not** guarantee arbitrary free-form DM delivery: honor the current Meta messaging policy, rate limits, user consent, and supported reply window. An API approval is not granted just by setting environment variables.

## Step 4 — Set the OAuth redirect and public host

1. Deploy the API on a public HTTPS domain (not localhost), for example `https://replyflow.example`.
2. Set `META_REDIRECT_URI` to the exact URL `https://replyflow.example/api/auth/instagram/callback`.
3. Add that identical value in Meta's Facebook Login / OAuth **Valid OAuth Redirect URIs**, and add the domain to app domains / allowed hosts as required.
4. The current endpoint builds the authorization URL, but the callback deliberately returns 501. Before use, implement server-side `code` exchange, state/CSRF validation (including an HTTP-only session cookie), token encryption at rest, account selection/ownership checks, and a disconnect/revocation flow. Do not treat the current scaffold as completed OAuth.

## Step 5 — Configure the Instagram webhook

1. Choose a high-entropy random verify phrase yourself and set it as `META_WEBHOOK_VERIFY_TOKEN` on the API host. It is a verification secret, not the Meta App Secret.
2. In the Meta app dashboard, configure the callback URL `https://replyflow.example/api/webhooks/instagram` and enter the same verify phrase. Set `META_APP_SECRET` so POST signatures can be checked against `X-Hub-Signature-256`.
3. Subscribe to the Instagram `comments` webhook field (and `messages` only if the app uses Instagram Messaging). Subscribe the Instagram professional account to the app's webhook through the documented Graph API flow. Check current Meta documentation for version-specific object and field requirements.
4. Confirm GET verification responds with the supplied `hub.challenge`. The current POST receiver verifies a signature if the app secret is configured and logs the payload, but does **not** process events or send a DM/reply. Implement signature rejection whenever live mode is enabled, deduplication by Meta event ID, webhook retries, queueing, and asynchronous error/retry logs.
5. For each comment event, validate account/media/rule/keyword, prevent duplicate sends, enforce Meta's messaging window/policies, then call the approved comment-reply and messaging endpoints with server-side credentials. Record the result and handle errors/rate limits. Do not send a DM solely because an untrusted client supplied a comment.

## Step 6 — Follower-gate limitations

The standard Instagram Graph API does not generally expose a reliable “does this arbitrary commenter follow this professional account?” lookup. The app displays the gate as a requested condition, but in simulation marks the result `unknown` when gated. Verify current API eligibility, permissions, and any Meta-supported account-specific capability before promising follower-only delivery. If no supported check exists, disclose the limitation and fail closed or offer a clearly named manual/alternate gate; **never label unknown as following**.

## Step 7 — Database, hosting, and secrets

The current demo does not use a database or authentication service for the server; its API memory resets on restart, and demo preferences are local to the browser. To enable multi-user persistence, configure a database and auth provider (Supabase is optional here):

- `SUPABASE_URL`: project URL from Supabase **Project Settings → API**.
- `SUPABASE_SERVICE_ROLE_KEY`: service role key from that same page. It bypasses Row Level Security; keep it server-only. Prefer scoped server access/RLS and never expose it as a `VITE_*` value.
- Add user authentication, per-workspace authorization/RLS, encrypted token storage, audit logs, retention/deletion controls, and schema migrations. None are wired into this demo yet.
- On hosting (e.g. Render, Railway, Fly.io, or a Node-capable platform), add the variables from `.env.example` in the host's encrypted environment configuration, set `NODE_ENV=production`, build the Vite frontend, and expose the API on the host-provided port. The webhook URL needs public HTTPS.

## Values to prepare for a secure deployment

Use the host's secret manager rather than sending these here:

1. `META_APP_ID` — Meta Developers → App settings → Basic (app identifier).
2. `META_APP_SECRET` — same page → App Secret (secret; server only).
3. `META_ACCESS_TOKEN` — approved server-side user/page token for the connected professional account (secret; implement secure OAuth lifecycle before production).
4. `META_PAGE_ID` and `IG_ACCOUNT_ID` — the linked Facebook Page ID and Instagram professional account ID.
5. `META_WEBHOOK_VERIFY_TOKEN` — a random value you generate for webhook handshake (secret).
6. `META_REDIRECT_URI` — public HTTPS OAuth callback URL, exactly matching Meta's allowlist.
7. Optional database: `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (secret; server only), only after persistence/auth implementation.
8. `DEMO_MODE` — keep `true` until live integration, policy checks, and test-account approval are complete.
