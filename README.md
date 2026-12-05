# Bloom Salon Studio — local demo

A React/Material UI salon management demo with an Express API and embedded PostgreSQL (PGlite). It ships with fictional customers, six role presets, two salons, three branches, and sample transactions. No PostgreSQL server, Docker, provider account, or secret is needed.

The [GitHub Pages walkthrough](https://vaishali2417.github.io/sms/) is a static preview; it does not host the API, database, or sign-in. To publish it, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The **Publish preview to GitHub Pages** workflow deploys on pushes to `main` or can be started manually. `npm run build:pages` builds just the walkthrough into `pages-dist`.

## Run the web demo

Install Node.js **22.13+** (or a newer supported LTS), then run these commands from the repository:

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. Select a demo role on the sign-in page. All seeded accounts use `BloomDemo!2026`.

| Role | Email | Try this |
| --- | --- | --- |
| Super admin | `admin@bloom.demo` | Create a salon; edit subscriptions and platform settings; review revenue across salons |
| Owner | `owner@bloom.demo` | Switch branches; view reports; run a campaign |
| Receptionist | `reception@bloom.demo` | Check in an appointment; bill a completed visit |
| Stylist | `stylist@bloom.demo` | Clock in; start a checked-in service; add a note |
| Inventory manager | `inventory@bloom.demo` | Find the low-stock wax; receive its purchase order |
| Customer | `customer@bloom.demo` | Book with the assistant, view points, or leave a review |

The web client is on port 5173, and the API is on port 3001. For a single server: `npm run build`, then `npm start`; open **http://127.0.0.1:3001**. Data persists in `.data` (override with `DEMO_DATA_DIR`). To start fresh, stop the server and launch it with a new empty data directory. Keep the server on loopback unless testing on a trusted device. The JWT signing key is ephemeral by default; restarting the API signs users out. Use only fictional details when testing.

## Demo walkthrough

1. **Phase 1 — Front desk:** As reception, open Appointments, pick the pending booking, confirm it, then check it in. As stylist, start and complete it. As reception, open Billing, record a simulated payment, and download the PDF. Completed visits are also seeded if you want to go straight to billing. Try `BLOOM10` for a demo coupon. Sign-up and password reset codes appear in the API terminal only.
2. **Phase 2 — Operations:** Receive the seeded wax order as inventory manager. As reception, open Memberships, select a customer, and activate a plan. Riya already has a Silver membership and 150 loyalty points. As owner, view reports or approve leave. As customer, leave a review on a seeded completed visit.
3. **Phase 3 — CRM:** As owner, queue a festival campaign on email, SMS, or WhatsApp. Riya is opted in. Select **Simulate delivery** to update the local outbox. Birthday and anniversary audiences match the current date; renewal matches the next 30 days.
4. **Phase 4 — Assistant and forecasts:** As customer, ask **“Book haircut tomorrow evening”**, then confirm the proposed slot. Ask for prices, hours, or membership details. Recommendations use visit history and the branch menu. In the owner reports, view busy hours, estimated staffing, and stock consumption based on a 28-day lookback.

### Mobile demo

The `mobile` folder contains an optional Expo React Native app for customers and stylists. Keep the web/API dev process running and use a second terminal:

```sh
cd mobile
npm ci
npm start
```

The default API address supports the Android emulator (`10.0.2.2`) and iOS simulator (`127.0.0.1`). For Expo Go on a phone, use a compatible Expo Go version, put both devices on a trusted private network, and set `EXPO_PUBLIC_API_URL` to `http://<computer-lan-ip>:3001` before starting Expo. Start the API with `HOST=0.0.0.0` only for this scenario; stop it afterward. In PowerShell, set environment variables with `$env:NAME = 'value'`. The mobile app supports booking and cancellation, the membership wallet, reviews, stylist attendance, notes, and service updates.

## Verification and limits

- `npm test` runs HTTP integration tests using a fresh in-memory PostgreSQL instance.
- `npm run build` builds the web client. From `mobile`, `npm run export:android` bundles Android JavaScript and assets.
- JWT and local one-time codes are implemented. The one-click demo role presets are **not OAuth**. There is no Google or Facebook sign-in, no live Razorpay/Paytm integration, no outbound messaging, and no external AI service.
- The assistant is rules-based, understands a limited set of phrases, and only books after confirmation. Forecasts are estimates, not a trained model. Assistant slots use India Standard Time; the web calendar displays the browser’s local time.
- GST PDFs are samples, not statutory tax documents. Recorded payments and memberships do not collect money. Subscription status is administrative demo data, not payment enforcement. Payroll is an estimate, not a disbursement.
- This is a single-process demo. Before using real customer data, replace seeded credentials and local OTP delivery, provision a production database and TLS, and add deployment, backups, monitoring, payment reconciliation, and operational controls.
