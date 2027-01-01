# Connect Instagram with Meta Unified Login

ReplyFlow now uses Meta's OAuth authorization flow for Instagram. **There is no separate ReplyFlow password.** The website sends you to Meta so you can sign in there and approve access. Your Instagram password and Meta App Secret must never be entered in ReplyFlow or sent in chat.

## What works after connecting

- Meta returns an authorization code to ReplyFlow's server.
- The server exchanges it for a token, checks the shared Instagram account, and stores the token only inside an encrypted, HttpOnly cookie. Browser JavaScript never receives the token.
- The account and Reel read endpoints can then be tested.
- Demo mode stays on. Creating rules and testing them is simulation only; public comment replies, DMs, webhook-triggered automation, and follower checking are **not live yet**.
- A server-only TiDB Cloud adapter and migration are prepared for durable rules, activity history, and webhook deduplication. This storage is not active until a TiDB database is configured.

## One-time Meta setup

Use a Business or Creator Instagram account. In [Meta for Developers](https://developers.facebook.com/apps/), open your **Free Automations** app and its **Manage messaging & content on Instagram → Customize → API setup with Unified Login** area.

1. Create or edit a Unified Login configuration.
2. Share only the Instagram professional account you want ReplyFlow to use. This build expects exactly one account in the configuration.
3. Grant only the permissions the configuration requires. Account/Reel reads need `instagram_basic`; comment and messaging permissions are required for their future features, but those features remain disabled in ReplyFlow.
4. Add this exact OAuth redirect URL to the configuration:
   `https://replyflow-free-automations.vercel.app/api/auth/instagram/callback`
5. Save the configuration and note the **Meta App ID**, **App Secret**, and **configuration ID**. Do not paste the App Secret into chat.

Meta's [Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview/) explains account eligibility and permission/access requirements. If Meta says the app is in Development mode, the Instagram account must be an app/tester role account; other users may require App Review and Advanced Access.

## Add the settings privately in Vercel

Open [ReplyFlow's Vercel Environment Variables](https://vercel.com/numbersareplaying-1136s-projects/replyflow-free-automations/settings/environment-variables). Add these for **Production**:

| Variable | What to enter |
| --- | --- |
| `META_APP_ID` | Meta app ID for **Free Automations** |
| `META_APP_SECRET` | Meta App Secret; mark Sensitive/Encrypted |
| `META_INSTAGRAM_CONFIG_ID` | ID of the Unified Login configuration you created |
| `META_OAUTH_REDIRECT_URI` | `https://replyflow-free-automations.vercel.app/api/auth/instagram/callback` |
| `REPLYFLOW_SESSION_SECRET` | Long random value (32+ characters); keep its existing value if it is already strong |
| `DEMO_MODE` | `true` |

Do not add any of these as `VITE_*` variables. The existing `META_ACCESS_TOKEN` is no longer used as a sign-in method; OAuth supplies the authorized account token after the user approves Meta's dialog. After saving settings, redeploy the latest ReplyFlow production build so the server receives them.

### ReplyFlow storage

Create a TiDB Cloud Starter instance. ReplyFlow creates its prefixed tables automatically when connected, so you do not need to use SQL Editor. Copy the connection string from TiDB's **Connect** dialog targeting the existing `/test` database and save it as the sensitive, server-only Production variable `TIDB_DATABASE_URL` in Vercel. The connection string contains credentials; never paste it here, put it in the APK, or use a `VITE_*` name. TiDB is only storage; ReplyFlow's server owns the automation logic. The free plan has quotas, not unlimited storage; see the [official pricing/quota page](https://www.pingcap.com/tidb-cloud-starter-pricing-details/).

## Connect from the website

1. Open [ReplyFlow](https://replyflow-free-automations.vercel.app).
2. Choose **Connect Instagram** / **Continue with Instagram**.
3. Sign in on Meta's page, choose the intended Instagram professional account, and approve the requested access.
4. Return to ReplyFlow. The account and Reels should appear while **Demo mode** remains on.

If the connection fails, share only the short status message shown by ReplyFlow. Never send an Instagram password, access token, App Secret, OAuth code, or a screenshot of a browser Network request.

## Safety and unfinished work

- OAuth uses a state cookie to prevent cross-site request forgery; the callback rejects mismatched state.
- Access tokens are encrypted in an HttpOnly cookie, are not returned in API responses, and are not placed in the APK or frontend bundle.
- This release rejects a Meta configuration that shares zero or multiple Instagram accounts; configure one intended professional account.
- The comment webhook only acknowledges events today. Real comment-triggered DMs/public replies require durable automation storage, webhook signature checks and deduplication, correct Meta permissions, delivery-window and policy handling, and end-to-end testing. Follower status is not generally verifiable for arbitrary commenters. Keep Demo mode on until those parts are implemented and verified.
