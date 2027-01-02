# Build and install the ReplyFlow Android app

ReplyFlow now has a native Android project generated with Capacitor. The APK packages the app's built web interface inside Android WebView; it is a real installable Android app, not just a browser link. Instagram's server-side automation still needs a publicly hosted API and Meta app setup (see [`SETUP.md`](./SETUP.md)). An APK by itself cannot receive Meta webhooks while the phone/app is closed.

## Easiest path: download an APK from GitHub Actions

This repository includes a manual Android build workflow. After the current branch is available on GitHub:

1. Open the [ReplyFlow Android APK workflow](https://github.com/Mahicouragw/Free-automations/actions/workflows/android-apk.yml).
2. Select **Run workflow** and choose the `arena/31874224-free-automations` branch.
3. For a demo APK, leave **api_base_url** blank. For server-connected builds, provide your deployed ReplyFlow API's public **HTTPS origin**, such as `https://your-api.example` (no `/api` suffix). Do not put secrets or access tokens in this field.
4. Click **Run workflow**. Wait until the build finishes successfully.
5. Open that completed run and download the **replyflow-android-debug-apk** artifact. Extract the ZIP; it contains `app-debug.apk`.
6. Transfer the APK to your Android phone, open it, and allow installation from that source if Android asks. You can also install it over USB with Android Platform Tools: `adb install -r app-debug.apk`.

A debug APK is suitable for personal testing. Do not distribute it as a production/release-signed app. Release distribution needs a protected signing keystore and a separate signed release workflow; never commit the keystore or passwords.

## Build locally with Android Studio

1. Install [Android Studio](https://developer.android.com/studio), including Android SDK Platform 36 and Android SDK Build-Tools, and install [Node.js 22](https://nodejs.org/en/download/).
2. If the API is deployed, create a root `.env.production` containing `VITE_API_BASE_URL=https://your-api.example`. Leave the value empty for demo-only mode. Never place Meta credentials in a Vite variable.
3. From the project folder run:

   ```bash
   npm ci
   npm run android:sync
   npm run android:open
   ```

4. In Android Studio, wait for Gradle sync, choose a device/emulator, and press **Run**. To create a debug APK, use **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
5. Or, from a terminal with JDK 21 and Android SDK installed:

   ```bash
   npm run android:sync
   npm run android:debug
   ```

   The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

### Clickable official setup links

- [Android Studio download](https://developer.android.com/studio)
- [Android Studio install guide](https://developer.android.com/studio/install)
- [Node.js 22 downloads](https://nodejs.org/en/download/)
- [Capacitor Android workflow](https://capacitorjs.com/docs/android)
- [GitHub Actions APK workflow](https://github.com/Mahicouragw/Free-automations/actions/workflows/android-apk.yml)
- [Meta for Developers](https://developers.facebook.com/)
- [Instagram API documentation](https://developers.facebook.com/docs/instagram-platform/)

## What works in the demo APK

The bundled UI opens as a native Android app and supports the demo workflow: sample Reels, create/edit/pause/delete automations, follower-gate configuration, test simulation, and local activity history. For API-connected Reels and durable rules, build with the deployed API origin. The current backend itself is still a demo/integration scaffold: it does not yet exchange OAuth codes, fetch live Instagram Reels, or send real comment replies/DMs. Complete the secure Meta integration and permissions in [`SETUP.md`](./SETUP.md) before expecting live Instagram automations.
