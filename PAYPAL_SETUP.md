# Going live with PayPal

How it works now: the buyer is sent to PayPal, and only RangeCraft's server (never the browser) switches on a plan, export or AI credits, after PayPal confirms the money. Every payment is recorded in the Firestore `payments` collection, subscriptions in `billing`. Prices are held on the server (`server/paypal.ts`), so a buyer cannot change what they pay. Run `npx tsx tests/paypal.test.ts` to check the payment rules against a fake PayPal; it does not replace the sandbox checklist below.

Use **sandbox** (test money) first. Never commit `.env` or paste your PayPal secret into a chat.

1. **PayPal Business account.** At developer.paypal.com, open Apps & Credentials, choose Sandbox and create an app. Copy its Client ID and Secret.
2. Copy `.env.example` to `.env`. Set `PAYPAL_ENV=sandbox`, `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`.
3. **Create the plans (once):** `npm install`, then `npm run paypal:setup`. Copy the two printed lines into your settings.
4. **Deploy the app and server** with these settings stored as server secrets. Set `APP_URL` to your public https address and `NODE_ENV=production`. The app needs its Node server; static-only hosting will not work.
5. **Webhook:** in your PayPal app, add `https://YOUR-ADDRESS/api/paypal/webhook`. Subscribe to:
   - All `BILLING.SUBSCRIPTION.*` events
   - `PAYMENT.SALE.COMPLETED`, `PAYMENT.SALE.REFUNDED`, `PAYMENT.SALE.REVERSED`
   - `CHECKOUT.ORDER.APPROVED`
   - `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.CAPTURE.REVERSED`

   Copy the Webhook ID into `PAYPAL_WEBHOOK_ID`. Payments stay switched off until it is set. PayPal's webhook *simulator* will fail verification; test with real sandbox purchases.
6. **Server database access.** The server uses Google Application Default Credentials. Its service account needs access to Firestore (role: Cloud Datastore User) and Firebase Authentication in project `cobalt-hologram-vt8c4`. If it runs outside that project, grant the access there. Locally, point `GOOGLE_APPLICATION_CREDENTIALS` at a key file kept outside the repo.
7. **Publish `firestore.rules`** to the named database in `firebase-applet-config.json`, at the same time as the new code. The old code will not work with the new rules.
8. Firebase console: add your domain to Authentication's authorised domains.

## Sandbox test checklist
- [ ] Subscribe to Starter with a sandbox buyer; the plan appears after returning.
- [ ] Upgrade to Growth; the Starter subscription is cancelled in PayPal.
- [ ] Cancel from Billing; access stays until the period ends.
- [ ] Buy an export and an AI top-up; refresh the return page and confirm nothing is added twice.
- [ ] Buy, then close the tab before returning; the webhook still delivers it.
- [ ] Refund each in PayPal; access is removed. (Any refund, including a partial one, removes the whole item.)
- [ ] Start the free trial with a new, verified email.
- [ ] Sign up, sign in and save a plan (confirms the database rules).

Then repeat steps 1, 3 and 5 with **Live** credentials and set `PAYPAL_ENV=live`.

## Day to day
- Paid advisory services are recorded in the Firestore `payments` collection (`kind: "service"`). PayPal emails you when paid; contact the buyer and deliver.
- Check server logs for `ACTION NEEDED` (an old subscription that could not be cancelled automatically).
- Accounts that previously received a plan without paying are reset to free on their next sign-in. To give someone complimentary access, edit their `billing/{uid}` record, not `users/{uid}`.
