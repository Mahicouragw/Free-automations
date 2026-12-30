# Connect your Instagram account safely

## What you have already done

You created the **Free Automations** Meta app, selected **API setup with Unified login**, and generated an access token for your Instagram professional account. That token is a password-like secret. **Do not paste it into this chat, a screenshot, the APK, a Vite `VITE_*` variable, GitHub, or a public URL.** If it was exposed, revoke it in Meta and generate a replacement.

Meta's [Instagram Platform](https://developers.facebook.com/docs/instagram-platform/) supports professional Business and Creator accounts. Unified Login uses the `graph.facebook.com` Graph API host and may expose assigned Instagram accounts to the token.

## Current code milestone

The server now has a first, read-only connection path:

- `GET /api/instagram/account` checks the server-side token and discovers assigned Instagram professional accounts. Optionally set `IG_ACCOUNT_ID` if Meta returns more than one or automatic discovery is unavailable.
- `GET /api/reels` requests the account's media and returns Reel/video items for the selector.
- `META_ACCESS_TOKEN` is used only in a server-side Authorization header. It is never sent back to the browser.
- Read-only account/Reel checks can run while Demo mode remains enabled. Any sending remains blocked; the webhook currently only verifies and acknowledges requests.

## Private server settings to prepare

The code is not yet deployed as ReplyFlow's production API, so there is currently **no ReplyFlow settings page where you should paste the token**. When we deploy the backend, add the following from the host's private Environment Variables page:

1. `META_ACCESS_TOKEN` — the token you just generated. Store as an encrypted/sensitive server secret.
2. `META_APP_SECRET` — from [Meta App settings → Basic](https://developers.facebook.com/apps/), required later to verify signed webhook requests. Never expose this in the frontend.
3. `META_WEBHOOK_VERIFY_TOKEN` — a random phrase you create, to be used for Meta's webhook handshake. It is not the App Secret.
4. `IG_ACCOUNT_ID` — optional. First try automatic account discovery; only set this if the server asks for it.
5. `META_GRAPH_API_VERSION=v27.0` — optional pin; the code currently defaults to this.
6. Keep `DEMO_MODE=true`. Do not set it false; live rule execution has deliberately not been implemented.

No need to send any values here. We will provide the exact host/project click path after the API deployment exists. For local development only, put these in your ignored `.env` file at the repository root.

## Test once the API is deployed

Open these routes on the API's public HTTPS host:

- `https://YOUR-API-HOST/api/health` — should respond with JSON and Demo mode on.
- `https://YOUR-API-HOST/api/instagram/account` — should show `connected: true` and your connected account username (it does not return the token).
- `https://YOUR-API-HOST/api/reels` — should return your account's own Reel/video media.

If you see `NO_ASSIGNED_INSTAGRAM_ACCOUNT`, check that the same professional Instagram account is assigned to the Unified Login configuration that produced the token. If you see an OAuth/permission error, inspect that configuration's granted permissions in Meta; do not solve it by posting a more privileged token into chat.

## Meta setup links

- [Meta apps dashboard](https://developers.facebook.com/apps/)
- [Meta Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/)
- [Create/configure an Instagram app](https://developers.facebook.com/docs/instagram-platform/create-an-instagram-app/)
- [Instagram API access tokens](https://developers.facebook.com/docs/instagram-platform/reference/access_token/)

## Not live yet

This connection milestone only reads the account and Reels. It does **not** yet persist automation rules on the backend, process comment webhooks, send public comment replies/private replies/DMs, or implement follower verification. Standard Instagram APIs generally cannot verify whether an arbitrary commenter follows the account; an unknown check must never be described as passing. We must implement durable rules, authenticated account ownership, webhook event deduplication, compliant private-reply/send logic, error handling, and test the full workflow before enabling any live sends. Keep Demo mode on until that work and Meta permission review are complete.
