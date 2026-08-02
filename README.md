# HaloBid — Live Lane Auctions

Copart-style live auction platform under the Halo brand. Scheduled events, one lot at a time, a draining gold counter that resets on every bid, hammer falls on the final bidder. Paystack handles bidder deposits and winner invoices.

**Stack:** React 19 + Vite + Tailwind (Netlify) · Express + better-sqlite3 + Socket.IO (Railway) · Paystack (GHS)

## How it works

1. Users register as **seller** or **bidder** → status `pending`.
2. **Super admin** (seeded from env) verifies users and approves listed items.
3. Admin schedules **events** with a date/time; sellers submit lots into upcoming events.
4. At start time, admin opens the lane from the event's live page. Lots run one at a time: 30s opening window, every bid resets the clock to 15s, SOLD/PASSED stamp, then next lot.
5. Bidders must pay a one-time **refundable deposit** (Paystack) before their paddle works.
6. Winners get an invoice on their dashboard and settle with Paystack. Sellers see hammer price and payment status.

## Deploy — single path

### 1. Push to GitHub

```bash
cd halobid
git init
git add .
git commit -m "HaloBid v1"
gh repo create arkohb/halobid --private --source=. --push
```

(Or create the repo on github.com and `git remote add origin ... && git push -u origin main`.)

### 2. Backend on Railway

1. Railway → New Project → Deploy from GitHub → pick `halobid`, set **Root Directory = `server`**.
2. Add a **Volume** mounted at `/data` (keeps SQLite through redeploys).
3. Variables:

```
JWT_SECRET=<64 random chars>
CLIENT_URL=https://<your-site>.netlify.app
ADMIN_EMAIL=you@halobid.app
ADMIN_PASSWORD=<strong password>
PAYSTACK_SECRET_KEY=sk_live_or_test_...
DEPOSIT_AMOUNT=300
DB_PATH=/data/halobid.db
# Optional — enables SMS alerts (outbid, wins, escrow, lane reminders):
TERMII_API_KEY=
TERMII_SENDER=HaloBid
```

4. Deploy → copy the public URL (e.g. `https://halobid-production.up.railway.app`).

### 3. Frontend on Netlify

1. Netlify → Add new site → Import from GitHub → pick `halobid`, set **Base directory = `client`**. `netlify.toml` handles build command, publish dir, and SPA redirects.
2. Environment variable: `VITE_API_URL=https://<railway-url>`.
3. Deploy, then go back to Railway and set `CLIENT_URL` to the final Netlify URL (needed for CORS and Paystack callback).

### 4. Paystack

- Dashboard → Settings → API Keys: copy the secret key into Railway.
- Test cards work in test mode; switch to live keys when ready.
- Payment verification happens on the `/pay/callback` redirect — no webhook required, but you can add `POST /api/payments/webhook` later for belt-and-braces.

## Local development

```bash
# terminal 1
cd server && npm install && cp .env.example .env && npm run dev
# terminal 2
cd client && npm install && npm run dev
```

Sign in as the seeded admin (env credentials) to verify users, approve lots, and open lanes.

## Auction engine knobs (`server/src/live.js`)

- `FIRST_LOT_MS` — opening window per lot (30s)
- `BID_WINDOW_MS` — clock reset on every bid (30s — one full ring rotation)
- `PAUSE_MS` — SOLD/PASSED stamp duration between lots (7s)
- `nextIncrement()` — Copart-style bid ladder in GHS

## Note before taking real money

Holding buyer deposits and settling seller payouts can fall under Bank of Ghana payment-service rules (same Act 987 consideration as your escrow projects). Worth a regulatory check before going live with real funds.

## Ship HaloBid as a real Android app (no browser)

The PWA is already installable from Chrome, but to distribute an APK directly (WhatsApp, your site) or publish on Google Play:

1. Deploy the latest client, then go to **pwabuilder.com**, paste `https://halobid.netlify.app`, and click **Package for Stores → Android**.
2. Set Package ID to `com.halo.halobid`, app name **HaloBid**. Download the package — you get an `.apk` (share/sideload directly) and an `.aab` (upload to Google Play Console, one-time $25 developer fee).
3. PWABuilder shows a **SHA-256 signing fingerprint**. Paste it into `client/public/.well-known/assetlinks.json` (replacing the placeholder), commit, and redeploy — this makes the Android app run fullscreen with no browser bar.
4. Every future feature ships instantly: the app is a shell around the live site, so pushing to GitHub updates the installed app too. No re-publishing.

iPhone users: **Share → Add to Home Screen** installs it today; a native App Store build (via Capacitor) is a later step if demand justifies Apple's $99/yr.
