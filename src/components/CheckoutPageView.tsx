import React, { useEffect, useMemo, useRef, useState } from 'react';
import { loadScript, type PayPalButtonsComponent } from '@paypal/paypal-js';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ExternalLink,
  FileCheck,
  Lock,
  Minus,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import type {
  AppTab,
  CheckoutLineItem,
  CheckoutPlanType,
  OrderReceipt,
  UserProfile,
} from '../types';
import { resolveCatalogItem, computeAudGstBreakdown } from '../shared/commercialCatalog';
import {
  capturePayPalCheckoutOrder,
  createPayPalCheckoutOrder,
  getPayPalConfig,
  isGuestUser,
  startFreeTrial,
  type BillingProfileInput,
  type PayPalRuntimeConfig,
} from '../lib/billing';
import { canClaimFreeTrial } from '../utils/entitlements';
import { trackBeginCheckout } from '../utils/analytics';
import { RangeCraftLogo } from './RangeCraftLogo';
import type { PendingProductImportInfo } from '../shared/planLimits';

interface CheckoutPageViewProps {
  exportId: string;
  itemName: string;
  initialPlanType: CheckoutPlanType;
  returnTab: AppTab;
  user: UserProfile | null;
  onBack: () => void;
  onRequireAuth: (isTrialIntent?: boolean) => void;
  onTrialStarted: () => void;
  onPaymentCaptured?: (
    updatedFields: Partial<UserProfile>,
    purchaseLabel: string,
    receipt: OrderReceipt
  ) => void;
  onPaymentSuccess?: (
    updatedFields: Partial<UserProfile>,
    purchaseLabel: string,
    isGuest: boolean,
    receipt?: OrderReceipt
  ) => void;
  onOpenContact?: () => void;
  pendingImportInfo?: PendingProductImportInfo | null;
}

function isSafePayPalRedirectUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'paypal.com' ||
      host.endsWith('.paypal.com')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const CheckoutPageView: React.FC<CheckoutPageViewProps> = ({
  exportId,
  itemName,
  initialPlanType,
  user,
  onBack,
  onRequireAuth,
  onTrialStarted,
  onPaymentCaptured,
  onPaymentSuccess,
  onOpenContact,
  pendingImportInfo,
}) => {
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setQuantity(1);
  }, [exportId, initialPlanType]);

  // Resolve active direct checkout line item from catalog
  const orderItems: CheckoutLineItem[] = useMemo(() => {
    const resolvedId =
      initialPlanType === 'ai_topup'
        ? 'ai_topup_50'
        : exportId ||
          (initialPlanType === 'starter_subscription'
            ? 'starter_plan'
            : initialPlanType === 'pro_subscription'
            ? 'pro_planner'
            : 'excel_trade_planner');
    const catalogItem = resolveCatalogItem(resolvedId, itemName, initialPlanType);
    if (!catalogItem) return [];
    const safeQty = Math.min(catalogItem.maxQuantity, Math.max(1, quantity));
    return [
      {
        id: catalogItem.id,
        name: catalogItem.name,
        shortName: catalogItem.shortName,
        category: catalogItem.category,
        planType: catalogItem.planType,
        billingCycle: catalogItem.billingCycle,
        priceAud: catalogItem.priceAud,
        quantity: safeQty,
        maxQuantity: catalogItem.maxQuantity,
        description: catalogItem.description,
        badge: catalogItem.badge,
      },
    ];
  }, [initialPlanType, exportId, itemName, quantity]);

  const totals = useMemo(() => {
    const rawTotal = orderItems.reduce(
      (sum, item) => sum + item.priceAud * item.quantity,
      0
    );
    return computeAudGstBreakdown(rawTotal);
  }, [orderItems]);

  const hasGrowthPlanInOrder = orderItems.some((i) => i.id === 'pro_planner');
  const hasSubscriptionInOrder = orderItems.some((i) => i.category === 'subscription');
  const orderLabel =
    orderItems.length === 1
      ? orderItems[0].name
      : `${orderItems.length} Commercial Items`;

  const [paypalConfig, setPaypalConfig] = useState<PayPalRuntimeConfig | null>(null);
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [redirectApproveUrl, setRedirectApproveUrl] = useState<string | null>(null);
  const [completedCapture, setCompletedCapture] = useState<{
    receipt: OrderReceipt;
    updatedFields: Partial<UserProfile>;
  } | null>(null);

  // Billing & B2B Australian Tax Invoice Details
  const [firstName, setFirstName] = useState(
    user?.firstName || user?.displayName?.split(' ')[0] || ''
  );
  const [lastName, setLastName] = useState(
    user?.lastName || user?.displayName?.split(' ').slice(1).join(' ') || ''
  );
  const [companyName, setCompanyName] = useState(user?.companyName || '');
  const [abn, setAbn] = useState(user?.abn || '');
  const [streetAddress, setStreetAddress] = useState(user?.streetAddress || '');
  const [country, setCountry] = useState(user?.country || 'Australia');

  useEffect(() => {
    if (!user) return;
    setFirstName((prev) => prev || user.firstName || user.displayName?.split(' ')[0] || '');
    setLastName((prev) => prev || user.lastName || user.displayName?.split(' ').slice(1).join(' ') || '');
    setCompanyName((prev) => prev || user.companyName || '');
    setAbn((prev) => prev || user.abn || '');
    setStreetAddress((prev) => prev || user.streetAddress || '');
    setCountry((prev) => prev || user.country || 'Australia');
  }, [user]);

  const billingDetails: BillingProfileInput = useMemo(
    () => ({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      companyName: companyName.trim(),
      abn: abn.trim(),
      streetAddress: streetAddress.trim(),
      country: country.trim() || 'Australia',
      acceptedTermsAt: acceptedTerms ? new Date().toISOString() : undefined,
    }),
    [firstName, lastName, companyName, abn, streetAddress, country, acceptedTerms]
  );

  // Refs for fresh state inside PayPal SDK callbacks
  const orderItemsRef = useRef(orderItems);
  const billingDetailsRef = useRef(billingDetails);
  const onPaymentCapturedRef = useRef(onPaymentCaptured);
  const onPaymentSuccessRef = useRef(onPaymentSuccess);
  orderItemsRef.current = orderItems;
  billingDetailsRef.current = billingDetails;
  onPaymentCapturedRef.current = onPaymentCaptured;
  onPaymentSuccessRef.current = onPaymentSuccess;

  const buttonsContainerRef = useRef<HTMLDivElement | null>(null);
  const buttonsInstanceRef = useRef<PayPalButtonsComponent | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    getPayPalConfig().then(setPaypalConfig);
    if (orderItems.length > 0) {
      trackBeginCheckout(
        orderItems[0].id,
        orderLabel,
        totals.totalIncGstAud,
        hasSubscriptionInOrder ? 'subscription' : 'one_off'
      );
    }
  }, [orderLabel, totals.totalIncGstAud, hasSubscriptionInOrder]);

  const isSignedOut = !user || isGuestUser(user);
  const trialEligible = !user || canClaimFreeTrial(user);
  const canRenderPayPalButtons =
    Boolean(paypalConfig?.enabled && paypalConfig.clientId) &&
    !isSignedOut &&
    acceptedTerms &&
    orderItems.length > 0 &&
    !completedCapture;

  // Mount official @paypal/paypal-js Smart Buttons whenever PayPal is configured, user is signed in & terms accepted
  useEffect(() => {
    let cancelled = false;
    setSdkError(null);

    if (!canRenderPayPalButtons || !paypalConfig?.clientId) {
      setSdkReady(false);
      if (buttonsInstanceRef.current) {
        buttonsInstanceRef.current.close().catch(() => {});
        buttonsInstanceRef.current = null;
      }
      return;
    }

    const mountSdk = async () => {
      try {
        const paypal = await loadScript({
          clientId: paypalConfig.clientId!,
          environment: paypalConfig.env === 'live' ? 'production' : 'sandbox',
          currency: 'AUD',
          intent: 'capture',
          locale: 'en_AU',
          components: ['buttons'],
          enableFunding: ['card'],
          commit: true,
        });

        if (cancelled || !paypal?.Buttons || !buttonsContainerRef.current) {
          return;
        }

        if (buttonsInstanceRef.current) {
          await buttonsInstanceRef.current.close().catch(() => {});
          buttonsInstanceRef.current = null;
        }
        buttonsContainerRef.current.innerHTML = '';

        const buttons = paypal.Buttons({
          style: {
            layout: 'vertical',
            color: 'gold',
            shape: 'pill',
            label: 'paypal',
            tagline: false,
            height: 46,
          },
          createOrder: async () => {
            setError(null);
            const currentItems = orderItemsRef.current;
            const created = await createPayPalCheckoutOrder(
              currentItems.map((i) => ({
                id: i.id,
                name: i.name,
                planType: i.planType,
                quantity: i.quantity,
              })),
              {
                billingDetails: billingDetailsRef.current,
                itemSnapshot: currentItems,
              }
            );
            const safeApprove = isSafePayPalRedirectUrl(created.approveUrl);
            if (safeApprove) setRedirectApproveUrl(safeApprove);
            return created.orderId;
          },
          onApprove: async (data) => {
            setBusy(true);
            setError(null);
            try {
              const currentItems = orderItemsRef.current;
              const { updatedFields, receipt } = await capturePayPalCheckoutOrder(
                data.orderID,
                currentItems,
                billingDetailsRef.current
              );
              setCompletedCapture({ receipt, updatedFields });
              onPaymentCapturedRef.current?.(
                updatedFields,
                currentItems.length === 1 ? currentItems[0].name : `${currentItems.length} Commercial Items`,
                receipt
              );
            } catch (captureErr: any) {
              setError(
                captureErr?.message ||
                  'PayPal authorization succeeded, but payment capture verification failed.'
              );
            } finally {
              setBusy(false);
            }
          },
          onCancel: () => {
            setError('PayPal payment window was closed before approval. Nothing has been charged.');
          },
          onError: (sdkErr) => {
            console.error('PayPal SDK error:', sdkErr);
            setError(
              'PayPal could not open its popup window in this browser context. You can use the direct PayPal approval link below or check your popup settings.'
            );
          },
        });

        if (!buttons.isEligible()) {
          setSdkError('PayPal Buttons are not eligible for this currency/browser.');
          return;
        }

        buttonsInstanceRef.current = buttons;
        await buttons.render(buttonsContainerRef.current);
        if (!cancelled) {
          setSdkReady(true);
        }
      } catch (err: any) {
        if (!cancelled) {
          setSdkError(err?.message || 'Unable to load PayPal SDK.');
        }
      }
    };

    void mountSdk();

    return () => {
      cancelled = true;
      if (buttonsInstanceRef.current) {
        buttonsInstanceRef.current.close().catch(() => {});
        buttonsInstanceRef.current = null;
      }
    };
  }, [canRenderPayPalButtons, paypalConfig?.clientId, paypalConfig?.env, totals.totalIncGstAud]);

  const handlePrepareRedirectFallback = async () => {
    if (isSignedOut) {
      onRequireAuth(false);
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Terms of Service & Privacy Policy before opening PayPal.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createPayPalCheckoutOrder(
        orderItems.map((i) => ({
          id: i.id,
          name: i.name,
          planType: i.planType,
          quantity: i.quantity,
        })),
        {
          billingDetails,
          itemSnapshot: orderItems,
        }
      );
      const safeApprove = isSafePayPalRedirectUrl(created.approveUrl);
      if (safeApprove) {
        setRedirectApproveUrl(safeApprove);
      } else {
        setError('PayPal returned an order ID, but no approval link was provided.');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not initialize PayPal approval link.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartTrial = async () => {
    if (isSignedOut) {
      onRequireAuth(true);
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Terms of Service & Privacy Policy to start your 14-day trial.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await startFreeTrial();
      onTrialStarted();
    } catch (err: any) {
      setError(err?.message || 'Could not start free trial.');
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // STEP 3: PRINTABLE AUSTRALIAN GST TAX INVOICE CONFIRMATION
  // =========================================================================
  if (completedCapture) {
    const { receipt, updatedFields } = completedCapture;
    return (
      <main className="rc-public-page min-h-[85vh] text-[var(--rc-ink-primary)]">
        {/* Consistent Brand Top Bar (hidden when printing) */}
        <header className="no-print sticky top-0 z-20 bg-[var(--rc-canvas)] border-b border-[var(--rc-border)]">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <RangeCraftLogo variant="spoke" size="md" themeVariant="light" />
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--rc-tile-mint-ink)] bg-[var(--rc-tile-mint)] px-3 py-1 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Payment confirmed</span>
            </span>
          </div>
        </header>

        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
          {/* Stepper: Step 3 Active */}
          <div className="no-print flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[var(--rc-bar-net)]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Payment Verified &amp; Workspace Activated</span>
            </div>
            <nav aria-label="Checkout progress" className="flex items-center gap-2 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]">
                <Check className="w-3.5 h-3.5" />
                <span>Order Selected</span>
              </span>
              <span className="w-4 h-px bg-[var(--rc-border)]" />
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]">
                <Check className="w-3.5 h-3.5" />
                <span>PayPal Capture</span>
              </span>
              <span className="w-4 h-px bg-[var(--rc-border)]" />
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[var(--rc-accent-primary)] text-white">
                <span>3. Tax Invoice</span>
              </span>
            </nav>
          </div>

          {/* Printable Tax Invoice Card */}
          <div className="rounded-[26px] border border-[var(--rc-border)] bg-white text-[#1d1440] p-6 sm:p-10 shadow-[0_24px_60px_-36px_rgba(29,20,64,0.22)] space-y-8 print:shadow-none print:border-0 print:p-0">
            {/* Top Action Bar (Hidden on Print) */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                  <FileCheck className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="font-display text-lg font-extrabold text-slate-900">
                    Thank you — Payment Confirmed
                  </h1>
                  <p className="text-xs text-slate-500">
                    PayPal Order <span className="font-mono font-semibold">{receipt.paypalOrderId}</span> captured in AUD.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2.5 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onPaymentSuccess) {
                      onPaymentSuccess(updatedFields, orderLabel, false, receipt);
                    } else {
                      onBack();
                    }
                  }}
                  className="px-5 py-2.5 rounded-full bg-[#38239C] hover:bg-[#2F1E84] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <span>Continue to Workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Tax Invoice Document */}
            <div className="flex flex-col sm:flex-row sm:justify-between gap-6">
              <div className="space-y-1">
                <div className="font-display text-2xl font-extrabold text-[#38239C]">RangeCraft AU</div>
                <div className="text-xs text-slate-600 font-semibold">RangeCraft Commercial Planning Pty Ltd</div>
                <div className="text-xs text-slate-500">Australia · Support via rangecraft.com.au/contact</div>
                <div className="text-xs text-slate-500">Tax Jurisdiction: Australian GST (10%)</div>
              </div>

              <div className="sm:text-right space-y-1">
                <div className="text-xl font-black tracking-tight text-slate-900">TAX INVOICE</div>
                <div className="text-xs font-mono text-slate-700">
                  Invoice No: <strong>{receipt.id}</strong>
                </div>
                <div className="text-xs font-mono text-slate-600">
                  PayPal Capture: {receipt.paypalCaptureId || receipt.paypalOrderId}
                </div>
                <div className="text-xs text-slate-500">
                  Issued: {new Date(receipt.createdAt).toLocaleString('en-AU')}
                </div>
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                  PAID IN FULL ({receipt.env.toUpperCase()})
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs">
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Billed To</div>
                <div className="font-bold text-slate-900">{receipt.billingCompany || receipt.payerName}</div>
                <div className="text-slate-600">{receipt.payerName} · {receipt.payerEmail}</div>
                {receipt.billingAbn && <div className="font-mono text-slate-600">ABN: {receipt.billingAbn}</div>}
                {receipt.billingAddress && <div className="text-slate-500">{receipt.billingAddress}</div>}
              </div>
              <div className="sm:text-right space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Payment Method</div>
                <div className="font-bold text-slate-900">PayPal Verified Capture</div>
                <div className="font-mono text-slate-600">Order ID: {receipt.paypalOrderId}</div>
                <div className="text-slate-500">Currency: AUD (Australian Dollars)</div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                    <th className="py-3">Item Description</th>
                    <th className="py-3 text-right">Qty</th>
                    <th className="py-3 text-right">Unit (inc. GST)</th>
                    <th className="py-3 text-right">Line Total (AUD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receipt.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3.5">
                        <div className="font-bold text-slate-900">{item.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.billingCycle === 'monthly' ? 'Monthly Plan Activation' : 'One-Off Commercial Purchase'}
                        </div>
                      </td>
                      <td className="py-3.5 text-right font-mono tabular-nums">{item.quantity}</td>
                      <td className="py-3.5 text-right font-mono tabular-nums">A${item.unitPriceAud.toFixed(2)}</td>
                      <td className="py-3.5 text-right font-mono font-bold tabular-nums text-slate-900">
                        A${item.lineTotalAud.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end border-t border-slate-200 pt-4">
              <div className="w-full max-w-xs space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal (ex. GST)</span>
                  <span className="font-mono tabular-nums">A${receipt.subtotalExGstAud.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>GST Included (10%)</span>
                  <span className="font-mono tabular-nums">A${receipt.gstAud.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-base font-black text-slate-950 pt-2 border-t border-slate-200">
                  <span>Total Paid (AUD)</span>
                  <span className="font-mono tabular-nums">A${receipt.totalIncGstAud.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // =========================================================================
  // FALLBACK IF NO ITEM SELECTED
  // =========================================================================
  if (orderItems.length === 0) {
    return (
      <main className="rc-public-page min-h-[80vh] text-[var(--rc-ink-primary)]">
        <header className="sticky top-0 z-20 bg-[var(--rc-canvas)] border-b border-[var(--rc-border)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <RangeCraftLogo variant="spoke" size="md" themeVariant="light" />
            <button
              type="button"
              onClick={onBack}
              className="rc-btn-pill bg-[var(--rc-surface)] border border-[var(--rc-border)] hover:border-[var(--rc-accent-primary)] text-[var(--rc-ink-primary)] text-sm px-5 min-h-[42px]"
            >
              Back to plans
            </button>
          </div>
        </header>
        <div className="px-4 py-12">
          <div className="max-w-lg mx-auto rounded-[26px] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-8 text-center space-y-5 shadow-sm">
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-semibold">No plan or service selected</h1>
              <p className="text-sm text-[var(--rc-ink-muted)]">
                Choose a plan, AI scenario pack, or setup service from pricing to continue to PayPal checkout.
              </p>
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={onBack}
                className="rc-btn-pill px-6 py-3 bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm cursor-pointer"
              >
                Return to Plans &amp; Services
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // =========================================================================
  // STEP 2: TRUSTWORTHY 2-COLUMN CHECKOUT (B2B BILLING + REAL PAYPAL)
  // =========================================================================
  return (
    <main className="rc-public-page min-h-[85vh] text-[var(--rc-ink-primary)]">
      {/* Consistent RangeCraft Brand Header */}
      <header className="sticky top-0 z-20 bg-[var(--rc-canvas)] border-b border-[var(--rc-border)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--rc-ink-muted)] hover:text-[var(--rc-accent-primary)] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <span className="h-5 w-px bg-[var(--rc-border)] shrink-0" aria-hidden="true" />
            <RangeCraftLogo variant="spoke" size="md" themeVariant="light" />
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--rc-ink-muted)] bg-[var(--rc-surface)] border border-[var(--rc-border)] px-3.5 py-1.5 rounded-full">
            <Lock className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />
            <span>Secure AUD checkout</span>
          </span>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
        {/* Pending CSV Import Reassurance Banner */}
        {pendingImportInfo && (
          <div className="rounded-[20px] bg-[#ffe58a] text-[#1d1440] border border-[#e5c85c] px-5 py-3.5 text-xs sm:text-sm font-bold flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Your file <strong>{pendingImportInfo.fileName}</strong> ({pendingImportInfo.productCount.toLocaleString()}{' '}
              {pendingImportInfo.productCount === 1 ? 'product' : 'products'}) is saved and will import automatically once your upgrade completes.
            </span>
          </div>
        )}

        {/* 3-Step Commerce Stepper */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <nav aria-label="Checkout progress" className="flex items-center gap-2 sm:gap-3 text-xs font-bold overflow-x-auto pb-1">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] whitespace-nowrap shrink-0">
              <Check className="w-3.5 h-3.5" />
              <span>1. Order Selected</span>
            </span>
            <span className="w-4 h-px bg-[var(--rc-border)] shrink-0" />
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--rc-accent-primary)] text-white whitespace-nowrap shrink-0">
              <span className="w-4 h-4 rounded-full bg-white/20 text-[10px] flex items-center justify-center">2</span>
              <span>Billing &amp; PayPal</span>
            </span>
            <span className="w-4 h-px bg-[var(--rc-border)] shrink-0" />
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--rc-surface)] border border-[var(--rc-border)] text-[var(--rc-ink-dim)] whitespace-nowrap shrink-0">
              <span className="w-4 h-4 rounded-full bg-[var(--rc-surface-subtle)] text-[10px] flex items-center justify-center">3</span>
              <span>Tax Invoice</span>
            </span>
          </nav>
        </div>

        {/* Heading */}
        <div className="border-b border-[var(--rc-border)] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--rc-accent-primary)] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>Encrypted AUD Checkout</span>
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
              Complete Your Order
            </h1>
          </div>
          <div className="text-xs font-bold text-[var(--rc-ink-muted)]">
            Prices shown in Australian Dollars (AUD inc. GST)
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT COLUMN: ACCOUNT + B2B TAX INVOICE DETAILS + PAYPAL CHECKOUT */}
          <div className="lg:col-span-7 space-y-6">
            {/* Step A: Account Status */}
            <section className="rounded-[26px] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[var(--rc-accent-primary)] text-white text-xs flex items-center justify-center">
                    A
                  </span>
                  <span>RangeCraft Account</span>
                </h2>
                {!isSignedOut && (
                  <span className="px-2.5 py-1 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] text-[11px] font-bold inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Signed In</span>
                  </span>
                )}
              </div>

              {isSignedOut ? (
                <div className="rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-[var(--rc-ink-primary)]">
                      Sign in or create a free account before completing payment
                    </p>
                    <p className="text-xs text-[var(--rc-ink-muted)]">
                      Your order items stay saved while you sign in so PayPal activates your workspace automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequireAuth(false)}
                    className="px-5 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign In / Create Account
                  </button>
                </div>
              ) : (
                <div className="text-xs text-[var(--rc-ink-muted)] flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>
                    Activating for: <strong className="text-[var(--rc-ink-primary)]">{user?.email}</strong>
                  </span>
                  <span>·</span>
                  <span>Current tier: <strong className="text-[var(--rc-ink-primary)]">{user?.subscriptionTier || 'free_trial'}</strong></span>
                </div>
              )}
            </section>

            {/* Step B: Australian B2B Tax Invoice Details */}
            <section className="rounded-[26px] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-4 shadow-xs">
              <div>
                <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[var(--rc-accent-primary)] text-white text-xs flex items-center justify-center">
                    B
                  </span>
                  <span>Business &amp; Tax Invoice Details</span>
                </h2>
                <p className="text-xs text-[var(--rc-ink-muted)] mt-1">
                  Optional B2B fields printed on your Australian GST Tax Invoice and saved to Billing.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <label className="block font-bold text-[var(--rc-ink-muted)] mb-1">First Name</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="e.g. Sarah"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] focus:outline-none focus:border-[var(--rc-accent-primary)]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[var(--rc-ink-muted)] mb-1">Last Name</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="e.g. Mitchell"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] focus:outline-none focus:border-[var(--rc-accent-primary)]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[var(--rc-ink-muted)] mb-1">
                    Company / Brand Name
                  </label>
                  <div className="relative">
                    <Building2 className="w-3.5 h-3.5 text-[var(--rc-ink-dim)] absolute left-3 top-3" />
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Harbour Goods Pty Ltd"
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] focus:outline-none focus:border-[var(--rc-accent-primary)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-[var(--rc-ink-muted)] mb-1">
                    Australian ABN (optional)
                  </label>
                  <input
                    type="text"
                    value={abn}
                    onChange={(e) => setAbn(e.target.value)}
                    placeholder="XX XXX XXX XXX"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] font-mono focus:outline-none focus:border-[var(--rc-accent-primary)]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-[var(--rc-ink-muted)] mb-1">
                    Billing Address (optional)
                  </label>
                  <input
                    type="text"
                    value={streetAddress}
                    onChange={(e) => setStreetAddress(e.target.value)}
                    placeholder="Street, Suburb, State & Postcode"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-primary)] focus:outline-none focus:border-[var(--rc-accent-primary)]"
                  />
                </div>
              </div>
            </section>

            {/* Step C: PayPal Payment & Terms */}
            <section className="rounded-[26px] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[var(--rc-accent-primary)] text-white text-xs flex items-center justify-center">
                    C
                  </span>
                  <span>Payment Method · PayPal &amp; Cards</span>
                </h2>
                {paypalConfig && (
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      paypalConfig.enabled
                        ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                        : 'bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)]'
                    }`}
                  >
                    {paypalConfig.enabled
                      ? `PayPal ${paypalConfig.env.toUpperCase()} Connected`
                      : 'PayPal Setup Needed'}
                  </span>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-2xl bg-[var(--rc-tile-coral)] text-[var(--rc-tile-coral-ink)] text-xs font-semibold flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Terms acceptance */}
              <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border-subtle)] text-xs text-[var(--rc-ink-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--rc-accent-primary)] shrink-0"
                />
                <span>
                  I accept the RangeCraft{' '}
                  <a
                    href="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="font-semibold text-[var(--rc-accent-primary)] underline underline-offset-2 hover:text-[var(--rc-accent-primary-hover)]"
                  >
                    Terms &amp; Conditions
                  </a>
                  ,{' '}
                  <a
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="font-semibold text-[var(--rc-accent-primary)] underline underline-offset-2 hover:text-[var(--rc-accent-primary-hover)]"
                  >
                    Privacy Policy
                  </a>
                  , and{' '}
                  <a
                    href="/terms#terms-acl-refunds"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="font-semibold text-[var(--rc-accent-primary)] underline underline-offset-2 hover:text-[var(--rc-accent-primary-hover)]"
                  >
                    ACL Refund Policy
                  </a>
                  , and authorise this{' '}
                  <strong>A${totals.totalIncGstAud.toFixed(2)} AUD (inc. GST)</strong> transaction via PayPal.
                </span>
              </label>

              {/* PayPal Payment Area */}
              {paypalConfig === null ? (
                <div className="py-6 text-center text-xs text-[var(--rc-ink-muted)]">
                  Checking PayPal gateway availability…
                </div>
              ) : paypalConfig.enabled ? (
                <div className="space-y-4">
                  {isSignedOut ? (
                    <button
                      type="button"
                      onClick={() => onRequireAuth(false)}
                      className="w-full min-h-[48px] rounded-full bg-[#FFC439] hover:bg-[#f4bc34] text-slate-900 font-extrabold text-sm cursor-pointer shadow-sm"
                    >
                      Sign In to Unlock PayPal Checkout
                    </button>
                  ) : !acceptedTerms ? (
                    <div className="p-4 rounded-2xl border border-dashed border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] text-center text-xs font-semibold text-[var(--rc-ink-muted)]">
                      Tick the Terms &amp; Authorisation box above to display official PayPal &amp; Card buttons.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Light-surface container required by PayPal JS SDK buttons */}
                      <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
                        {!sdkReady && !sdkError && (
                          <div className="py-3 text-center text-xs font-medium text-slate-500">
                            Loading official PayPal &amp; Debit/Credit Card buttons…
                          </div>
                        )}
                        <div ref={buttonsContainerRef} />
                        {busy && (
                          <div className="text-center text-xs font-bold text-[#38239C]">
                            Verifying and capturing payment with PayPal server…
                          </div>
                        )}
                      </div>

                      {sdkError && (
                        <p className="text-xs text-[var(--rc-ink-muted)]">{sdkError}</p>
                      )}

                      {/* Direct Redirect Approval Fallback */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                        <span className="text-[var(--rc-ink-muted)]">
                          Popup blocked or prefer a full-page PayPal window?
                        </span>
                        {redirectApproveUrl ? (
                          <a
                            href={redirectApproveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFC439] hover:bg-[#f4bc34] text-slate-900 font-bold text-xs"
                          >
                            <span>Open PayPal Approval Page</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handlePrepareRedirectFallback}
                            className="font-bold text-[var(--rc-accent-primary)] hover:underline cursor-pointer disabled:opacity-50"
                          >
                            Generate PayPal Approval Link
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Honest Setup Message when PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET are not configured */
                <div className="rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] p-5 space-y-2.5 text-xs">
                  <div className="font-extrabold flex items-center gap-2 text-sm">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>PayPal Merchant Credentials Not Yet Configured</span>
                  </div>
                  <p className="leading-relaxed opacity-90">
                    Real PayPal Checkout &amp; Card capture require your PayPal REST API credentials on the server before live or sandbox payments can be accepted.
                  </p>
                  <div className="rounded-xl bg-white/75 text-slate-900 p-3 font-mono text-[11px] space-y-1">
                    <div>
                      Missing server Secrets:{' '}
                      <strong>
                        {paypalConfig.missingEnvVars.length > 0
                          ? paypalConfig.missingEnvVars.join(', ')
                          : 'PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET'}
                      </strong>
                    </div>
                    <div className="font-sans text-slate-700">
                      Add them in <strong>Settings → Secrets</strong> (set <code>PAYPAL_ENV=sandbox</code> or <code>live</code>), then refresh checkout to activate live PayPal Smart Buttons.
                    </div>
                  </div>
                </div>
              )}

              {/* 14-Day Growth Free Trial CTA (always available when eligible) */}
              {hasGrowthPlanInOrder && trialEligible && (
                <div className="pt-2 border-t border-[var(--rc-border-subtle)] space-y-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleStartTrial}
                    className="w-full min-h-[46px] px-6 py-3 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shadow-sm"
                  >
                    <Sparkles className="w-4 h-4 text-[var(--rc-band-lime)]" />
                    <span>Start 14-Day Growth Free Trial Instead (A$0 Today)</span>
                  </button>
                  <p className="text-[11px] text-center text-[var(--rc-ink-dim)]">
                    No credit card or PayPal approval required for the 14-day trial.
                  </p>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: STICKY ITEMIZED SUMMARY & TRUST SIGNALS */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 rounded-[26px] border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-5 shadow-[0_20px_50px_-34px_rgba(29,20,64,0.22)]">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--rc-accent-primary)]">
                Order Summary
              </span>
              <h2 className="font-display text-xl font-extrabold mt-0.5">
                {orderLabel}
              </h2>
            </div>

            <div className="space-y-3 border-y border-[var(--rc-border-subtle)] py-4">
              {orderItems.map((item) => (
                <div key={item.id} className="space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--rc-ink-primary)]">
                        {item.name}
                        {item.quantity > 1 ? ` × ${item.quantity}` : ''}
                      </div>
                      <div className="text-[11px] text-[var(--rc-ink-muted)] mt-0.5">
                        {item.billingCycle === 'monthly' ? 'Monthly Plan · Cancel anytime' : 'One-Off Purchase'}
                      </div>
                    </div>
                    <div className="font-mono font-bold tabular-nums shrink-0 text-[var(--rc-ink-primary)]">
                      A${(item.priceAud * item.quantity).toFixed(2)}
                    </div>
                  </div>
                  {item.maxQuantity > 1 && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-[var(--rc-ink-dim)] font-semibold">Quantity</span>
                      <div className="inline-flex items-center gap-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] px-2 py-1">
                        <button
                          type="button"
                          onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                          className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--rc-surface)] cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono font-bold tabular-nums px-1">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => setQuantity((q) => Math.min(item.maxQuantity, q + 1))}
                          className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--rc-surface)] cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-[var(--rc-ink-muted)]">
                <span>Subtotal (ex. GST)</span>
                <span className="font-mono tabular-nums">A${totals.subtotalExGstAud.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[var(--rc-ink-muted)]">
                <span>Australian GST (10%)</span>
                <span className="font-mono tabular-nums">A${totals.gstAud.toFixed(2)}</span>
              </div>
              <div className="flex items-baseline justify-between pt-3 border-t border-[var(--rc-border-subtle)]">
                <span className="text-sm font-bold">Total Due Today (AUD)</span>
                <span className="font-display text-3xl font-extrabold tabular-nums">
                  A${totals.totalIncGstAud.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border-subtle)] p-4 space-y-2.5 text-xs text-[var(--rc-ink-muted)]">
              {[
                { icon: ShieldCheck, text: 'Server-verified PayPal capture & Buyer Protection' },
                { icon: FileCheck, text: 'ATO-compliant AUD GST Tax Invoice generated instantly' },
                { icon: Zap, text: 'Immediate product limit, AI credits & export activation' },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div key={row.text} className="flex items-start gap-2">
                    <Icon className="w-3.5 h-3.5 text-[var(--rc-bar-net)] shrink-0 mt-0.5" />
                    <span>{row.text}</span>
                  </div>
                );
              })}
              <div className="flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-[var(--rc-bar-net)] shrink-0 mt-0.5" />
                <span>
                  Questions?{' '}
                  {onOpenContact ? (
                    <button
                      type="button"
                      onClick={onOpenContact}
                      className="font-semibold text-[var(--rc-accent-primary)] hover:underline cursor-pointer"
                    >
                      Contact RangeCraft support
                    </button>
                  ) : (
                    <a
                      href="/contact"
                      className="font-semibold text-[var(--rc-accent-primary)] hover:underline"
                    >
                      Contact RangeCraft support
                    </a>
                  )}
                </span>
              </div>
              <div className="pt-2 border-t border-[var(--rc-border-subtle)] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                <a
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[var(--rc-accent-primary)] hover:underline"
                >
                  Terms &amp; ACL Refunds
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[var(--rc-accent-primary)] hover:underline"
                >
                  Privacy Policy
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/copyright"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[var(--rc-accent-primary)] hover:underline"
                >
                  Copyright
                </a>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
};
