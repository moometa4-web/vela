# Vela Supabase Backend

1. Create a Supabase project.
2. Open the SQL editor and run `supabase/schema.sql`, `supabase/ads_schema.sql`, `supabase/security_hardening.sql`, and `supabase/apple_subscriptions.sql`.
3. Enable email/password sign-in in Supabase Auth.
4. In Auth -> URL Configuration, add the production web URL and the iOS callback URL to the redirect allow list:
   - `https://your-domain.com`
   - `com.vela.health://auth/callback`
5. For quick real-user testing without email delivery limits, disable email confirmation so signup is immediate. Re-enable email confirmation and SMTP later before a production launch that needs verified emails.
6. Configure a production SMTP provider in Supabase Auth -> SMTP Settings before enabling confirmation/password-reset emails for real production.
7. Enable Apple as an Auth provider in Supabase Auth for native Sign in with Apple.
8. Add these public client variables to the web/iOS build environment:

```env
NEXT_PUBLIC_VELA_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_VELA_SUPABASE_ANON_KEY=your-publishable-or-anon-key
NEXT_PUBLIC_VELA_AUTH_REDIRECT_URL=com.vela.health://auth/callback
NEXT_PUBLIC_VELA_API_URL=https://your-domain.com
```

Only the publishable/anon key belongs in the app. Never ship the Supabase secret/service-role key in the browser or iOS bundle.

## One-shot hosted setup

For hosted Supabase, add a Supabase personal access token and production SMTP values to `.env.local`, then run:

```sh
npm run supabase:setup
```

On macOS you can also copy the Supabase personal access token to the clipboard and run:

```sh
npm run supabase:auth:clipboard
```

This passes the token to the setup process without printing it or saving it in `.env.local`.

This applies `supabase/schema.sql`, `supabase/ads_schema.sql`, the iOS redirect allow list, email/password auth, password minimum length, and email auto-confirm for low-friction testing. It also configures SMTP when `VELA_SMTP_ADMIN_EMAIL`, `VELA_SMTP_HOST`, `VELA_SMTP_PORT`, `VELA_SMTP_USER`, and `VELA_SMTP_PASS` are present.

## Admin dashboard

The web-only admin dashboard is available at `/admin` when running the Next.js server. It is not exported into the iOS app bundle.

Add these private server variables to `.env.local` or your hosting provider:

```env
VELA_SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
VELA_ADMIN_EMAIL=owner@example.com
VELA_ADMIN_PASSWORD=your-admin-password
VELA_ADMIN_SESSION_SECRET=long-random-secret
VELA_ADMIN_ALLOWED_IPS=203.0.113.10,198.51.100.0/24
VELA_ADMIN_AUDIT_SALT=another-long-random-secret
NEXT_PUBLIC_VELA_BILLING_MODE=production
VELA_APPLE_BUNDLE_ID=com.vela.health
VELA_APPLE_PREMIUM_PRODUCT_ID=com.vela.health.premium.monthly
VELA_APPLE_EXPECTED_ENVIRONMENT=Production
```

Keep these values private. The service-role key bypasses row-level security and is used only by the server-side admin dashboard.
In production, `/admin` uses the admin email/password and an 8-hour signed session cookie.
Set `VELA_ADMIN_ALLOWED_IPS` to the public IPs that are allowed to open the admin dashboard; leave it blank only for local development.

## Deploy admin over HTTPS

Recommended Vercel setup:

1. Run `npx vercel` from the project root and link/create the project.
2. Add the private admin variables above in Vercel Project Settings → Environment Variables for Production.
3. Deploy with `npx vercel --prod`.
4. Open `https://your-domain/admin` and verify login, filtering, CSV export, and audit events.

The project includes `.vercelignore` so local secrets, iOS build files, and generated output are not uploaded.
`vercel.json` pins serverless functions near Supabase Singapore (`sin1`) and adds no-store/security headers for `/admin`.

The current app syncs sanitized app state with local-only photos stripped out, plus a public friend card. The schema also includes normalized tables for daily entries, private progress photos, notification history, and subscription verification so the backend can be hardened further before App Store release.

## App Store Connect checklist

- Enable Sign in with Apple on the App ID for `com.vela.health`, then enable the Apple provider in Supabase.
- Create an auto-renewable subscription product with product id `com.vela.health.premium.monthly`.
- Set the subscription price to 60 THB/month.
- Add an introductory offer: 1 month free trial for new subscribers.
- Set `NEXT_PUBLIC_VELA_API_URL` to the HTTPS domain that serves `/api/billing/apple/verify`, especially for iOS static builds.
- Run `supabase/apple_subscriptions.sql` before testing purchases; the server writes Apple verification metadata to `vela_subscriptions`.
- Keep `NEXT_PUBLIC_VELA_BILLING_MODE=production` for release builds so local preview trials cannot unlock Premium.
- StoreKit returns a signed transaction JWS from the iOS plugin. The server verifies the JWS signature/certificate chain, validates bundle/product/account, and writes authoritative entitlements.
- App Store Server Notifications V2 are still recommended later for renewal/refund updates while the app is not opened.
