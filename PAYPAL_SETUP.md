# Going live with PayPal (RangeCraft AU)

Use **sandbox** (test accounts) first. Never commit `.env` or paste `PAYPAL_CLIENT_SECRET` into chat.

## 1. Create a PayPal REST App
1. Sign in to [PayPal Developer](https://developer.paypal.com) with your PayPal Business account.
2. Open **Apps & Credentials**, select **Sandbox** (or **Live** when ready for real AUD payments), and create an app.
3. Copy the **Client ID** and **Secret**.

## 2. Configure Server Secrets (AI Studio / `.env`)
Set these environment variables in your server Secrets (never prefix secrets with `VITE_`):
- `PAYPAL_ENV` = `sandbox` (or `live` for production)
- `PAYPAL_CLIENT_ID` = your PayPal REST Client ID
- `PAYPAL_CLIENT_SECRET` = your PayPal REST Secret
- `PAYPAL_WEBHOOK_ID` = *(optional)* Webhook ID from your PayPal Developer App
- `PAYPAL_STARTER_PLAN_ID` / `PAYPAL_GROWTH_PLAN_ID` = *(optional)* PayPal Billing Plan IDs

As soon as `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` are set and the server restarts, `/api/paypal/config` activates and the Checkout page renders official PayPal & Card Smart Buttons alongside server-verified PayPal Orders v2 capture (`/api/paypal/orders` & `/api/paypal/orders/:orderID/capture`).

## 3. Configure Webhooks (Recommended for Production)
In your PayPal Developer App, add a webhook URL pointing to:
`https://YOUR-DOMAIN/api/paypal/webhook`

Recommended events:
- `CHECKOUT.ORDER.APPROVED`
- `PAYMENT.CAPTURE.COMPLETED`
- `PAYMENT.CAPTURE.REFUNDED`
- `PAYMENT.CAPTURE.REVERSED`
- `BILLING.SUBSCRIPTION.*`

Copy the generated **Webhook ID** into `PAYPAL_WEBHOOK_ID`.

## 4. Verification Checklist
- [ ] Add one-off services, credits, exports, or a plan to `/cart` and review GST breakdown.
- [ ] Proceed to `/checkout`, confirm billing/ABN details, and complete a sandbox PayPal payment.
- [ ] Verify the server confirms `COMPLETED` capture in AUD and shows the itemized Tax Invoice.
- [ ] Refresh `/billing` and verify the invoice receipt is recorded under Billing & Plans.
- [ ] Start a 14-day Growth free trial with a verified email and verify instant Pro access.
