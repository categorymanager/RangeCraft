import React, { useState, useMemo, useEffect } from 'react';
import { 
  Product, 
  WeekPromotion, 
  ThemeMode, 
  UserProfile, 
  SubscriptionTier, 
  ActivityLogEntry, 
  CrmAccount, 
  CrmDeal, 
  CrmActivity, 
  BusinessPersona,
  TradingTerms,
  SkuCatalog,
  CheckoutContext,
  CheckoutPlanType,
  AppTab,
  WholesaleOrder,
  CustomRulesSettings
} from './types';
import { EXAMPLE_STARTER_PRODUCTS, isExamplePortfolio } from './data/exampleProducts';
import { INITIAL_CATALOGS } from './data/catalogsData';
import { generateDefault52WeekPlan, calculateStrategyKPIs, auditClashes, autoReslotAndFixClashes } from './utils/promoPlannerEngine';
import { exportPromotionsToCsv, sanitizeProducts } from './utils/csvHelpers';
import { buildSkuPromoDemandMap, computeSkuInventoryForecast } from './utils/inventoryForecast';
import { canClaimFreeTrial } from './utils/entitlements';
import {
  loadCustomRules,
  saveCustomRules,
  loadSavedPromoPlan,
  savePromoPlanLocal,
  loadCrmAccountsLocal,
  loadCrmDealsLocal,
  loadCrmActivitiesLocal,
  loadTradingTermsLocal,
  loadActivityLogsLocal,
  saveJsonArrayToStorage,
  CRM_ACCOUNTS_STORAGE_KEY,
  CRM_DEALS_STORAGE_KEY,
  CRM_ACTIVITIES_STORAGE_KEY,
  TRADING_TERMS_STORAGE_KEY,
  ACTIVITY_LOGS_STORAGE_KEY,
  markGuestLocalWorkDirty,
  hasGuestLocalWorkDirty,
  mergeCatalogCollections,
  countMeaningfulLocalItems,
} from './utils/guestMigration';
import {
  handlePayPalReturn,
  fetchEntitlements,
  consumeClientAiRun,
  getStoredGuestProfile,
  applyPendingGuestCheckoutToUser,
  clearGuestSession,
  isGuestUser,
  startFreeTrial,
} from './lib/billing';
import {
  initAnalytics,
  GA4_MEASUREMENT_ID,
  setUserAnalyticsContext,
  trackModuleAccess,
} from './utils/analytics';
import {
  auth,
  ensureAuthInitialized,
  syncUserProfile,
  saveUserPlanToCloud,
  loadUserPlanFromCloud,
  saveUserCatalogsToCloud,
  loadUserCatalogsFromCloud
} from './lib/firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  Folder,
  Calendar as CalendarIcon,
  SlidersHorizontal,
  ScanBarcode,
  Menu as MenuIcon,
  Info,
  Trash2,
  Upload,
  UserPlus,
  Zap
} from 'lucide-react';

// Components
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { LandingPageView } from './components/LandingPageView';
import { WeekDetailDrawer } from './components/WeekDetailDrawer';
import { AIStrategistModal } from './components/AIStrategistModal';
import { ThemeSelectorModal } from './components/ThemeSelectorModal';
import { SkuRangeUploadModal } from './components/SkuRangeUploadModal';
import { AuthModal } from './components/AuthModal';
import { PricingPaywallModal } from './components/PricingPaywallModal';
import { AboutCompanyModal } from './components/AboutCompanyModal';
import { TradingTermsModal } from './components/TradingTermsModal';
import { OnboardingProductPrompt } from './components/OnboardingProductPrompt';
import { StepNavigationFooter } from './components/StepNavigationFooter';
import { ImportTutorialModal } from './components/ImportTutorialModal';
import { SkuInventoryManagerModal } from './components/SkuInventoryManagerModal';
import { ProductRangeEditorModal } from './components/ProductRangeEditorModal';
import { FloatingStepNavPaddles } from './components/FloatingStepNavPaddles';
import { EnterpriseQuoteModal } from './components/EnterpriseQuoteModal';
import { EnterpriseSidebar } from './components/EnterpriseSidebar';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(() =>
    factory().catch(async (err) => {
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        return await factory();
      } catch {
        throw err;
      }
    })
  );
}

// Screens are downloaded only when first opened.
const CalendarView = lazyWithRetry(() => import('./components/CalendarView').then(m => ({ default: m.CalendarView })));
const ProductCatalogView = lazyWithRetry(() => import('./components/ProductCatalogView').then(m => ({ default: m.ProductCatalogView })));
const AnalyticsView = lazyWithRetry(() => import('./components/AnalyticsView').then(m => ({ default: m.AnalyticsView })));
const MarketIntelView = lazyWithRetry(() => import('./components/MarketIntelView').then(m => ({ default: m.MarketIntelView })));
const ClashAuditView = lazyWithRetry(() => import('./components/ClashAuditView').then(m => ({ default: m.ClashAuditView })));
const ExecutiveReportView = lazyWithRetry(() => import('./components/ExecutiveReportView').then(m => ({ default: m.ExecutiveReportView })));
const ActivityLogView = lazyWithRetry(() => import('./components/ActivityLogView').then(m => ({ default: m.ActivityLogView })));
const CrmModule = lazyWithRetry(() => import('./components/CrmModule').then(m => ({ default: m.CrmModule })));
const BillingInvoicesHub = lazyWithRetry(() => import('./components/BillingInvoicesHub').then(m => ({ default: m.BillingInvoicesHub })));
const SkuDeletionEngineView = lazyWithRetry(() => import('./components/SkuDeletionEngineView').then(m => ({ default: m.SkuDeletionEngineView })));
const BreakevenBasketPitchView = lazyWithRetry(() => import('./components/BreakevenBasketPitchView').then(m => ({ default: m.BreakevenBasketPitchView })));
const TradeStrategyFunnelView = lazyWithRetry(() => import('./components/TradeStrategyFunnelView').then(m => ({ default: m.TradeStrategyFunnelView })));
const WorkspaceDirectoryView = lazyWithRetry(() => import('./components/WorkspaceDirectoryView').then(m => ({ default: m.WorkspaceDirectoryView })));
const WholesaleOrdersHub = lazyWithRetry(() => import('./components/WholesaleOrdersHub').then(m => ({ default: m.WholesaleOrdersHub })));
const ExecutiveDashboardView = lazyWithRetry(() => import('./components/ExecutiveDashboardView').then(m => ({ default: m.ExecutiveDashboardView })));
const PromotionBuilderView = lazyWithRetry(() => import('./components/PromotionBuilderView').then(m => ({ default: m.PromotionBuilderView })));
const CommercialInsightsView = lazyWithRetry(() => import('./components/CommercialInsightsView').then(m => ({ default: m.CommercialInsightsView })));
const StoreScanPoBuilderView = lazyWithRetry(() => import('./components/StoreScanPoBuilderView').then(m => ({ default: m.StoreScanPoBuilderView })));
const CheckoutPageView = lazyWithRetry(() => import('./components/CheckoutPageView').then(m => ({ default: m.CheckoutPageView })));

export default function App() {
  // Initialize analytics telemetry (GA4, Firebase Analytics, Microsoft Clarity)
  useEffect(() => {
    initAnalytics();
  }, []);

  // 1. Auth & User Profile State
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [paywallFeatureTriggered, setPaywallFeatureTriggered] = useState<string>('Premium Feature');
  const [authIntendedMessage, setAuthIntendedMessage] = useState<string | undefined>(undefined);
  const [pendingTabAfterAuth, setPendingTabAfterAuth] = useState<AppTab | null>(null);
  const [pendingTrialAfterAuth, setPendingTrialAfterAuth] = useState(false);
  const [openAddSkuRequest, setOpenAddSkuRequest] = useState<number>(0);

  const openAuthFlow = (opts?: { intendedMessage?: string; isTrialIntent?: boolean; pendingTab?: AppTab }) => {
    setAuthIntendedMessage(opts?.intendedMessage);
    setPendingTrialAfterAuth(Boolean(opts?.isTrialIntent));
    if (opts?.pendingTab) setPendingTabAfterAuth(opts.pendingTab);
    setIsAuthModalOpen(true);
  };

  // Full-Page Friendly Checkout State
  const [checkoutContext, setCheckoutContext] = useState<CheckoutContext>({
    isOpen: false,
    exportId: '',
    itemName: '',
    priceAud: 19,
    planType: 'single_export',
    billingCycle: 'monthly',
    excludesGst: false,
    returnTab: 'overview'
  });

  const [isEnterpriseQuoteOpen, setIsEnterpriseQuoteOpen] = useState(false);
  const [preloadedPromoConfig, setPreloadedPromoConfig] = useState<{
    sku?: string;
    weekNumber?: number;
    discountPercent?: number;
    triggeredAt?: number;
  } | null>(null);

  const handleOpenPromotionBuilderPreloaded = (config: { sku: string; weekNumber?: number; discountPercent?: number }) => {
    setPreloadedPromoConfig({ ...config, triggeredAt: Date.now() });
    setActiveTab('promotion-builder');
    logActivity('Promotion', 'Insight Action Triggered', `Opened Promotion Builder preloaded for SKU ${config.sku}, Week ${config.weekNumber || 1}, Discount ${config.discountPercent || 25}%.`);
    showToast(`Pre-loaded SKU ${config.sku} and suggested modification into Promotion Builder.`, 'success');
  };

  // 2. Core Operational State & Multi-Catalogue Ranges
  const [catalogs, setCatalogs] = useState<SkuCatalog[]>(() => {
    try {
      const saved = localStorage.getItem('rangecraft_user_catalogs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((c: any) => ({
            ...c,
            products: sanitizeProducts(c.products || [])
          }));
        }
      }
    } catch (e) {
      console.warn('Failed to load catalogs from localStorage:', e);
    }
    return INITIAL_CATALOGS.map(c => ({
      ...c,
      products: sanitizeProducts(c.products || [])
    }));
  });

  const [activeCatalogId, setActiveCatalogId] = useState<string>(() => {
    try {
      const savedId = localStorage.getItem('rangecraft_active_catalog_id');
      if (savedId) return savedId;
    } catch (e) {}
    return INITIAL_CATALOGS[0]?.id || 'cat-default-range';
  });

  // Get active catalog products
  const activeCatalog = useMemo(() => {
    return catalogs.find(c => c.id === activeCatalogId) || catalogs[0] || INITIAL_CATALOGS[0] || null;
  }, [catalogs, activeCatalogId]);

  const [products, setProducts] = useState<Product[]>(() => {
    const raw = activeCatalog?.products || [];
    return sanitizeProducts(raw);
  });

  const [customRules, setCustomRules] = useState<CustomRulesSettings>(() => loadCustomRules());

  const [promotions, setPromotions] = useState<WeekPromotion[]>(() => {
    const saved = loadSavedPromoPlan();
    if (saved && saved.length > 0) return saved;
    return generateDefault52WeekPlan(activeCatalog?.products || []);
  });
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace('#/', '').replace('#', '');
      const parts = hash.split('/');
      const tab = parts[0];
      const validTabs: AppTab[] = [
        'overview',
        'dashboard',
        'promotion-builder',
        'commercial-insights',
        'directory',
        'wholesale',
        'calendar',
        'week-studio',
        'catalog',
        'analytics',
        'market-intel',
        'clashes',
        'executive-briefing',
        'activity-log',
        'crm',
        'billing',
        'commercial-journey',
        'deletion-engine',
        'breakeven-basket',
        'scan-order'
      ];
      if (validTabs.includes(tab as AppTab)) {
        return tab as AppTab;
      }
    }
    return 'overview';
  });

  const [selectedWeekNum, setSelectedWeekNum] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace('#/', '').replace('#', '');
      const parts = hash.split('/');
      if (parts[0] === 'week-studio' && parts[1]) {
        const wNum = parseInt(parts[1].replace('w', ''), 10);
        if (!isNaN(wNum) && wNum >= 1 && wNum <= 52) return wNum;
      }
    }
    return 4;
  });

  // Sync activeTab & selectedWeekNum to URL hash and push Google Analytics page views
  useEffect(() => {
    const hash = activeTab === 'week-studio' ? `#/${activeTab}/w${selectedWeekNum}` : `#/${activeTab}`;
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }

    if (typeof window !== 'undefined' && (window as any).gtag) {
      (window as any).gtag('config', GA4_MEASUREMENT_ID, {
        page_path: hash,
        page_title: `RangeCraft — ${activeTab.toUpperCase()}`
      });
      (window as any).gtag('event', 'page_view', {
        page_path: hash,
        page_title: `RangeCraft — ${activeTab.toUpperCase()}`
      });
    }
    trackModuleAccess(activeTab, user?.subscriptionTier || 'free_trial');
  }, [activeTab, selectedWeekNum, user?.subscriptionTier]);

  useEffect(() => {
    if (user) {
      setUserAnalyticsContext(user.uid, user.subscriptionTier, user.companyName);
    }
  }, [user]);

  // Listen to hashchange for browser back/forward navigation
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#/', '').replace('#', '');
      const parts = hash.split('/');
      const tab = parts[0];
      const validTabs: AppTab[] = [
        'overview',
        'dashboard',
        'promotion-builder',
        'commercial-insights',
        'directory',
        'wholesale',
        'calendar',
        'week-studio',
        'catalog',
        'analytics',
        'market-intel',
        'clashes',
        'executive-briefing',
        'activity-log',
        'crm',
        'billing',
        'commercial-journey',
        'deletion-engine',
        'breakeven-basket',
        'scan-order'
      ];
      if (validTabs.includes(tab as AppTab)) {
        const resolvedTab: AppTab = tab === 'overview' && user && !isGuestUser(user) ? 'dashboard' : (tab as AppTab);
        if (resolvedTab !== activeTab) {
          setActiveTab(resolvedTab);
        }
      }
      if (parts[0] === 'week-studio' && parts[1]) {
        const wNum = parseInt(parts[1].replace('w', ''), 10);
        if (!isNaN(wNum) && wNum >= 1 && wNum <= 52 && wNum !== selectedWeekNum) {
          setSelectedWeekNum(wNum);
        }
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [activeTab, selectedWeekNum, user]);
  
  // CRM & Trading Terms State (starts completely blank unless saved locally)
  const [accounts, setAccounts] = useState<CrmAccount[]>(() => loadCrmAccountsLocal());
  const [deals, setDeals] = useState<CrmDeal[]>(() => loadCrmDealsLocal());
  const [activities, setActivities] = useState<CrmActivity[]>(() => loadCrmActivitiesLocal());
  const [tradingTerms, setTradingTerms] = useState<TradingTerms[]>(() => loadTradingTermsLocal());
  const [businessPersona, setBusinessPersona] = useState<BusinessPersona>('brand_sales_rep');

  // Wholesale Carton Orders State (starts completely blank unless user has persisted orders)
  const [wholesaleOrders, setWholesaleOrders] = useState<WholesaleOrder[]>(() => {
    try {
      const saved = localStorage.getItem('rangecraft_wholesale_orders');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('rangecraft_wholesale_orders', JSON.stringify(wholesaleOrders));
      if (wholesaleOrders.length > 0 && (!user || isGuestUser(user))) {
        markGuestLocalWorkDirty(true);
      }
    } catch (e) {}
  }, [wholesaleOrders, user]);

  useEffect(() => {
    saveJsonArrayToStorage(CRM_ACCOUNTS_STORAGE_KEY, accounts);
    saveJsonArrayToStorage(CRM_DEALS_STORAGE_KEY, deals);
    saveJsonArrayToStorage(CRM_ACTIVITIES_STORAGE_KEY, activities);
    saveJsonArrayToStorage(TRADING_TERMS_STORAGE_KEY, tradingTerms);
  }, [accounts, deals, activities, tradingTerms]);
  
  // Admin & Creator Analytics & Payout State
  const [isTradingTermsModalOpen, setIsTradingTermsModalOpen] = useState(false);
  const [activeTradingTermsEditing, setActiveTradingTermsEditing] = useState<TradingTerms | null>(null);
  const [preselectedAccountForTerms, setPreselectedAccountForTerms] = useState<CrmAccount | undefined>(undefined);

  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isImportTutorialOpen, setIsImportTutorialOpen] = useState(false);
  const [isInventoryManagerOpen, setIsInventoryManagerOpen] = useState(false);
  const [isEditRangeOpen, setIsEditRangeOpen] = useState(false);
  const [statusToast, setStatusToast] = useState<{ message: string; type: 'success' | 'info' } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSyncedTime, setLastSyncedTime] = useState<string | null>(null);

  // Save updated product range from ProductRangeEditorModal (recalculates 52-week plan on pricing/spec changes)
  const handleSaveRangeProducts = (updatedProducts: Product[]) => {
    const sanitized = sanitizeProducts(updatedProducts);
    setProducts(sanitized);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: sanitized, updatedAt: new Date().toISOString() } : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    
    // Regenerate and audit promotions with new product pricing/costs
    const updatedPlan = generateDefault52WeekPlan(sanitized);
    const audited = auditClashes(updatedPlan, sanitized, customRules);
    setPromotions(audited);
    
    logActivity('Catalog', 'Updated Range Specifications', `Saved changes to ${sanitized.length} products across active range.`);
    showToast(`Saved specifications for ${sanitized.length} SKUs and recalculated 52-week plan!`, 'success');
  };

  // Save inventory-only updates across products without overwriting custom 52-week promotions
  const handleUpdateProductsInventory = (updatedProducts: Product[]) => {
    const sanitized = sanitizeProducts(updatedProducts);
    setProducts(sanitized);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: sanitized, updatedAt: new Date().toISOString() } : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    setPromotions(prev => auditClashes(prev, sanitized, customRules));
    logActivity('Catalog', 'Updated SKU Inventory', `Updated inventory levels across ${sanitized.length} SKUs.`);
    showToast(`Saved SKU inventory levels for ${sanitized.length} SKUs.`, 'success');
  };

  // Save single inline product edit (e.g. inventory stock edit/clear) without resetting 52-week promotions
  const handleUpdateSingleProduct = (updatedProduct: Product) => {
    const nextRaw = products.map(p => (p.sku === updatedProduct.sku ? updatedProduct : p));
    const sanitized = sanitizeProducts(nextRaw);
    setProducts(sanitized);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: sanitized, updatedAt: new Date().toISOString() } : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    setPromotions(prev => auditClashes(prev, sanitized, customRules));
    logActivity('Catalog', 'Updated SKU', `Updated ${updatedProduct.sku} (${updatedProduct.name}).`);
  };

  const handleUpdateCustomRules = (nextRules: CustomRulesSettings) => {
    const updated: CustomRulesSettings = { ...nextRules, updatedAt: new Date().toISOString() };
    setCustomRules(updated);
    saveCustomRules(updated);
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    setPromotions(prev => auditClashes(prev, products, updated));
    logActivity(
      'Compliance',
      'Updated Custom Scheduling Rules',
      `Set minimum hiatus to ${updated.minHiatusWeeks}w and margin floor to ${updated.minMarginFloorPercent}%.`
    );
    showToast('Custom scheduling rules saved and calendar re-audited.', 'success');
  };

  // Activity Log State (starts completely blank unless saved locally)
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>(() => loadActivityLogsLocal());

  useEffect(() => {
    saveJsonArrayToStorage(ACTIVITY_LOGS_STORAGE_KEY, activityLogs);
  }, [activityLogs]);

  const logActivity = (category: ActivityLogEntry['category'], action: string, description: string) => {
    const entry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: new Date().toISOString(),
      category,
      action,
      description,
      userEmail: user?.email || 'Guest User'
    };
    setActivityLogs(prev => [entry, ...prev].slice(0, 250));
  };

  const lastSyncedUidRef = React.useRef<string | null>(null);
  const pendingTrialRef = React.useRef<boolean>(false);
  useEffect(() => {
    pendingTrialRef.current = pendingTrialAfterAuth;
  }, [pendingTrialAfterAuth]);

  const migrateLocalWorkspaceToCloud = async (profile: UserProfile): Promise<UserProfile> => {
    const uid = profile.uid;
    if (!uid || uid === 'guest-local') return profile;

    let localCatalogsSnapshot: SkuCatalog[] = catalogs;
    try {
      const rawCats = localStorage.getItem('rangecraft_user_catalogs');
      if (rawCats) {
        const parsed = JSON.parse(rawCats);
        if (Array.isArray(parsed) && parsed.length > 0) {
          localCatalogsSnapshot = parsed.map((c: any) => ({
            ...c,
            products: sanitizeProducts(c.products || []),
          }));
        }
      }
    } catch {
      // use state snapshot
    }

    const savedLocalPlan = loadSavedPromoPlan();
    const localPlanSnapshot = savedLocalPlan && savedLocalPlan.length > 0 ? savedLocalPlan : promotions;
    const localDirty = hasGuestLocalWorkDirty();
    const localCounts = countMeaningfulLocalItems(localCatalogsSnapshot, localPlanSnapshot);

    const cloudCatalogs = await loadUserCatalogsFromCloud(uid);
    const mergedCatalogs = mergeCatalogCollections(localCatalogsSnapshot, cloudCatalogs);
    const sanitizedMergedCatalogs = mergedCatalogs.map((c) => ({
      ...c,
      products: sanitizeProducts(c.products || []),
    }));

    if (sanitizedMergedCatalogs.length > 0) {
      setCatalogs(sanitizedMergedCatalogs);
      const nextActiveCat =
        sanitizedMergedCatalogs.find((c) => c.id === activeCatalogId) || sanitizedMergedCatalogs[0];
      if (nextActiveCat) {
        setActiveCatalogId(nextActiveCat.id);
        setProducts(nextActiveCat.products);
      }
      if (localDirty || !cloudCatalogs || cloudCatalogs.length === 0 || localCounts.skus > 0) {
        await saveUserCatalogsToCloud(uid, sanitizedMergedCatalogs);
      }
    }

    const cloudPlan = await loadUserPlanFromCloud(uid);
    const localHasScheduled = localPlanSnapshot.some((p) => !p.isPromoSkipped && Boolean(p.heroSku));
    const cloudHasScheduled = Boolean(cloudPlan && cloudPlan.some((p) => !p.isPromoSkipped && Boolean(p.heroSku)));

    const activeProductsForAudit =
      (sanitizedMergedCatalogs.find((c) => c.id === activeCatalogId) || sanitizedMergedCatalogs[0])?.products ||
      products;

    if (localHasScheduled && (localDirty || !cloudHasScheduled || !cloudPlan || cloudPlan.length === 0)) {
      const auditedLocalPlan = auditClashes(localPlanSnapshot, activeProductsForAudit, customRules);
      setPromotions(auditedLocalPlan);
      savePromoPlanLocal(auditedLocalPlan);
      await saveUserPlanToCloud(uid, auditedLocalPlan);
    } else if (cloudPlan && cloudPlan.length > 0) {
      const auditedCloudPlan = auditClashes(cloudPlan, activeProductsForAudit, customRules);
      setPromotions(auditedCloudPlan);
      savePromoPlanLocal(auditedCloudPlan);
    }

    if (localDirty && (localCounts.skus > 0 || localCounts.scheduledWeeks > 0 || localCounts.scanItems > 0 || localCounts.draftPoLines > 0)) {
      const parts: string[] = [];
      if (localCounts.skus > 0) parts.push(`${localCounts.skus} SKUs`);
      if (localCounts.scanItems > 0) parts.push(`${localCounts.scanItems} scanned products`);
      if (localCounts.draftPoLines > 0) parts.push(`${localCounts.draftPoLines} PO records`);
      if (localCounts.scheduledWeeks > 0) parts.push(`${localCounts.scheduledWeeks} promo weeks`);
      showToast(`Migrated local workspace (${parts.join(', ')}) to your account.`, 'success');
    }

    markGuestLocalWorkDirty(false);

    let finalProfile = profile;
    if (pendingTrialRef.current && canClaimFreeTrial(profile)) {
      pendingTrialRef.current = false;
      setPendingTrialAfterAuth(false);
      try {
        const trialFields = await startFreeTrial();
        finalProfile = { ...profile, ...trialFields };
        setUser(finalProfile);
        showToast('Your 14-day Growth free trial is active!', 'success');
      } catch (trialErr: any) {
        if (trialErr?.message) {
          showToast(trialErr.message, 'info');
        }
      }
    }

    return finalProfile;
  };

  // Listen to Firebase Auth state after persistence initialization
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    ensureAuthInitialized()
      .then(() => {
        if (!active) return;
        unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
          if (!active) return;
          if (firebaseUser) {
            try {
              const baseProfile = await syncUserProfile(firebaseUser);
              const guestSyncedFields = await applyPendingGuestCheckoutToUser(firebaseUser.uid);
              const hasSyncedGuest = Boolean(guestSyncedFields && Object.keys(guestSyncedFields).length > 0);
              const profile = hasSyncedGuest && guestSyncedFields
                ? { ...baseProfile, ...guestSyncedFields }
                : baseProfile;
              if (!active) return;
              setUser(profile);
              if (hasSyncedGuest) {
                showToast('Your guest session purchases & plan entitlements are now synced to your account.', 'success');
              }
              setActiveTab(prev => (prev === 'overview' ? 'dashboard' : prev));
              if (lastSyncedUidRef.current !== firebaseUser.uid) {
                lastSyncedUidRef.current = firebaseUser.uid;
                await migrateLocalWorkspaceToCloud(profile);
              }
            } catch (err) {
              console.error('Error syncing user profile on load:', err);
            }
          } else {
            lastSyncedUidRef.current = null;
            const guestProfile = getStoredGuestProfile();
            setUser(guestProfile);
          }
          if (active) setAuthReady(true);
        });
      })
      .catch((err) => {
        console.error('Firebase Auth initialization failed:', err);
        if (active) setAuthReady(true);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  // Route signed-in accounts out of public marketing landing page while keeping all workspace pages open to guests
  useEffect(() => {
    if (!authReady) return;
    if (user && !isGuestUser(user) && activeTab === 'overview') {
      setActiveTab('dashboard');
    }
  }, [authReady, user, activeTab]);

  // 2. Confirm a payment when PayPal sends the buyer back (needs the signed-in user)
  const paypalReturnHandled = React.useRef(false);
  useEffect(() => {
    if (!user || paypalReturnHandled.current) return;
    paypalReturnHandled.current = true;
    handlePayPalReturn().then(async (result) => {
      if (!result) return;
      showToast(result.message, result.kind);
      const fields = await fetchEntitlements();
      setUser(prev => (prev ? { ...prev, ...fields } : prev));
    }).catch((err) => console.warn('PayPal return handling failed:', err));
  }, [user?.uid]);

  // Save changes to cloud & localStorage
  useEffect(() => {
    try {
      localStorage.setItem('rangecraft_user_catalogs', JSON.stringify(catalogs));
      localStorage.setItem('rangecraft_active_catalog_id', activeCatalogId);
    } catch (e) {}

    if (user && auth.currentUser && auth.currentUser.uid === user.uid && catalogs.length > 0) {
      setIsSaving(true);
      saveUserCatalogsToCloud(user.uid, catalogs)
        .then(() => {
          setIsSaving(false);
          setLastSyncedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        })
        .catch(() => setIsSaving(false));
    } else {
      setLastSyncedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }
  }, [catalogs, activeCatalogId, user?.uid]);

  useEffect(() => {
    savePromoPlanLocal(promotions);

    if (user && auth.currentUser && auth.currentUser.uid === user.uid && promotions.length > 0) {
      setIsSaving(true);
      saveUserPlanToCloud(user.uid, promotions)
        .then(() => {
          setIsSaving(false);
          setLastSyncedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        })
        .catch(() => setIsSaving(false));
    } else {
      setLastSyncedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }
  }, [promotions, user?.uid]);
  
  // Theme State
  const [currentTheme, setCurrentTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('rangecraft_theme') as ThemeMode;
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch (e) {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', currentTheme);
    root.classList.toggle('dark', currentTheme === 'dark');
  }, [currentTheme]);

  const handleSelectTheme = (theme: ThemeMode) => {
    setCurrentTheme(theme);
    logActivity('System', 'Changed UI Theme', `Switched interface color scheme to ${theme}.`);
    try {
      localStorage.setItem('rangecraft_theme', theme);
    } catch (e) {
      // ignore
    }
  };

  const showToast = (message: string, type: 'success' | 'info' = 'success') => {
    setStatusToast({ message, type });
    setTimeout(() => setStatusToast(null), 4500);
  };

  // 2. Computed KPIs & Clash Auditing
  const kpis = useMemo(() => {
    return calculateStrategyKPIs(promotions, products);
  }, [promotions, products]);

  // Selected week promotion
  const selectedPromotion = useMemo(() => {
    return promotions.find(p => p.weekNumber === selectedWeekNum) || promotions[0];
  }, [promotions, selectedWeekNum]);

  // Auth check helper for accessing features & tabs
  const handleProtectedAction = (
    action: () => void, 
    intendedMessage?: string,
    targetTab?: any
  ) => {
    if (!user) {
      setAuthIntendedMessage(intendedMessage || 'Please sign in or create a free account to access this category planning feature.');
      if (targetTab) setPendingTabAfterAuth(targetTab);
      setIsAuthModalOpen(true);
      return false;
    }
    action();
    return true;
  };

  // Paywall check helper for premium paid features
  const handlePaidFeatureAction = (
    action: () => void,
    featureName: string,
    requiredTier: SubscriptionTier = 'pro_planner'
  ) => {
    if (!user) {
      setAuthIntendedMessage(`Create an account to unlock ${featureName} and commercial planning tools.`);
      setIsAuthModalOpen(true);
      return false;
    }

    const tierRank: Record<SubscriptionTier, number> = {
      free_trial: 0,
      starter_plan: 1,
      pro_planner: 2,
      enterprise_tier: 3,
    };

    if ((tierRank[user.subscriptionTier] ?? 0) < (tierRank[requiredTier] ?? 2)) {
      setPaywallFeatureTriggered(featureName);
      setIsPricingModalOpen(true);
      return false;
    }

    action();
    return true;
  };

  const handleSignOut = async () => {
    try {
      clearGuestSession();
      lastSyncedUidRef.current = null;
      await ensureAuthInitialized();
      if (auth.currentUser) {
        await signOut(auth);
      }
      setUser(null);
      logActivity('Auth', 'Signed Out', 'User signed out of their account session. Local device workspace retained.');
      showToast('Signed out. Your saved local workspace data stays on this device.', 'info');
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const handleTabNavigation = (tab: AppTab) => {
    if (tab === 'overview') {
      setActiveTab(user && !isGuestUser(user) ? 'dashboard' : 'overview');
      return;
    }

    setActiveTab(tab);
    logActivity('System', 'Tab Navigation', `Navigated to view: ${tab}`);
  };

  const triggerOpenAddSku = () => {
    setActiveTab('catalog');
    setOpenAddSkuRequest(prev => prev + 1);
  };

  const handleLoadExamplePortfolio = () => {
    const exampleSkus = sanitizeProducts(EXAMPLE_STARTER_PRODUCTS);
    setProducts(exampleSkus);
    setCatalogs(prev =>
      prev.map(c =>
        c.id === activeCatalogId
          ? { ...c, products: exampleSkus, updatedAt: new Date().toISOString() }
          : c
      )
    );
    const newPlan = generateDefault52WeekPlan(exampleSkus);
    setPromotions(auditClashes(newPlan, exampleSkus, customRules));
    logActivity('Catalog', 'Loaded Example Starter Range', `Loaded ${exampleSkus.length} clearly marked demo SKUs.`);
    showToast('Loaded 5 example demo SKUs (marked "Example Data"). Clear or import your CSV anytime.', 'info');
  };

  // 3. Handlers
  const handleUpdatePromotion = (updatedPromo: WeekPromotion) => {
    const newPromotions = promotions.map(p => 
      p.weekNumber === updatedPromo.weekNumber ? updatedPromo : p
    );
    const audited = auditClashes(newPromotions, products, customRules);
    setPromotions(audited);
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    const mechanicDesc = updatedPromo.mechanic?.label || `${updatedPromo.mechanic?.discountValue || 20}% Off`;
    const totalSkus = 1 + (updatedPromo.secondarySkus?.length || 0);
    logActivity('Promotion', 'Updated Week Mechanics', `Updated Week ${updatedPromo.weekNumber} (${updatedPromo.campaignTheme}): ${totalSkus} ${totalSkus === 1 ? 'SKU' : 'SKUs'} (Hero ${updatedPromo.heroSku}), Mechanic: ${mechanicDesc}.`);
    showToast(`Saved Week ${updatedPromo.weekNumber} (${totalSkus} ${totalSkus === 1 ? 'SKU' : 'SKUs'}) & recalculated 52-week plan.`, 'success');
  };

  const handleApplyPromotionsPlan = (nextPromos: WeekPromotion[], message?: string) => {
    const audited = auditClashes(nextPromos, products, customRules);
    setPromotions(audited);
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    const msg = message || 'Updated 52-week seasonal promotional calendar.';
    logActivity('Promotion', 'Seasonal Engine Update', msg);
    showToast(msg, 'success');
  };

  const handleMovePromotion = (sourceWeekNum: number, targetWeekNum: number) => {
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    setPromotions(prev => {
      const next = [...prev];
      const sourceIdx = next.findIndex(p => p.weekNumber === sourceWeekNum);
      const targetIdx = next.findIndex(p => p.weekNumber === targetWeekNum);
      if (sourceIdx === -1 || targetIdx === -1) return prev;

      const sourcePromo = next[sourceIdx];
      const targetPromo = next[targetIdx];

      const tempTheme = sourcePromo.campaignTheme;
      const tempHeroSku = sourcePromo.heroSku;
      const tempSecondarySkus = sourcePromo.secondarySkus;
      const tempMechanic = sourcePromo.mechanic;
      const tempObjective = sourcePromo.strategicObjective;
      const tempPlacement = sourcePromo.cataloguePlacement;
      const tempChannels = sourcePromo.activeChannels;
      const tempNotes = sourcePromo.notes;
      const tempIsAi = sourcePromo.isAiGenerated;

      next[sourceIdx] = {
        ...sourcePromo,
        campaignTheme: targetPromo.campaignTheme,
        heroSku: targetPromo.heroSku,
        secondarySkus: targetPromo.secondarySkus,
        mechanic: targetPromo.mechanic,
        strategicObjective: targetPromo.strategicObjective,
        cataloguePlacement: targetPromo.cataloguePlacement,
        activeChannels: targetPromo.activeChannels,
        notes: targetPromo.notes,
        isAiGenerated: targetPromo.isAiGenerated,
      };

      next[targetIdx] = {
        ...targetPromo,
        campaignTheme: tempTheme,
        heroSku: tempHeroSku,
        secondarySkus: tempSecondarySkus,
        mechanic: tempMechanic,
        strategicObjective: tempObjective,
        cataloguePlacement: tempPlacement,
        activeChannels: tempChannels,
        notes: tempNotes,
        isAiGenerated: tempIsAi,
      };

      return auditClashes(next, products, customRules);
    });

    logActivity('Promotion', 'Drag-and-Drop Reslot', `Swapped promotional campaign between Week ${sourceWeekNum} and Week ${targetWeekNum} via drag-and-drop. Automatically re-audited Custom Rules spacing.`);
    showToast(`Successfully moved promotion to Week ${targetWeekNum} and re-audited Custom Rules.`, 'success');
  };

  const handleSelectWeek = (weekNum: number) => {
    setSelectedWeekNum(weekNum);
  };

  const handleOpenWeekStudio = (weekNum: number) => {
    setSelectedWeekNum(weekNum);
    setActiveTab('week-studio');
    logActivity('Promotion', 'Opened Week Studio', `Opened Week Studio inspection for Week ${weekNum}.`);
  };

  const handleSelectCatalog = (catId: string) => {
    const target = catalogs.find(c => c.id === catId);
    if (!target) return;
    const sanitized = sanitizeProducts(target.products || []);
    setActiveCatalogId(catId);
    setProducts(sanitized);
    const newPlan = generateDefault52WeekPlan(sanitized);
    setPromotions(auditClashes(newPlan, sanitized, customRules));
    logActivity('Catalog', 'Switched Active Catalog', `Switched active catalog range to "${target.name}" (${sanitized.length} SKUs).`);
    showToast(`Switched active catalogue to "${target.name}".`, 'info');
  };

  const handleCreateCatalog = (newCat: SkuCatalog) => {
    setCatalogs(prev => [...prev, newCat]);
    setActiveCatalogId(newCat.id);
    setProducts(newCat.products);
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    if (newCat.products.length > 0) {
      const newPlan = generateDefault52WeekPlan(newCat.products);
      setPromotions(auditClashes(newPlan, newCat.products, customRules));
    }
    logActivity('Catalog', 'Created Catalogue Range', `Created new range catalogue "${newCat.name}" with ${newCat.products.length} SKUs.`);
    showToast(`Created new catalogue "${newCat.name}".`, 'success');
  };

  const handleUpdateCatalog = (updatedCat: SkuCatalog) => {
    setCatalogs(prev => prev.map(c => c.id === updatedCat.id ? updatedCat : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    if (updatedCat.id === activeCatalogId) {
      setProducts(updatedCat.products);
      const audited = auditClashes(promotions, updatedCat.products, customRules);
      setPromotions(audited);
    }
    logActivity('Catalog', 'Updated Catalogue', `Updated catalogue "${updatedCat.name}" settings and SKU items.`);
    showToast(`Saved changes to catalogue "${updatedCat.name}".`, 'success');
  };

  const handleDeleteCatalog = (catId: string) => {
    const target = catalogs.find(c => c.id === catId);
    if (!target) return;
    if (catalogs.length <= 1) {
      showToast('You must have at least one catalogue range.', 'info');
      return;
    }
    const remaining = catalogs.filter(c => c.id !== catId);
    setCatalogs(remaining);
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    if (activeCatalogId === catId) {
      const nextActive = remaining[0];
      setActiveCatalogId(nextActive.id);
      setProducts(nextActive.products);
      const newPlan = generateDefault52WeekPlan(nextActive.products);
      setPromotions(auditClashes(newPlan, nextActive.products, customRules));
    }
    logActivity('Catalog', 'Deleted Catalogue', `Deleted catalogue range "${target.name}".`);
    showToast(`Deleted catalogue "${target.name}".`, 'info');
  };

  const handleDeleteProduct = (sku: string) => {
    const nextProducts = products.filter(p => p.sku !== sku);
    setProducts(nextProducts);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: nextProducts, updatedAt: new Date().toISOString() } : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    const audited = auditClashes(promotions, nextProducts, customRules);
    setPromotions(audited);
    logActivity('Catalog', 'Deleted SKU', `Deleted SKU ${sku} from catalog.`);
    showToast(`Deleted SKU ${sku} from active catalogue.`, 'info');
  };

  const handleDeleteMultipleProducts = (skus: string[]) => {
    if (skus.length === 0) return;
    const nextProducts = products.filter(p => !skus.includes(p.sku));
    setProducts(nextProducts);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: nextProducts, updatedAt: new Date().toISOString() } : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    const audited = auditClashes(promotions, nextProducts, customRules);
    setPromotions(audited);
    logActivity('Catalog', 'Bulk Deleted SKUs', `Deleted ${skus.length} SKUs (${skus.slice(0, 3).join(', ')}${skus.length > 3 ? '...' : ''}) from catalog.`);
    showToast(`Deleted ${skus.length} SKUs from active catalogue.`, 'info');
  };

  const handleClearAllProducts = () => {
    setProducts([]);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: [], updatedAt: new Date().toISOString() } : c));
    setPromotions(auditClashes(promotions, [], customRules));
    logActivity('Catalog', 'Cleared All SKUs', `Cleared all SKUs from active catalogue.`);
    showToast(`Cleared all SKUs from active catalogue.`, 'info');
  };

  const handleAddProduct = (newProduct: Product) => {
    if (user && !isGuestUser(user)) {
      const limit = user.maxSkusAllowed ?? 1;
      if (!user.unlimitedAi && user.subscriptionTier !== 'enterprise_tier' && products.length >= limit) {
        setPaywallFeatureTriggered(`SKU Range Limit (${limit} SKUs on your current plan)`);
        setIsPricingModalOpen(true);
        return;
      }
    }
    const updatedProducts = [...products, newProduct];
    setProducts(updatedProducts);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: updatedProducts, updatedAt: new Date().toISOString() } : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    setPromotions(prev => auditClashes(prev, updatedProducts, customRules));
    logActivity('Catalog', 'Added SKU', `Added new custom SKU ${newProduct.sku} (${newProduct.name}, RRP $${newProduct.rrp}) to catalog.`);
    showToast(`Added SKU ${newProduct.sku} to range catalog.`);
  };

  const handleImportOnly = (importedProducts: Product[]) => {
    setProducts(importedProducts);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: importedProducts, updatedAt: new Date().toISOString() } : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    const audited = auditClashes(promotions, importedProducts, customRules);
    setPromotions(audited);
    logActivity('Catalog', 'Imported CSV Catalog', `Successfully imported ${importedProducts.length} SKUs via CSV range upload.`);
    showToast(`Successfully imported ${importedProducts.length} SKUs into catalog.`, 'info');
  };

  const handleImportAndGeneratePlan = (importedProducts: Product[]) => {
    setProducts(importedProducts);
    setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: importedProducts, updatedAt: new Date().toISOString() } : c));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    const newPlan = generateDefault52WeekPlan(importedProducts);
    setPromotions(auditClashes(newPlan, importedProducts, customRules));
    setActiveTab('calendar');
    logActivity('Promotion', 'Imported Range & Generated Plan', `Imported ${importedProducts.length} SKUs and auto-generated 52-week promotional plan.`);
    showToast(`Imported ${importedProducts.length} SKUs & auto-generated compliant 52-week promotional plan!`, 'success');
  };

  const handleAutoGeneratePlanFromRange = () => {
    if (products.length === 0) {
      showToast('Upload or add at least one product SKU first.', 'info');
      setActiveTab('catalog');
      return;
    }
    const newPlan = generateDefault52WeekPlan(products);
    setPromotions(auditClashes(newPlan, products, customRules));
    if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
    setActiveTab('calendar');
    logActivity('Promotion', 'Auto-Generated 52-Week Plan', `Regenerated 52-week promotional plan using ${products.length} current catalog SKUs.`);
    showToast(`Regenerated 52-week calendar using ${products.length} current catalog SKUs.`, 'success');
  };

  const handleAutoFixClashes = () => {
    if (products.length === 0) {
      showToast('Upload or add at least one product SKU first.', 'info');
      setActiveTab('catalog');
      return;
    }
    const applyReslot = () => {
      const result = autoReslotAndFixClashes(promotions, products);
      setPromotions(auditClashes(result.repairedPromotions, products, customRules));
      if (!user || isGuestUser(user)) markGuestLocalWorkDirty(true);
      logActivity('Compliance', 'Auto-Reslotted Custom Rules', `Ran 1-click Custom Rules auto-reslot algorithm. Resolved ${result.fixedClashesCount} potential clashes.`);
      if (result.fixedClashesCount > 0) {
        showToast(
          `Successfully auto-reslotted calendar! Resolved ${result.fixedClashesCount} clash${result.fixedClashesCount > 1 ? 'es' : ''} (100% aligned with Custom ${customRules.minHiatusWeeks}-Week Hiatus & category rules).`,
          'success'
        );
      } else {
        showToast(`Calendar auto-reslotted: 100% aligned with Custom ${customRules.minHiatusWeeks}-Week Hiatus and zero clashes.`, 'success');
      }
    };

    if (!user || isGuestUser(user)) {
      applyReslot();
      return;
    }

    handlePaidFeatureAction(applyReslot, '1-Click Auto-Reslot (Custom Rules)');
  };

  const handleOpenCheckoutPage = (opts: {
    exportId: string;
    itemName: string;
    priceAud: number;
    planType: CheckoutPlanType;
    billingCycle?: 'monthly' | 'annual';
    excludesGst?: boolean;
  }) => {
    setCheckoutContext({
      isOpen: true,
      exportId: opts.exportId,
      itemName: opts.itemName,
      priceAud: opts.priceAud,
      planType: opts.planType,
      billingCycle: opts.billingCycle || 'monthly',
      excludesGst: false,
      returnTab: activeTab
    });
  };

  const handleOpenMicroCheckout = (
    exportId: string, 
    itemName: string, 
    priceAud = 19, 
    planType: CheckoutPlanType = 'single_export'
  ) => {
    handleOpenCheckoutPage({
      exportId,
      itemName,
      priceAud,
      planType,
      billingCycle: 'monthly',
      excludesGst: false
    });
  };

  const handleOpenAiStrategist = () => {
    if (products.length === 0) {
      showToast('Upload or add at least one product SKU first.', 'info');
      setActiveTab('catalog');
      return;
    }
    handleProtectedAction(() => {
      const totalAiAvailable = (user?.aiGenerationsRemaining || 0) + (user?.aiTopUpCredits || 0);
      if (user && !user.unlimitedAi && totalAiAvailable <= 0) {
        setPaywallFeatureTriggered('AI Scenario Strategist Credits');
        setIsPricingModalOpen(true);
        return;
      }
      setIsAiModalOpen(true);
      logActivity('AI Strategy', 'Opened Gemini AI Strategist', 'Opened AI strategy copilot simulation modal.');
    }, 'Sign in to run AI Promotional Strategy simulations.');
  };

  const handleApplyAiStrategy = async (aiPromotions: WeekPromotion[]) => {
    const audited = auditClashes(aiPromotions, products);
    setPromotions(audited);
    if (user) {
      try {
        await consumeClientAiRun();
        const fields = await fetchEntitlements();
        setUser(prev => (prev ? { ...prev, ...fields } : prev));
      } catch (err) {
        console.warn('Could not refresh AI allowance:', err);
      }
    }
    logActivity('AI Strategy', 'Deployed AI Scenario Plan', 'Successfully deployed AI optimized promotional schedule across 52-week calendar.');
    showToast(`AI Promotional Scenario successfully deployed.`);
  };

  const handleOpenTradingTermsModal = (terms?: TradingTerms | null, targetAccount?: CrmAccount) => {
    setActiveTradingTermsEditing(terms || null);
    setPreselectedAccountForTerms(targetAccount);
    setIsTradingTermsModalOpen(true);
  };

  const handleSaveTradingTerms = (savedTerms: TradingTerms) => {
    setTradingTerms(prev => {
      const idx = prev.findIndex(t => t.id === savedTerms.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = savedTerms;
        return next;
      } else {
        return [savedTerms, ...prev];
      }
    });
    logActivity('CRM', 'Updated Trading Terms', `Configured terms for ${savedTerms.targetAccountName} (${savedTerms.baseRatePercent}% scan, $${savedTerms.overAndAboveSpendAud.toLocaleString()} O&A spend).`);
    showToast(`Saved trading terms agreement for ${savedTerms.targetAccountName}!`, 'success');
  };


  const handleExportCsv = () => {
    handlePaidFeatureAction(() => {
      const csv = exportPromotionsToCsv(promotions, products);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `RangeCraft_AU_52Week_Plan_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      logActivity('Export', 'Exported 52-Week Plan CSV', 'Downloaded full 52-week promotional plan CSV export.');
      showToast(`Exported 52-week calendar CSV.`);
    }, 'Full 52-Week Master Plan CSV Export');
  };

  const isLight = currentTheme === 'light';

  return (
    <div 
      data-theme={currentTheme}
      className={`min-h-screen flex flex-col font-sans overflow-x-hidden transition-colors duration-200 ${
        isLight 
          ? 'bg-[#f8fafc] text-slate-900 selection:bg-blue-500 selection:text-white' 
          : 'bg-[#0b0f17] text-slate-100 selection:bg-blue-500 selection:text-white'
      }`}
    >
      {/* Toast Notification */}
      {statusToast && (
        <div className="no-print fixed bottom-20 md:bottom-6 inset-x-3 md:inset-x-auto md:right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900/95 text-white border border-slate-700 shadow-2xl backdrop-blur-md text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 duration-200 max-w-md md:max-w-sm">
          <div className={`w-2 h-2 rounded-full shrink-0 ${statusToast.type === 'success' ? 'bg-emerald-400' : 'bg-blue-400'}`} />
          <span className="leading-snug">{statusToast.message}</span>
        </div>
      )}

      <React.Suspense fallback={<div role="status" className="min-h-[60vh] flex items-center justify-center text-sm text-slate-500">Loading…</div>}>
      {checkoutContext.isOpen ? (
        <ErrorBoundary
          variant="view"
          resetKey="checkout-view"
          returnHomeLabel="Back to Workspace"
          onReturnHome={() => {
            const target =
              checkoutContext.returnTab && checkoutContext.returnTab !== 'overview'
                ? checkoutContext.returnTab
                : user
                ? 'dashboard'
                : 'overview';
            setCheckoutContext(prev => ({ ...prev, isOpen: false }));
            setActiveTab(target);
          }}
        >
          <CheckoutPageView
            exportId={checkoutContext.exportId}
            itemName={checkoutContext.itemName}
            initialPlanType={checkoutContext.planType}
            returnTab={checkoutContext.returnTab}
            user={user}
            onBack={() => {
              const target =
                checkoutContext.returnTab && checkoutContext.returnTab !== 'overview'
                  ? checkoutContext.returnTab
                  : user
                  ? 'dashboard'
                  : 'overview';
              setCheckoutContext(prev => ({ ...prev, isOpen: false }));
              setActiveTab(target);
            }}
            onRequireAuth={() => {
              setAuthIntendedMessage('Sign in or create an account to continue to PayPal.');
              setIsAuthModalOpen(true);
            }}
            onPaymentSuccess={(updatedFields, meta) => {
              setUser(prev => {
                if (prev) return { ...prev, ...updatedFields };
                return updatedFields as UserProfile;
              });
              const target =
                checkoutContext.returnTab && checkoutContext.returnTab !== 'overview'
                  ? checkoutContext.returnTab
                  : 'dashboard';
              setCheckoutContext(prev => ({ ...prev, isOpen: false }));
              setActiveTab(target);
              const modeDesc = meta?.isGuest ? 'Guest workspace unlocked.' : 'Entitlements updated.';
              logActivity('Finance', 'Checkout Completed', `Completed checkout for ${checkoutContext.itemName}. ${modeDesc}`);
              showToast(`${checkoutContext.itemName} activated! ${modeDesc}`, 'success');
            }}
            onTrialStarted={async () => {
              const fields = isGuestUser(user) ? getStoredGuestProfile() || {} : await fetchEntitlements();
              setUser(prev => (prev ? { ...prev, ...fields } : (fields as UserProfile)));
              setCheckoutContext(prev => ({ ...prev, isOpen: false }));
              setActiveTab('dashboard');
              showToast('Your 14-day Growth trial has started.', 'success');
            }}
          />
        </ErrorBoundary>
      ) : (
        <>
      {/* Global Navigation Header */}
      <Header
        activeTab={activeTab}
        setActiveTab={handleTabNavigation}
        kpis={kpis}
        user={user}
        onOpenAuthModal={() => {
          setAuthIntendedMessage(undefined);
          setIsAuthModalOpen(true);
        }}
        onOpenPricingModal={() => {
          setPaywallFeatureTriggered('Commercial Plans & Top-Ups');
          setIsPricingModalOpen(true);
        }}
        onSignOut={handleSignOut}
        onOpenAiOptimizer={handleOpenAiStrategist}
        onExportCsv={handleExportCsv}
        onOpenAddSku={triggerOpenAddSku}
        onOpenUploadModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
        onOpenAboutModal={() => setIsAboutModalOpen(true)}
        onOpenInventoryManager={() => setIsInventoryManagerOpen(true)}
        onOpenEditRange={() => setIsEditRangeOpen(true)}
        selectedWeekNum={selectedWeekNum}
        currentTheme={currentTheme}
        onOpenThemeModal={() => setIsThemeModalOpen(true)}
        onSelectTheme={handleSelectTheme}
        isSaving={isSaving}
        lastSyncedTime={lastSyncedTime}
        productsCount={products.length}
      />

      {/* Main Content Area */}
      {activeTab === 'overview' ? (
        <main className="flex-1 w-full">
          <LandingPageView
            kpis={kpis}
            currentTheme={currentTheme}
            user={user}
            onNavigateTab={handleTabNavigation}
            onOpenAiOptimizer={handleOpenAiStrategist}
            onOpenUploadModal={() => handlePaidFeatureAction(() => setIsUploadModalOpen(true), 'Custom CSV SKU Range Import')}
            onAutoFixClashes={handleAutoFixClashes}
            onOpenAuthModal={() => {
              setAuthIntendedMessage(undefined);
              setIsAuthModalOpen(true);
            }}
            onOpenPricingModal={() => {
              setPaywallFeatureTriggered('Starter, Growth & Enterprise Plans');
              setIsPricingModalOpen(true);
            }}
            onOpenEnterpriseQuote={() => setIsEnterpriseQuoteOpen(true)}
            onStartCheckout={(opts) => handleOpenCheckoutPage(opts)}
            onOpenAboutModal={() => setIsAboutModalOpen(true)}
          />
        </main>
      ) : (
        <div className="flex flex-1 min-h-[calc(100vh-4rem)] w-full">
          <EnterpriseSidebar
            activeTab={activeTab}
            onSelectTab={handleTabNavigation}
            user={user}
            onOpenAuthModal={() => {
              setAuthIntendedMessage(undefined);
              setIsAuthModalOpen(true);
            }}
            onOpenPricingModal={() => {
              setPaywallFeatureTriggered('Commercial Plans & Top-Ups');
              setIsPricingModalOpen(true);
            }}
            onLogout={handleSignOut}
            skusAtRiskCount={(() => {
              if (products.length === 0) return 0;
              const riskSet = new Set<string>();
              promotions.forEach((p) => {
                if ((p.projectedMarginPercent || 0) < 25 && p.heroSku) {
                  riskSet.add(p.heroSku);
                }
              });
              const demandMap = buildSkuPromoDemandMap(products, promotions);
              products.forEach((p) => {
                const inv = computeSkuInventoryForecast(p, demandMap.get(p.sku));
                if (inv.hasInventory && inv.stockStatus === 'CRITICAL') {
                  riskSet.add(p.sku);
                }
              });
              return riskSet.size;
            })()}
            clashCount={kpis.totalClashesCount}
            productsCount={products.length}
          />
          <main className="flex-1 min-w-0 max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 md:pb-8 space-y-5 sm:space-y-6">
          <ErrorBoundary
            variant="view"
            resetKey={`${activeTab}-${selectedWeekNum}`}
            onReturnHome={() => setActiveTab(user ? 'dashboard' : 'overview')}
            returnHomeLabel={user ? 'Back to Dashboard' : 'Back to Home'}
          >
          {isGuestUser(user) && (
            <div className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
              isLight
                ? 'bg-indigo-50/90 border-indigo-200 text-indigo-950'
                : 'bg-indigo-950/30 border-indigo-800/70 text-indigo-100'
            }`}>
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5 sm:mt-0" />
                <div className="min-w-0">
                  <span className="font-bold">Guest Workspace Active:</span>{' '}
                  <span className="opacity-90">Your checkout entitlements are stored on this device. Create a free account anytime to sync across devices and save your 52-week plan to the cloud.</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthIntendedMessage('Create a free account to permanently save your guest purchases and workspace to the cloud.');
                  setIsAuthModalOpen(true);
                }}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Create Account to Save &amp; Sync</span>
              </button>
            </div>
          )}

          {isExamplePortfolio(products) && (
            <div className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
              isLight
                ? 'bg-amber-50/90 border-amber-200 text-amber-950'
                : 'bg-amber-950/30 border-amber-800/70 text-amber-100'
            }`}>
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                <div className="min-w-0">
                  <span className="font-bold">Example Starter Range Active (Demo Data):</span>{' '}
                  <span className="opacity-90">Showing 5 sample SKUs for preview calculations. Replace with your own CSV range or add SKUs anytime.</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-amber-100/60 dark:hover:bg-amber-900/40 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearAllProducts}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Example Data</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'scan-order' && (
            <StoreScanPoBuilderView
              currentTheme={currentTheme}
              rangeProducts={products}
              showToast={showToast}
            />
          )}

          {activeTab === 'dashboard' && (
            <ExecutiveDashboardView
              user={user}
              products={products}
              promotions={promotions}
              kpis={kpis}
              currentTheme={currentTheme}
              onSelectTab={handleTabNavigation}
              onOpenWeekStudio={handleOpenWeekStudio}
              onOpenUploadModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
              onOpenAddProductModal={triggerOpenAddSku}
              onLoadExamplePortfolio={handleLoadExamplePortfolio}
              onAutoFormulatePlan={handleOpenAiStrategist}
              onOpenPromotionBuilderWithConfig={handleOpenPromotionBuilderPreloaded}
            />
          )}

          {activeTab === 'promotion-builder' && (
            <PromotionBuilderView
              products={products}
              promotions={promotions}
              selectedWeekNum={selectedWeekNum}
              currentTheme={currentTheme}
              onSavePromotion={handleUpdatePromotion}
              onUpdateProduct={handleUpdateSingleProduct}
              onSelectTab={handleTabNavigation}
              onOpenAddProductModal={triggerOpenAddSku}
              showToast={showToast}
              preloadedConfig={preloadedPromoConfig}
            />
          )}

          {activeTab === 'commercial-insights' && (
            <CommercialInsightsView
              products={products}
              promotions={promotions}
              kpis={kpis}
              currentTheme={currentTheme}
              onSelectTab={handleTabNavigation}
              onOpenWeekStudio={handleOpenWeekStudio}
              onAutoFixClashes={handleAutoFixClashes}
              onOpenAiOptimizer={handleOpenAiStrategist}
              onOpenAddProductModal={triggerOpenAddSku}
              onOpenPromotionBuilderWithConfig={handleOpenPromotionBuilderPreloaded}
            />
          )}

          {activeTab === 'directory' && (
            <WorkspaceDirectoryView
              currentTheme={currentTheme}
              userProfile={user}
              productsCount={products.length}
              activeWeeksCount={promotions.filter(p => p.mechanic && p.mechanic.discountValue > 0).length}
              clashesCount={kpis.totalClashesCount}
              blendedMarginPercent={kpis.blendedPromoMarginPercent}
              crmAccountsCount={accounts.length}
              wholesaleOrdersCount={wholesaleOrders.length}
              activityLogsCount={activityLogs.length}
              onNavigateTab={handleTabNavigation}
              onOpenImportModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
              onOpenAiOptimizer={handleOpenAiStrategist}
              onOpenThemeModal={() => setIsThemeModalOpen(true)}
              onStartFreeTrial={() => setIsPricingModalOpen(true)}
              onBuyAiTopUp={() =>
                handleOpenCheckoutPage({
                  exportId: 'ai_topup_50',
                  itemName: '+50 Scenario Top-Up Pack',
                  priceAud: 29,
                  planType: 'ai_topup',
                  excludesGst: false
                })
              }
              onOpenAuthModal={() => {
                setAuthIntendedMessage(undefined);
                setIsAuthModalOpen(true);
              }}
            />
          )}

          {activeTab === 'wholesale' && (
            <WholesaleOrdersHub
              orders={wholesaleOrders}
              products={products}
              currentTheme={currentTheme}
              onAddOrder={(order) => {
                setWholesaleOrders(prev => [order, ...prev]);
                logActivity('Finance', 'Created Wholesale PO', `Created wholesale carton order ${order.id} for ${order.accountName} ($${order.totalAud.toFixed(2)}).`);
              }}
              onUpdateStatus={(orderId, status) => {
                setWholesaleOrders(prev => prev.map(o => o.id === orderId ? { ...o, status } : o));
                logActivity('Finance', 'Updated Wholesale PO Status', `Order ${orderId} marked as ${status}.`);
              }}
              showToast={(msg, type) => showToast(msg, type === 'warning' ? 'info' : type)}
            />
          )}

          {/* Top Onboarding & Product Range Setup Banner */}
          {products.length === 0 && activeTab === 'catalog' && (
            <OnboardingProductPrompt
              products={products}
              onOpenAddProductModal={triggerOpenAddSku}
              onOpenCsvImportModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
              onOpenAutoBuildModal={() => handlePaidFeatureAction(handleAutoGeneratePlanFromRange, 'Auto-Build 52-Week Promo Plan')}
              onLoadBenchmarkPortfolio={handleLoadExamplePortfolio}
              onNavigateTab={handleTabNavigation}
            />
          )}

          {activeTab === 'commercial-journey' && (
            <TradeStrategyFunnelView
              products={products}
              promotions={promotions}
              currentTheme={currentTheme}
              user={user}
              onUpdatePromotions={(newPromos) => {
                setPromotions(newPromos);
                logActivity('Promotion', 'Updated Scenario Plan', 'Applied new promotional plan scenario.');
              }}
              onImportProducts={(newProducts) => {
                setProducts(newProducts);
                setCatalogs(prev => prev.map(c => c.id === activeCatalogId ? { ...c, products: newProducts, updatedAt: new Date().toISOString() } : c));
                logActivity('Catalog', 'Loaded Products', `Imported ${newProducts.length} SKUs into active catalog.`);
              }}
              onAutoFixClashes={handleAutoFixClashes}
              onNavigateTab={handleTabNavigation}
              onOpenPricingModal={() => {
                setPaywallFeatureTriggered('Commercial Strategy Suite');
                setIsPricingModalOpen(true);
              }}
              onOpenAuthModal={() => {
                setAuthIntendedMessage(undefined);
                setIsAuthModalOpen(true);
              }}
              showToast={showToast}
            />
          )}

          {activeTab === 'calendar' && (
            <>
              <CalendarView
                promotions={promotions}
                products={products}
                selectedWeekNum={selectedWeekNum}
                onSelectWeek={handleSelectWeek}
                onOpenWeekStudio={handleOpenWeekStudio}
                onOpenAiOptimizer={handleOpenAiStrategist}
                onAutoFixClashes={handleAutoFixClashes}
                onMovePromotion={handleMovePromotion}
                onSavePromotion={handleUpdatePromotion}
                onUpdatePromotions={handleApplyPromotionsPlan}
                userProfile={user}
                onUnlockExport={handleOpenMicroCheckout}
                onOpenPricingModal={() => {
                  setPaywallFeatureTriggered('52-Week Full Calendar Access (Q3-Q4)');
                  setIsPricingModalOpen(true);
                }}
                onOpenInventoryManager={() => setIsInventoryManagerOpen(true)}
                onOpenEditRange={() => setIsEditRangeOpen(true)}
                onOpenAddSku={triggerOpenAddSku}
                onOpenUploadModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
                onLoadExamplePortfolio={handleLoadExamplePortfolio}
                currentTheme={currentTheme}
                onSelectTheme={handleSelectTheme}
                activeTab={activeTab}
                onSelectTab={handleTabNavigation}
              />
              <StepNavigationFooter
                currentTab={activeTab}
                onNavigateTab={handleTabNavigation}
                currentTheme={currentTheme}
                onOpenPricingModal={() => {
                  setPaywallFeatureTriggered('Growth Plan Workflow');
                  setIsPricingModalOpen(true);
                }}
              />
            </>
          )}

          {activeTab === 'week-studio' && (
            selectedPromotion ? (
              <WeekDetailDrawer
                weekPromotion={selectedPromotion}
                products={products}
                allPromotions={promotions}
                onSavePromotion={handleUpdatePromotion}
                onUpdateProduct={handleUpdateSingleProduct}
                onNavigateWeek={handleSelectWeek}
                onClose={() => setActiveTab('calendar')}
                onMovePromotion={handleMovePromotion}
              />
            ) : (
              <div className={`rounded-2xl border p-8 text-center space-y-4 ${isLight ? 'bg-white border-slate-200' : 'bg-[#111726] border-slate-800'}`}>
                <h2 className="text-base font-bold">Week {selectedWeekNum} Not Found</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add SKUs or return to the 52-Week Promo Planner to select an active campaign week.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('calendar')}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold cursor-pointer"
                  >
                    Return to 52-Week Calendar
                  </button>
                  <button
                    type="button"
                    onClick={triggerOpenAddSku}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Add Single SKU
                  </button>
                </div>
              </div>
            )
          )}

          {activeTab === 'catalog' && (
            <>
              <ProductCatalogView
                products={products}
                promotions={promotions}
                catalogs={catalogs}
                activeCatalogId={activeCatalogId}
                onSelectCatalog={handleSelectCatalog}
                onCreateCatalog={handleCreateCatalog}
                onUpdateCatalog={handleUpdateCatalog}
                onDeleteCatalog={handleDeleteCatalog}
                onAddProduct={handleAddProduct}
                onUpdateProduct={handleUpdateSingleProduct}
                onImportProducts={handleImportOnly}
                onDeleteProduct={handleDeleteProduct}
                onDeleteMultipleProducts={handleDeleteMultipleProducts}
                onClearAllProducts={handleClearAllProducts}
                onOpenUploadModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
                onAutoGeneratePlanFromRange={handleAutoGeneratePlanFromRange}
                onLoadExamplePortfolio={handleLoadExamplePortfolio}
                openAddSkuTrigger={openAddSkuRequest}
                onUnlockExport={handleOpenMicroCheckout}
                onOpenPricingModal={() => {
                  setPaywallFeatureTriggered('SKU Deletion Engine & Rationalisation Audit');
                  setIsPricingModalOpen(true);
                }}
                userProfile={user}
                currentTheme={currentTheme}
                onSelectTab={handleTabNavigation}
              />
              <StepNavigationFooter
                currentTab={activeTab}
                onNavigateTab={handleTabNavigation}
                currentTheme={currentTheme}
                onOpenPricingModal={() => {
                  setPaywallFeatureTriggered('Growth Plan Workflow');
                  setIsPricingModalOpen(true);
                }}
              />
            </>
          )}

          {activeTab === 'deletion-engine' && (
            <SkuDeletionEngineView
              products={products}
              promotions={promotions}
              onDeleteProduct={handleDeleteProduct}
              onDeleteMultipleProducts={handleDeleteMultipleProducts}
              onImportProducts={handleImportOnly}
              onAddSku={triggerOpenAddSku}
              onImportCsv={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
              onLoadExample={handleLoadExamplePortfolio}
              userProfile={user}
              currentTheme={currentTheme}
              onUnlockExport={handleOpenMicroCheckout}
              onOpenPricingModal={() => {
                setPaywallFeatureTriggered('SKU Deletion Engine & Rationalisation Audit');
                setIsPricingModalOpen(true);
              }}
            />
          )}

          {activeTab === 'breakeven-basket' && (
            <BreakevenBasketPitchView
              products={products}
              promotions={promotions}
              userProfile={user}
              currentTheme={currentTheme}
              onUnlockExport={handleOpenMicroCheckout}
              onOpenWeekStudio={handleOpenWeekStudio}
              onAddSku={triggerOpenAddSku}
              onImportCsv={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
              onLoadExample={handleLoadExamplePortfolio}
            />
          )}

          {activeTab === 'crm' && (
            <CrmModule
              accounts={accounts}
              setAccounts={setAccounts}
              deals={deals}
              setDeals={setDeals}
              activities={activities}
              setActivities={setActivities}
              tradingTerms={tradingTerms}
              setTradingTerms={setTradingTerms}
              onOpenTradingTermsModal={handleOpenTradingTermsModal}
              products={products}
              currentTheme={currentTheme}
              businessPersona={businessPersona}
              setBusinessPersona={setBusinessPersona}
              showToast={showToast}
              logActivity={logActivity}
            />
          )}

          {activeTab === 'market-intel' && (
            <MarketIntelView
              products={products}
              currentTheme={currentTheme}
              onAddSku={triggerOpenAddSku}
              onLoadExample={handleLoadExamplePortfolio}
            />
          )}

          {activeTab === 'analytics' && (
            <>
              <AnalyticsView
                promotions={promotions}
                products={products}
                kpis={kpis}
                currentTheme={currentTheme}
                onSelectTab={handleTabNavigation}
                onAddSku={triggerOpenAddSku}
                onImportCsv={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
                onLoadExample={handleLoadExamplePortfolio}
              />
              <StepNavigationFooter
                currentTab={activeTab}
                onNavigateTab={handleTabNavigation}
                currentTheme={currentTheme}
                onOpenPricingModal={() => {
                  setPaywallFeatureTriggered('Growth Plan Workflow');
                  setIsPricingModalOpen(true);
                }}
              />
            </>
          )}

          {activeTab === 'clashes' && (
            <>
              <ClashAuditView
                promotions={promotions}
                products={products}
                customRules={customRules}
                onUpdateCustomRules={handleUpdateCustomRules}
                onOpenWeekStudio={handleOpenWeekStudio}
                onAutoFixClashes={handleAutoFixClashes}
                currentTheme={currentTheme}
                onSelectTab={handleTabNavigation}
                onAddSku={triggerOpenAddSku}
                onImportCsv={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
                onLoadExample={handleLoadExamplePortfolio}
              />
              <StepNavigationFooter
                currentTab={activeTab}
                onNavigateTab={handleTabNavigation}
                currentTheme={currentTheme}
                onOpenPricingModal={() => {
                  setPaywallFeatureTriggered('Growth Plan Workflow');
                  setIsPricingModalOpen(true);
                }}
              />
            </>
          )}

          {activeTab === 'executive-briefing' && (
            <>
              <ExecutiveReportView
                promotions={promotions}
                products={products}
                kpis={kpis}
                onExportCsv={handleExportCsv}
                onOpenWeekStudio={handleOpenWeekStudio}
                currentTheme={currentTheme}
                userProfile={user}
                onUnlockExport={handleOpenMicroCheckout}
                onSelectTab={handleTabNavigation}
                onAddSku={triggerOpenAddSku}
                onImportCsv={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
                onLoadExample={handleLoadExamplePortfolio}
                onOpenPricingModal={() => {
                  setPaywallFeatureTriggered('Executive White-Label Export Packages');
                  setIsPricingModalOpen(true);
                }}
              />
              <StepNavigationFooter
                currentTab={activeTab}
                onNavigateTab={handleTabNavigation}
                currentTheme={currentTheme}
                onOpenPricingModal={() => {
                  setPaywallFeatureTriggered('Growth Plan Workflow');
                  setIsPricingModalOpen(true);
                }}
              />
            </>
          )}

          {activeTab === 'billing' && (
            <BillingInvoicesHub
              user={user}
              accounts={accounts}
              deals={deals}
              promotions={promotions}
              currentTheme={currentTheme}
              onUpgradeSuccess={setUser}
              onStartCheckout={(opts) => handleOpenCheckoutPage(opts)}
              onRequireAuth={(isTrialIntent) => {
                setAuthIntendedMessage(isTrialIntent ? 'Start your 14-day free trial or sign in to your account.' : 'Sign in to access billing and invoices.');
                setIsAuthModalOpen(true);
              }}
              showToast={showToast}
            />
          )}

          {activeTab === 'activity-log' && (
            <ActivityLogView
              logs={activityLogs}
              onClearLogs={() => {
                setActivityLogs([]);
                logActivity('System', 'Cleared History', 'User cleared all activity logs.');
                showToast('Activity log cleared', 'info');
              }}
              currentTheme={currentTheme}
            />
          )}
          </ErrorBoundary>
          </main>
        </div>
      )}

      {/* Global Responsive Website Footer */}
      <Footer
        currentTheme={currentTheme}
        onNavigateTab={handleTabNavigation}
        onOpenPricingModal={() => {
          setPaywallFeatureTriggered('Growth Plan Features');
          setIsPricingModalOpen(true);
        }}
        onOpenUploadModal={() => handlePaidFeatureAction(() => setIsUploadModalOpen(true), 'Custom CSV SKU Range Import')}
        onOpenAboutModal={() => setIsAboutModalOpen(true)}
        onOpenThemeModal={() => setIsThemeModalOpen(true)}
        onOpenAuthModal={() => {
          setAuthIntendedMessage(undefined);
          setIsAuthModalOpen(true);
        }}
        onOpenAiOptimizer={handleOpenAiStrategist}
      />

      {/* SKU Range Upload & Portfolio Analysis Modal */}
      <SkuRangeUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onImportAndGeneratePlan={handleImportAndGeneratePlan}
        onImportOnly={handleImportOnly}
        onOpenImportTutorial={() => {
          setIsUploadModalOpen(false);
          setIsImportTutorialOpen(true);
        }}
        currentTheme={currentTheme}
      />

      {/* AI Strategist Optimizer Modal */}
      <AIStrategistModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        products={products}
        currentPromotions={promotions}
        onApplyGeneratedPlan={handleApplyAiStrategy}
      />

      {/* Theme & Color Schemes Explorer Modal */}
      <ThemeSelectorModal
        isOpen={isThemeModalOpen}
        onClose={() => setIsThemeModalOpen(false)}
        currentTheme={currentTheme}
        onSelectTheme={handleSelectTheme}
      />

      {/* User Sign Up / Login Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => {
          setIsAuthModalOpen(false);
          setAuthIntendedMessage(undefined);
          setPendingTabAfterAuth(null);
        }}
        onSuccess={async (profile) => {
          const guestSynced = await applyPendingGuestCheckoutToUser(profile.uid);
          const hasSyncedGuest = Boolean(guestSynced && Object.keys(guestSynced).length > 0);
          const mergedProfile = hasSyncedGuest && guestSynced ? { ...profile, ...guestSynced } : profile;
          setUser(mergedProfile);
          showToast(
            hasSyncedGuest
              ? `Welcome ${profile.displayName}! Your guest checkout entitlements have been synced.`
              : `Welcome ${profile.displayName}! Signed in successfully.`,
            'success'
          );
          if (pendingTabAfterAuth && pendingTabAfterAuth !== 'overview') {
            setActiveTab(pendingTabAfterAuth);
            setPendingTabAfterAuth(null);
          } else {
            setPendingTabAfterAuth(null);
            setActiveTab('dashboard');
          }
        }}
        currentTheme={currentTheme}
        intendedActionMessage={authIntendedMessage}
      />

      {/* Subscription Paywall & One-Off Services Modal */}
      <PricingPaywallModal
        isOpen={isPricingModalOpen}
        onClose={() => setIsPricingModalOpen(false)}
        user={user}
        onUpgradeSuccess={(updatedProfile) => {
          setUser(updatedProfile);
          showToast(`Account updated to ${updatedProfile.subscriptionTier === 'starter_plan' ? 'Starter Plan' : updatedProfile.subscriptionTier === 'pro_planner' ? 'Growth Plan' : 'Enterprise Tier'}!`, 'success');
        }}
        onOpenEnterpriseQuote={() => {
          setIsPricingModalOpen(false);
          setIsEnterpriseQuoteOpen(true);
        }}
        onStartCheckout={(opts) => {
          setIsPricingModalOpen(false);
          handleOpenCheckoutPage(opts);
        }}
        onRequireAuth={() => {
          setAuthIntendedMessage('Create an account to complete your subscription upgrade or strategy service booking.');
          setIsAuthModalOpen(true);
        }}
        currentTheme={currentTheme}
        featureTriggered={paywallFeatureTriggered}
      />

      {/* Enterprise Custom Quote Modal */}
      <EnterpriseQuoteModal
        isOpen={isEnterpriseQuoteOpen}
        onClose={() => setIsEnterpriseQuoteOpen(false)}
        currentTheme={currentTheme}
        defaultEmail={user?.email || ''}
        defaultCompany={user?.companyName || ''}
        onSubmitQuote={(payload) => {
          logActivity('CRM', 'Requested Enterprise Quote', `Enterprise Custom Quote requested for ${payload.companyName} (${payload.brandCount}, ${payload.estimatedSkus}).`);
          showToast(`Enterprise Custom Quote request logged for ${payload.companyName}. We'll reach out within 1 business day.`, 'success');
        }}
      />

      {/* Retail Trading Terms & Scan Rebates Builder Modal */}
      <TradingTermsModal
        isOpen={isTradingTermsModalOpen}
        onClose={() => {
          setIsTradingTermsModalOpen(false);
          setActiveTradingTermsEditing(null);
          setPreselectedAccountForTerms(undefined);
        }}
        terms={activeTradingTermsEditing}
        existingTerms={activeTradingTermsEditing}
        onSaveTerms={handleSaveTradingTerms}
        onSaveTradingTerms={handleSaveTradingTerms}
        products={products}
        accounts={accounts}
        preselectedAccount={preselectedAccountForTerms}
        currentTheme={currentTheme}
        showToast={showToast}
      />

      {/* About Company & Mission Showcase Modal */}
      <AboutCompanyModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
        currentTheme={currentTheme}
        userProfile={user}
        onOpenFreeTrial={() => {
          setIsAboutModalOpen(false);
          setIsPricingModalOpen(true);
        }}
      />

      {/* Import Tutorial Modal */}
      <ImportTutorialModal
        isOpen={isImportTutorialOpen}
        onClose={() => setIsImportTutorialOpen(false)}
        onOpenUploadModal={() => {
          setIsImportTutorialOpen(false);
          setIsUploadModalOpen(true);
        }}
        currentTheme={currentTheme}
      />

      {/* Persistent Left & Right Floating Step Navigation Paddles (Workspace step views only) */}
      {activeTab !== 'overview' && (
        <FloatingStepNavPaddles
          currentTab={activeTab}
          onSelectTab={handleTabNavigation}
          currentTheme={currentTheme}
        />
      )}

      {/* SKU & Inventory Stock Manager Modal */}
      <SkuInventoryManagerModal
        isOpen={isInventoryManagerOpen}
        onClose={() => setIsInventoryManagerOpen(false)}
        products={products}
        promotions={promotions}
        onUpdateProducts={handleUpdateProductsInventory}
        onOpenAddSku={() => {
          setIsInventoryManagerOpen(false);
          triggerOpenAddSku();
        }}
        onOpenEditRange={() => {
          setIsInventoryManagerOpen(false);
          setIsEditRangeOpen(true);
        }}
        currentTheme={currentTheme}
      />

      {/* Product Range Specs & Pricing Editor Modal */}
      <ProductRangeEditorModal
        isOpen={isEditRangeOpen}
        onClose={() => setIsEditRangeOpen(false)}
        products={products}
        onSaveProducts={handleSaveRangeProducts}
        onOpenInventoryManager={() => {
          setIsEditRangeOpen(false);
          setIsInventoryManagerOpen(true);
        }}
        currentTheme={currentTheme}
      />

      {/* Single Mobile Workspace Navigation Bar */}
      {activeTab !== 'overview' && (
        <nav
          aria-label="Workspace Mobile Navigation"
          className={`no-print fixed bottom-0 inset-x-0 z-40 md:hidden border-t h-16 px-1.5 grid grid-cols-5 items-center backdrop-blur-md ${
            isLight
              ? 'bg-white/95 border-slate-200 text-slate-600'
              : 'bg-[#0b0f19]/95 border-slate-800 text-slate-400'
          }`}
        >
          {[
            { label: 'Dashboard', tab: 'dashboard' as AppTab, icon: MenuIcon },
            { label: 'Promos', tab: 'promotion-builder' as AppTab, icon: SlidersHorizontal },
            { label: 'Calendar', tab: 'calendar' as AppTab, icon: CalendarIcon },
            { label: 'Products', tab: 'catalog' as AppTab, icon: Folder },
            { label: 'Scan & Order', tab: 'scan-order' as AppTab, icon: ScanBarcode },
          ].map((item) => {
            const Icon = item.icon;
            const isDashboardChild = ['dashboard', 'directory', 'commercial-insights'].includes(activeTab);
            const isActive =
              item.tab === 'dashboard'
                ? isDashboardChild
                : item.tab === 'calendar'
                ? activeTab === 'calendar' || activeTab === 'week-studio'
                : activeTab === item.tab;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => handleTabNavigation(item.tab)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? isLight
                      ? 'text-indigo-600 font-bold'
                      : 'text-indigo-400 font-bold'
                    : isLight
                    ? 'text-slate-500 hover:text-slate-900'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[11px] leading-tight">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
        </>
      )}
      </React.Suspense>
    </div>
  );
}
