import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  CreditCard, 
  FileText, 
  Lock, 
  ShieldCheck, 
  Building2, 
  CheckCircle2, 
  Clock, 
  TrendingUp, 
  Printer, 
  Download, 
  Plus, 
  Search, 
  DollarSign, 
  X, 
  User, 
  MapPin, 
  AlertTriangle, 
  ChevronRight,
  RefreshCw,
  HelpCircle,
  FileCheck,
  Zap
} from 'lucide-react';
import { UserProfile, CrmAccount, CrmDeal, WeekPromotion, ThemeMode, CheckoutPlanType, OrderReceipt } from '../types';
import { formatAud } from '../utils/formatters';
import { getOrderReceipts } from '../lib/billing';
import { SubscriptionPanel } from './SubscriptionPanel';

interface BillingInvoicesHubProps {
  user: UserProfile | null;
  accounts: CrmAccount[];
  deals: CrmDeal[];
  promotions: WeekPromotion[];
  currentTheme?: ThemeMode;
  onUpgradeSuccess: (updatedProfile: UserProfile) => void;
  onLogTransaction?: (itemDescription: string, itemType: any, amountAud: number, paymentMethod: 'paypal' | 'credit_card' | 'bank_transfer', paypalTxnId?: string) => void;
  onStartCheckout?: (opts: {
    exportId: string;
    itemName: string;
    priceAud: number;
    planType: CheckoutPlanType;
    billingCycle?: 'monthly' | 'annual';
    excludesGst?: boolean;
  }) => void;
  onRequireAuth?: (opts?: { isTrialIntent?: boolean }) => void;
  showToast: (msg: string, type?: 'success' | 'info') => void;
}

interface PlatformInvoice {
  id: string;
  date: string;
  dueDate: string;
  itemDescription: string;
  amountAud: number;
  paymentMethod: 'credit_card' | 'paypal' | 'bank_transfer';
  status: 'Paid' | 'Pending' | 'Overdue';
  abn: string;
  gstAmount: number;
}

interface TradeInvoice {
  id: string;
  clientName: string;
  skuCode: string;
  campaignWeek: number;
  campaignName: string;
  amountAud: number;
  status: 'Paid' | 'Sent (Awaiting Funds)' | 'Draft';
  paymentTerms: string;
  payoutBsb: string;
  payoutAccount: string;
  dateCreated: string;
}

export const BillingInvoicesHub: React.FC<BillingInvoicesHubProps> = ({
  user,
  accounts,
  deals,
  currentTheme = 'light',
  onUpgradeSuccess,
  onStartCheckout,
  onRequireAuth,
  showToast
}) => {
  const isLight = currentTheme.includes('light');
  const [activeTab, setActiveTab] = useState<'my_billing' | 'co_op_billing'>('my_billing');
  
  // Trade Invoice Builder State
  const [selectedAccount, setSelectedAccount] = useState<string>(accounts[0]?.id || '');
  const [selectedDeal, setSelectedDeal] = useState<string>('custom');
  const [tradeSku, setTradeSku] = useState('');
  const [tradeWeek, setTradeWeek] = useState(1);
  const [tradeCampaignName, setTradeCampaignName] = useState('');
  const [tradeAmount, setTradeAmount] = useState(0);
  const [tradeTerms, setTradeTerms] = useState('');
  const [tradeBsb, setTradeBsb] = useState('');
  const [tradeAccountNum, setTradeAccountNum] = useState('');
  
  const [viewingTradeInvoice, setViewingTradeInvoice] = useState<TradeInvoice | null>(null);
  const [viewingOrderReceipt, setViewingOrderReceipt] = useState<OrderReceipt | null>(null);
  const [tradeInvoices, setTradeInvoices] = useState<TradeInvoice[]>([]);
  const orderReceipts = useMemo(() => getOrderReceipts(user?.uid), [user?.uid, user?.subscriptionTier, user?.aiTopUpCredits]);

  // Sync SKU / Week details if Deal is selected
  const handleDealSelect = (dealId: string) => {
    setSelectedDeal(dealId);
    if (dealId === 'custom') return;
    const deal = deals.find(d => d.id === dealId);
    if (deal) {
      setTradeSku(deal.assignedSku);
      setTradeWeek(deal.targetWeekNum);
      setTradeCampaignName(deal.title);
      setTradeAmount(deal.valueAud);
      const acc = accounts.find(a => a.id === deal.accountId);
      if (acc) {
        setSelectedAccount(acc.id);
        setTradeTerms(acc.creditTerms);
      }
    }
  };

  const handleGenerateTradeInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    const account = accounts.find(a => a.id === selectedAccount);
    if (!account) return;

    const newTradeInv: TradeInvoice = {
      id: `INV-COOP-0${tradeInvoices.length + 1}`,
      clientName: account.name,
      skuCode: tradeSku,
      campaignWeek: tradeWeek,
      campaignName: tradeCampaignName,
      amountAud: tradeAmount,
      status: 'Sent (Awaiting Funds)',
      paymentTerms: tradeTerms,
      payoutBsb: tradeBsb,
      payoutAccount: tradeAccountNum,
      dateCreated: new Date().toISOString().slice(0, 10)
    };

    setTradeInvoices(prev => [newTradeInv, ...prev]);
    showToast(`Successfully drafted and routed B2B Tax Invoice ${newTradeInv.id} to ${account.name} Category Finance.`, 'success');
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      
      {/* Visual Identity Title Board */}
      <div className={`p-6 rounded-3xl border shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 ${
        isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
      }`}>
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white font-bold shadow-md shadow-emerald-600/20">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
                isLight ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
              }`}>
                Account
              </span>
              <span className="text-xs text-slate-500 font-mono">Billing</span>
            </div>
            <h2 className={`text-xl sm:text-2xl font-black tracking-tight mt-0.5 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              Subscription & Co-Op Billing
            </h2>
          </div>
        </div>

        {/* Tab Selection */}
        <div className={`flex items-center p-1 rounded-2xl border text-xs font-bold ${
          isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
        }`}>
          <button
            onClick={() => setActiveTab('my_billing')}
            className={`px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'my_billing'
                ? 'bg-indigo-600 text-white shadow-xs'
                : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>My Subscription Invoices</span>
          </button>
          <button
            onClick={() => setActiveTab('co_op_billing')}
            className={`px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'co_op_billing'
                ? 'bg-emerald-600 text-white shadow-xs'
                : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Client Co-Op Trade Invoices</span>
          </button>
        </div>
      </div>

      {/* ==============================================================
          TAB 1: MY SUBSCRIPTIONS & PLATFORM INVOICING
      ============================================================== */}
      {activeTab === 'my_billing' && (
        <div className="space-y-6">
          <SubscriptionPanel
            user={user}
            onStartCheckout={onStartCheckout}
            onRequireAuth={onRequireAuth}
            onChanged={onUpgradeSuccess}
            showToast={showToast}
          />

          <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-4 shadow-xs text-[var(--rc-ink-primary)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-extrabold">
                  Australian Tax Invoices &amp; PayPal Receipts
                </h3>
                <p className="text-xs text-[var(--rc-ink-muted)] mt-0.5">
                  Verified PayPal AUD payments and downloadable GST tax invoices for your RangeCraft account.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] text-xs font-mono font-bold tabular-nums">
                {orderReceipts.length} {orderReceipts.length === 1 ? 'Receipt' : 'Receipts'}
              </span>
            </div>

            {orderReceipts.length === 0 ? (
              <div className="rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)] p-6 text-center text-xs text-[var(--rc-ink-muted)]">
                No completed PayPal purchases recorded on this device yet. Verified checkouts issue an instant ATO GST Tax Invoice here.
              </div>
            ) : (
              <div className="space-y-3">
                {orderReceipts.map((receipt) => (
                  <div
                    key={receipt.id}
                    className="rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-surface-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-[var(--rc-ink-primary)]">{receipt.id}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)] text-[10px] font-bold uppercase">
                          Paid · PayPal
                        </span>
                      </div>
                      <div className="font-semibold text-[var(--rc-ink-primary)]">
                        {receipt.items.map((i) => `${i.name}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join(', ')}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--rc-ink-muted)]">
                        {new Date(receipt.createdAt).toLocaleString('en-AU')} · PayPal Order {receipt.paypalOrderId}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-left sm:text-right font-mono">
                        <div className="font-extrabold text-sm tabular-nums">
                          A${receipt.totalIncGstAud.toFixed(2)}
                        </div>
                        <div className="text-[10px] text-[var(--rc-ink-dim)]">
                          incl. A${receipt.gstAud.toFixed(2)} GST
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingOrderReceipt(receipt)}
                        className="px-4 py-2 rounded-full bg-[var(--rc-surface)] hover:bg-[var(--rc-accent-primary)] hover:text-white border border-[var(--rc-border)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Tax Invoice</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==============================================================
          TAB 2: CLIENT CO-OP & RETAILER TRADE INVOICING
      ============================================================== */}
      {activeTab === 'co_op_billing' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Left Column: Generate New Trade Invoice Form */}
          <div className="lg:col-span-1 space-y-6">
            <form onSubmit={handleGenerateTradeInvoice} className={`p-6 rounded-3xl border shadow-lg space-y-4 ${
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900/60 border-slate-800 text-slate-100'
            }`}>
              <div>
                <h3 className={`font-black text-sm uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>Trade Invoice Builder</h3>
                <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Quickly draft catalog co-op scan rebate invoices to retailers.</p>
              </div>

              {/* Select Client Retailer */}
              <div>
                <label className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Target Retailer Client</label>
                <select
                  value={selectedAccount}
                  onChange={(e) => {
                    setSelectedAccount(e.target.value);
                    const acc = accounts.find(a => a.id === e.target.value);
                    if (acc) setTradeTerms(acc.creditTerms);
                  }}
                  className={`w-full p-2.5 rounded-xl border text-xs focus:outline-none ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                >
                  {accounts.map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name} ({acc.companyType})</option>
                  ))}
                </select>
              </div>

              {/* Link to CRM Deal */}
              <div>
                <label className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Link to Promotional Agreement / Deal</label>
                <select
                  value={selectedDeal}
                  onChange={(e) => handleDealSelect(e.target.value)}
                  className={`w-full p-2.5 rounded-xl border text-xs focus:outline-none ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                >
                  <option value="custom">-- Custom Trade Invoice (Unlinked) --</option>
                  {deals.map(deal => (
                    <option key={deal.id} value={deal.id}>{deal.title} (${deal.valueAud.toLocaleString()} AUD)</option>
                  ))}
                </select>
              </div>

              {/* Campaign details */}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[10px] text-slate-500 font-bold uppercase mb-1">SKU Code</label>
                  <input
                    type="text"
                    value={tradeSku}
                    onChange={(e) => setTradeSku(e.target.value)}
                    required
                    className={`w-full p-2.5 rounded-xl border text-xs focus:outline-none ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                    placeholder="e.g. SKU-FMC-001"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Week Num</label>
                  <input
                    type="number"
                    min={1}
                    max={52}
                    value={tradeWeek}
                    onChange={(e) => setTradeWeek(parseInt(e.target.value) || 1)}
                    required
                    className={`w-full p-2.5 rounded-xl border text-xs focus:outline-none ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Campaign Activity / Description</label>
                <input
                  type="text"
                  value={tradeCampaignName}
                  onChange={(e) => setTradeCampaignName(e.target.value)}
                  required
                  className={`w-full p-2.5 rounded-xl border text-xs focus:outline-none ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                  placeholder="e.g. Easter Catalogue Display Rebate"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Co-op Rebate Fee ($ AUD)</label>
                  <input
                    type="number"
                    value={tradeAmount}
                    onChange={(e) => setTradeAmount(parseFloat(e.target.value) || 0)}
                    required
                    className={`w-full p-2.5 rounded-xl border text-xs focus:outline-none font-mono ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold uppercase mb-1">Client Credit Terms</label>
                  <input
                    type="text"
                    value={tradeTerms}
                    onChange={(e) => setTradeTerms(e.target.value)}
                    required
                    className={`w-full p-2.5 rounded-xl border text-xs focus:outline-none ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                    placeholder="e.g. Net 45 Days"
                  />
                </div>
              </div>

              {/* EFT payout account */}
              <div className={`p-3 rounded-xl border space-y-2 ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-slate-950/70 border-slate-800 text-white'
              }`}>
                <div className={`text-[10px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>EFT Remittance instructions</div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div>
                    <label className="text-[9px] text-slate-500 block">Bank BSB</label>
                    <input
                      type="text"
                      value={tradeBsb}
                      onChange={(e) => setTradeBsb(e.target.value)}
                      className={`w-full bg-transparent border-b focus:outline-none ${
                        isLight ? 'border-slate-300 text-slate-900' : 'border-slate-800 text-white'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-500 block">Account Number</label>
                    <input
                      type="text"
                      value={tradeAccountNum}
                      onChange={(e) => setTradeAccountNum(e.target.value)}
                      className={`w-full bg-transparent border-b focus:outline-none ${
                        isLight ? 'border-slate-300 text-slate-900' : 'border-slate-800 text-white'
                      }`}
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Generate Client Tax Invoice</span>
              </button>
            </form>
          </div>

          {/* Right Columns: Client Trade Invoices Ledger */}
          <div className="lg:col-span-2 space-y-6">
            <div className={`p-6 rounded-3xl border shadow-lg space-y-4 ${
              isLight ? 'bg-white border-slate-200' : 'bg-slate-900/60 border-slate-800'
            }`}>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className={`font-black text-sm ${isLight ? 'text-slate-900' : 'text-white'}`}>Retail &amp; Distributor Trade Invoices</h3>
                  <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Remit co-op funds, display rebate bookings, and claim trade allowances.</p>
                </div>
                <span className={`text-xs font-mono px-2.5 py-1 rounded-xl border font-bold ${
                  isLight ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                }`}>
                  {tradeInvoices.length} Claims Outbound
                </span>
              </div>

              <div className="space-y-3">
                {tradeInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs transition-colors ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 hover:border-slate-300'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isLight ? 'bg-white border-slate-200 text-emerald-600' : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}>
                        <Building2 className={`w-5 h-5 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} />
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className={`font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{inv.id}</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold font-mono border ${
                            inv.status === 'Paid' 
                              ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' 
                              : 'bg-amber-500/10 text-amber-600 border-amber-500/20'
                          }`}>
                            {inv.status}
                          </span>
                        </div>
                        <p className={`font-bold text-[11px] line-clamp-1 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>{inv.clientName}</p>
                        <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{inv.campaignName} (SKU: {inv.skuCode}, W{inv.campaignWeek})</p>
                        <div className="text-[10px] text-slate-500 font-mono">
                          Claimed: {inv.dateCreated} • Terms: {inv.paymentTerms}
                        </div>
                      </div>
                    </div>

                    <div className={`flex items-center justify-between sm:justify-end gap-4 border-t sm:border-t-0 pt-2 sm:pt-0 ${
                      isLight ? 'border-slate-200' : 'border-slate-800'
                    }`}>
                      <div className="text-right font-mono">
                        <div className={`font-black text-sm ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>{formatAud(inv.amountAud)}</div>
                        <div className="text-[9px] text-slate-500">inc. GST</div>
                      </div>

                      <div className="flex gap-2">
                        {inv.status !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = tradeInvoices.map(t => t.id === inv.id ? { ...t, status: 'Paid' as const } : t);
                              setTradeInvoices(next);
                              showToast(`Invoice ${inv.id} marked as settled and deposit cleared from client bank.`, 'success');
                            }}
                            className={`px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                              isLight
                                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                : 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border-emerald-500/30'
                            }`}
                          >
                            Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setViewingTradeInvoice(inv)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                            isLight
                              ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                          }`}
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Invoice PDF</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

        </div>
      )}

      {/* ==============================================================
          INVOICE VIEWER
      ============================================================== */}
      <AnimatePresence>
        {viewingTradeInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto print:absolute print:inset-0 print:bg-white print:p-0">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-3xl bg-white text-slate-900 rounded-3xl overflow-hidden shadow-2xl p-8 sm:p-10 space-y-8 print:shadow-none print:rounded-none print:w-full print:max-w-none print:p-0"
            >
              {/* Top Ribbon (Hidden on Print) */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden text-xs">
                <span className="font-bold text-slate-500 flex items-center gap-1.5">
                  <FileCheck className="w-4 h-4 text-emerald-600" />
                  <span>Outbound Trade Scan Rebate Co-op claim</span>
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => window.print()}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Trade Invoice</span>
                  </button>
                  <button
                    onClick={() => setViewingTradeInvoice(null)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold transition-all cursor-pointer"
                  >
                    Close PDF
                  </button>
                </div>
              </div>

              {/* Printable Invoice Header */}
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                <div className="space-y-1">
                  <div className="text-xl font-black tracking-tight text-emerald-800">{user?.displayName || 'Active Category Supplier'}</div>
                  <div className="text-xs text-slate-500 font-bold">ABN: {user?.abn || 'Not provided'}</div>
                  <div className="text-xs text-slate-500">{user?.streetAddress || ''}</div>
                  <div className="text-xs text-slate-500">Contact: {user?.email}</div>
                </div>
                <div className="text-left sm:text-right space-y-1">
                  <h1 className="text-2xl font-black text-slate-900">TRADE TAX CLAIM</h1>
                  <div className="font-mono text-xs text-slate-700">Invoice ID: <strong>{viewingTradeInvoice.id}</strong></div>
                  <div className="text-xs text-slate-500">Date Issued: {viewingTradeInvoice.dateCreated}</div>
                  <div className="text-xs text-slate-500">Terms: {viewingTradeInvoice.paymentTerms}</div>
                  <div className={`inline-block mt-2 px-3 py-1 rounded text-[10px] font-bold border ${
                    viewingTradeInvoice.status === 'Paid' 
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-800' 
                      : 'bg-amber-100 border-amber-300 text-amber-800'
                  }`}>
                    {viewingTradeInvoice.status.toUpperCase()}
                  </div>
                </div>
              </div>

              {/* Bill To Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 bg-slate-50 p-5 rounded-2xl border border-slate-100 text-xs">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">BILL TO / CLIENT RETAILER</div>
                  <div className="text-sm font-black text-slate-800 mt-1">{viewingTradeInvoice.clientName}</div>
                  <div className="text-xs text-slate-500 mt-1">National Retail Group Buying Operations</div>
                  <div className="text-xs text-slate-500">National Grocery Category Finance Hub</div>
                </div>
                <div className="sm:text-right space-y-1">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">REMITTANCE INSTRUCTIONS</div>
                  <div className="text-xs text-slate-700">Please pay EFT Direct Transfer:</div>
                  <div className="font-mono font-bold text-slate-900">BSB: {viewingTradeInvoice.payoutBsb}</div>
                  <div className="font-mono font-bold text-slate-900">Acc: {viewingTradeInvoice.payoutAccount}</div>
                </div>
              </div>

              {/* Items Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse font-medium">
                  <thead>
                    <tr className="border-b-2 border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                      <th className="pb-3 text-left">Promotional Co-op Campaign Description</th>
                      <th className="pb-3 text-right">Week</th>
                      <th className="pb-3 text-right">SKU Code</th>
                      <th className="pb-3 text-right">Total Claim AUD (inc. GST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-4 font-bold text-slate-900">
                        {viewingTradeInvoice.campaignName}
                        <span className="block text-[10px] font-normal text-slate-400 mt-0.5">Agreement rebate for national catalogue display</span>
                      </td>
                      <td className="py-4 text-right font-mono">W{viewingTradeInvoice.campaignWeek}</td>
                      <td className="py-4 text-right font-mono text-amber-600 font-bold">{viewingTradeInvoice.skuCode}</td>
                      <td className="py-4 text-right font-bold text-slate-900">${viewingTradeInvoice.amountAud.toFixed(2)} inc. GST</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Totals */}
              <div className="flex justify-end pt-4 border-t border-slate-200 text-xs">
                <div className="w-64 space-y-2 font-medium">
                  <div className="flex justify-between text-sm font-black text-slate-950 pt-2">
                    <span>Total Claim Value (inc. GST)</span>
                    <span className="font-mono">${viewingTradeInvoice.amountAud.toFixed(2)} AUD</span>
                  </div>
                </div>
              </div>

              {/* Payout Reminders */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-[10px] text-slate-500 space-y-1">
                <p className="font-bold text-slate-700">Notice to Retail Category Coordinator:</p>
                <p>This claim form is raised under the Joint Trading Terms agreement signed for FY26. Rebates are calculated scan-funding or off-invoice based on actual supermarket checkout transactions. Please route remittance slips to the supplier address above.</p>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==============================================================
          PLATFORM PAYPAL TAX INVOICE VIEWER
      ============================================================== */}
      <AnimatePresence>
        {viewingOrderReceipt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto print:absolute print:inset-0 print:bg-white print:p-0">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-3xl bg-white text-slate-900 rounded-3xl overflow-hidden shadow-2xl p-8 sm:p-10 space-y-6 print:shadow-none print:rounded-none print:w-full print:max-w-none print:p-0"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden text-xs">
                <span className="font-bold text-slate-600 flex items-center gap-1.5">
                  <FileCheck className="w-4 h-4 text-emerald-600" />
                  <span>RangeCraft AU Tax Invoice</span>
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-2 rounded-full bg-[#38239C] hover:bg-[#2F1E84] text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / Save PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingOrderReceipt(null)}
                    className="px-3.5 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-2xl font-black text-[#38239C]">RangeCraft AU</div>
                  <div className="text-xs text-slate-500">RangeCraft Commercial Planning Pty Ltd</div>
                  <div className="text-xs text-slate-500">Support: rangecraft.com.au/contact</div>
                </div>
                <div className="sm:text-right space-y-1">
                  <div className="text-xl font-black">TAX INVOICE</div>
                  <div className="font-mono text-xs font-bold">{viewingOrderReceipt.id}</div>
                  <div className="font-mono text-xs text-slate-500">PayPal: {viewingOrderReceipt.paypalOrderId}</div>
                  <div className="text-xs text-slate-500">{new Date(viewingOrderReceipt.createdAt).toLocaleString('en-AU')}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Billed To</div>
                  <div className="font-bold mt-0.5">{viewingOrderReceipt.billingCompany || viewingOrderReceipt.payerName}</div>
                  <div className="text-slate-600">{viewingOrderReceipt.payerEmail}</div>
                  {viewingOrderReceipt.billingAbn && <div className="font-mono text-slate-600">ABN: {viewingOrderReceipt.billingAbn}</div>}
                </div>
                <div className="sm:text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Settlement</div>
                  <div className="font-bold text-emerald-700 mt-0.5">PAID VIA PAYPAL</div>
                  {viewingOrderReceipt.paypalCaptureId && (
                    <div className="font-mono text-slate-500">Capture: {viewingOrderReceipt.paypalCaptureId}</div>
                  )}
                </div>
              </div>

              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b-2 border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                    <th className="py-2.5">Description</th>
                    <th className="py-2.5 text-right">Qty</th>
                    <th className="py-2.5 text-right">Total (AUD inc. GST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewingOrderReceipt.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 font-bold">{item.name}</td>
                      <td className="py-3 text-right font-mono">{item.quantity}</td>
                      <td className="py-3 text-right font-mono font-bold">A${item.lineTotalAud.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end pt-3 border-t border-slate-200 text-xs">
                <div className="w-64 space-y-1.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal (ex. GST)</span>
                    <span className="font-mono">A${viewingOrderReceipt.subtotalExGstAud.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>GST (10%)</span>
                    <span className="font-mono">A${viewingOrderReceipt.gstAud.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black pt-1.5 border-t border-slate-200">
                    <span>Total Paid (AUD)</span>
                    <span className="font-mono">A${viewingOrderReceipt.totalIncGstAud.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
};
