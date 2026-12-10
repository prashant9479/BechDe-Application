# BechDe Mobile App (`com.bechde.app`)

Production-ready OLX-style hyperlocal Indian classifieds Android & mobile app built with **Expo SDK 58 (React Native + TypeScript + Expo Router)** and a **$0/month production backend** on **Supabase Free Tier (Postgres + PostGIS + Auth + Realtime + Storage)** + **Vercel/Cloudflare Free Tier (`legal-web/`)**.

---

## 1. Zero-Cost Production Backend Setup (5 Minutes)

1. **Create a free Supabase project** at https://supabase.com (no credit card required).
2. Open **SQL Editor** in Supabase and run:
   - [supabase/migrations/0001_init_bechde.sql](supabase/migrations/0001_init_bechde.sql) (PostGIS spatial index, Full-Text + trigram search, RLS policies, Realtime chat, Storage buckets, and Play-compliant `delete_my_account` RPC)
   - [supabase/seed.sql](supabase/seed.sql) (6 bilingual OLX categories + dynamic JSONB schemas)
3. Copy `.env.example` to `.env` and fill in your Supabase URL & Anon Key:
   ```env
   EXPO_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
   EXPO_PUBLIC_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
   EXPO_PUBLIC_WEB_URL="https://your-site.vercel.app"
   ```
4. *(Optional)* In Supabase **Authentication → Providers**, enable Email OTP / Password (enabled by default).

---

## 2. Deploy the Free Legal & Account Deletion Portal (`legal-web/`)

Google Play Console requires public HTTPS URLs for your **Privacy Policy** and **Account Deletion** page:
- Deploy the static `legal-web/` folder for **$0/month** to **Vercel**, **Cloudflare Pages**, or **Netlify**.
- Your live URLs will be:
  - Privacy Policy: `https://<your-domain>/privacy.html`
  - Terms: `https://<your-domain>/terms.html`
  - Account Deletion: `https://<your-domain>/delete-account.html`

---

## 3. Run Locally on Android Emulator / Device

```powershell
npm.cmd run typecheck
npm.cmd test
npx.cmd expo run:android
```

---

## 4. Build a Signed Production `.aab` for Google Play Store (100% Free Locally)

1. Generate Android native project files (already configured via `app.json`):
   ```powershell
   npx.cmd expo prebuild --platform android
   ```
2. Generate your private upload keystore (keep this file safe and **never** commit it):
   ```powershell
   keytool -genkeypair -v -storetype PKCS12 -keystore bechde-upload-key.keystore -alias bechde-key -keyalg RSA -keysize 2048 -validity 10000
   ```
3. Configure signing in `android/gradle.properties` / `android/app/build.gradle` (or use `eas build --platform android --profile production` on Expo's free tier).
4. Build the release Android App Bundle locally with Gradle:
   ```powershell
   cd android
   .\gradlew.bat bundleRelease
   ```
   Output bundle: `android/app/build/outputs/bundle/release/app-release.aab`

5. Upload `app-release.aab` to **Google Play Console** → fill **Data Safety** (Account info, Location when-in-use, User photos, Messages — encrypted in transit, not sold, deletable in-app) → attach `privacy.html` & `delete-account.html` URLs → roll out via **Closed Testing** → **Production**!

---

## 5. Automatic GitHub APK Builds (Direct Phone Download)

The workflow [android-apk.yml](.github/workflows/android-apk.yml) automatically builds and publishes a fresh `BechDe-latest.apk` on every push to `main` (using the app's public client defaults, with optional GitHub Secrets overrides):

1. Push updates to `main`:
   ```powershell
   git push -u origin main --tags
   ```
2. *(Optional)* Override client env or provide a custom keystore under **Settings → Secrets and variables → Actions**:
   - `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_UPI_VPA`, `EXPO_PUBLIC_UPI_NAME`
   - `ANDROID_KEYSTORE_BASE64` *(optional custom keystore; otherwise CI caches a persistent preview keystore automatically)*
3. Download the latest APK directly on your Android phone (sign in to GitHub if the repo is private):
   `https://github.com/prashant9479/BechDe-Application/releases/download/latest-apk/BechDe-latest.apk`
