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
import { generateDefault52WeekPlan, calculateStrategyKPIs, auditClashes, autoReslotAndFixClashes } from './utils/promoPlannerEngine';
import { exportPromotionsToCsv, sanitizeProducts } from './utils/csvHelpers';
import { buildSkuPromoDemandMap, computeSkuInventoryForecast } from './utils/inventoryForecast';
import { getIllustrativeSampleForLimit } from './data/exampleProducts';
import { canClaimFreeTrial } from './utils/entitlements';
import {
  DEFAULT_CUSTOM_RULES,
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
  mergeCatalogCollections,
  purgeWorkspaceLocalStorage,
  getStoredWorkspaceUid,
  setStoredWorkspaceUid,
} from './utils/guestMigration';
import {
  handlePayPalReturn,
  fetchEntitlements,
  clearGuestSession,
  isGuestUser,
  startFreeTrial,
} from './lib/billing';
import {
  buildOverLimitHeadline,
  getMaxProductsForUser,
  getRecommendedPlanForCount,
  PENDING_IMPORT_STORAGE_KEY_PREFIX,
  type PendingImportMode,
  type PendingProductImportInfo,
} from './shared/planLimits';
import {
  initAnalytics,
  setUserAnalyticsContext,
  trackModuleAccess,
  trackPageViewPath,
  trackPurchaseSuccess,
  trackTrialStarted,
  trackCheckoutAbandoned,
} from './utils/analytics';
import {
  buildCanonicalPath,
  parseCheckoutParamsFromSearch,
  resolveRouteFromLocation,
} from './shared/seoRoutes';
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
import { checkCurrentUserContactAdminStatus } from './lib/contactService';
import {
  Folder,
  Calendar as CalendarIcon,
  SlidersHorizontal,
  ScanBarcode,
  Menu as MenuIcon,
  Lock,
  LogIn,
  ArrowLeft,
} from 'lucide-react';

// Components
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { LandingPageView } from './components/LandingPageView';
import { WhoItsForPageView } from './components/WhoItsForPageView';
import { AboutPageView } from './components/AboutPageView';
import { SitemapPageView } from './components/SitemapPageView';
import { LegalPageView } from './components/LegalPageView';
import type { AudienceId } from './components/PublicContentData';
import { WeekDetailDrawer } from './components/WeekDetailDrawer';
import { AIStrategistModal } from './components/AIStrategistModal';
import { ThemeSelectorModal } from './components/ThemeSelectorModal';
import { SkuRangeUploadModal } from './components/SkuRangeUploadModal';
import { AuthModal } from './components/AuthModal';
import { PricingPaywallModal } from './components/PricingPaywallModal';
import { AboutCompanyModal } from './components/AboutCompanyModal';
import { ResourcesHubView } from './components/ResourcesHubView';
import { TradingTermsModal } from './components/TradingTermsModal';
import { OnboardingProductPrompt } from './components/OnboardingProductPrompt';
import { StepNavigationFooter } from './components/StepNavigationFooter';
import { ImportTutorialModal } from './components/ImportTutorialModal';
import { SkuInventoryManagerModal } from './components/SkuInventoryManagerModal';
import { ProductRangeEditorModal } from './components/ProductRangeEditorModal';
import { FloatingStepNavPaddles } from './components/FloatingStepNavPaddles';
import { EnterpriseQuoteModal } from './components/EnterpriseQuoteModal';
import { EnterpriseSidebar } from './components/EnterpriseSidebar';
import { SEOHead } from './components/SEOHead';

function isStaleChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /dynamically imported module|Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError/i.test(msg);
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(() =>
    factory().catch(async (err) => {
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        return await factory();
      } catch (retryErr) {
        if (typeof window !== 'undefined' && isStaleChunkError(retryErr)) {
          const reloadKey = 'rangecraft_chunk_reload_at';
          try {
            const lastReload = Number(window.sessionStorage.getItem(reloadKey) || '0');
            if (!Number.isFinite(lastReload) || Date.now() - lastReload > 15_000) {
              window.sessionStorage.setItem(reloadKey, String(Date.now()));
              window.location.reload();
              return new Promise<{ default: T }>(() => {});
            }
          } catch {
            // Fall through to ErrorBoundary if sessionStorage is unavailable
          }
        }
        throw retryErr || err;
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
const ContactPageView = lazyWithRetry(() => import('./components/ContactPageView').then(m => ({ default: m.ContactPageView })));
const AdminMessagesInboxView = lazyWithRetry(() => import('./components/AdminMessagesInboxView').then(m => ({ default: m.AdminMessagesInboxView })));
const AdminVisibilityConsoleView = lazyWithRetry(() => import('./components/AdminVisibilityConsoleView').then(m => ({ default: m.AdminVisibilityConsoleView })));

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
  const [paywallRecommendedTier, setPaywallRecommendedTier] = useState<SubscriptionTier | undefined>(undefined);
  const [paywallPendingImportCount, setPaywallPendingImportCount] = useState<number | undefined>(undefined);
  const [pendingImportInfo, setPendingImportInfo] = useState<PendingProductImportInfo | null>(null);
  const pendingImportProductsRef = React.useRef<Product[] | null>(null);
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

  const initialRouteMatch = useMemo(() => {
    if (typeof window === 'undefined') {
      return resolveRouteFromLocation({ pathname: '/' });
    }
    return resolveRouteFromLocation({
      pathname: window.location.pathname,
      hash: window.location.hash,
      search: window.location.search,
    });
  }, []);

  const isPopStateNavigationRef = React.useRef(false);
  const isInitialRouteSyncRef = React.useRef(true);
  const lastTrackedRouteRef = React.useRef<string>('');

  // Full-Page Friendly Checkout State (also hydrates directly from /checkout?... URL)
  const [checkoutContext, setCheckoutContext] = useState<CheckoutContext>(() => {
    if (initialRouteMatch.key === 'checkout' && typeof window !== 'undefined') {
      const parsed = parseCheckoutParamsFromSearch(window.location.search);
      return {
        isOpen: true,
        exportId: parsed.exportId,
        itemName: parsed.itemName,
        priceAud: parsed.priceAud,
        planType: parsed.planType,
        billingCycle: parsed.billingCycle,
        excludesGst: false,
        returnTab: 'overview',
      };
    }
    return {
      isOpen: false,
      exportId: '',
      itemName: '',
      priceAud: 19,
      planType: 'single_export',
      billingCycle: 'monthly',
      excludesGst: false,
      returnTab: 'overview',
    };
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

  // 2. Core Operational State & Multi-Catalogue Ranges (starts completely blank until signed in)
  const [catalogs, setCatalogs] = useState<SkuCatalog[]>([]);
  const [activeCatalogId, setActiveCatalogId] = useState<string>('');
  const [products, setProducts] = useState<Product[]>([]);
  const [customRules, setCustomRules] = useState<CustomRulesSettings>(() => ({ ...DEFAULT_CUSTOM_RULES }));
  const [promotions, setPromotions] = useState<WeekPromotion[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (initialRouteMatch.key === 'checkout') {
      return 'overview';
    }
    return initialRouteMatch.key;
  });

  const [selectedWeekNum, setSelectedWeekNum] = useState<number>(() => {
    return initialRouteMatch.weekNumber || 4;
  });
  const pendingSectionScrollRef = React.useRef<string | null>(null);

  // Sync live AI credit balance whenever any AI endpoint returns creditStatus
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleCreditStatus = (event: Event) => {
      const detail = (event as CustomEvent<{
        remaining?: number;
        topUpRemaining?: number;
        totalRemaining?: number | null;
        unlimited?: boolean;
      }>).detail;
      if (
        !detail ||
        detail.unlimited ||
        detail.totalRemaining === null ||
        typeof detail.remaining !== 'number' ||
        typeof detail.topUpRemaining !== 'number'
      ) {
        return;
      }
      setUser(prev =>
        prev
          ? {
              ...prev,
              aiGenerationsRemaining: detail.remaining!,
              aiTopUpCredits: detail.topUpRemaining!,
            }
          : prev
      );
    };
    window.addEventListener('rangecraft:credit-status', handleCreditStatus);
    return () => window.removeEventListener('rangecraft:credit-status', handleCreditStatus);
  }, []);

  // Sync activeTab, selectedWeekNum & checkoutContext to clean URL path and track page views
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const buildCheckoutSearch = (): string => {
      if (!checkoutContext.isOpen) return '';
      if (checkoutContext.planType === 'starter_subscription') return '?plan=starter_plan';
      if (checkoutContext.planType === 'pro_subscription') return '?plan=pro_planner';
      if (checkoutContext.planType === 'enterprise_subscription') return '?plan=enterprise_tier';
      if (checkoutContext.planType === 'one_off_service' && checkoutContext.exportId) {
        return `?service=${encodeURIComponent(checkoutContext.exportId)}`;
      }
      if (checkoutContext.planType === 'ai_topup') {
        return `?type=ai_topup&exportId=${encodeURIComponent(checkoutContext.exportId || 'ai_topup_50')}`;
      }
      if (checkoutContext.exportId) {
        return `?type=single_export&exportId=${encodeURIComponent(checkoutContext.exportId)}`;
      }
      return '';
    };

    const targetPath = checkoutContext.isOpen
      ? '/checkout'
      : buildCanonicalPath(activeTab, selectedWeekNum);

    // Preserve PayPal redirect query tokens if present on load
    const currentParams = new URLSearchParams(window.location.search);
    const hasPaypalReturn =
      currentParams.has('subscription_id') ||
      currentParams.has('token') ||
      currentParams.has('ba_token') ||
      currentParams.has('paypal_return') ||
      currentParams.has('paypal_cancel');
    const targetSearch = hasPaypalReturn
      ? window.location.search
      : checkoutContext.isOpen
      ? buildCheckoutSearch()
      : '';

    const rawHash = window.location.hash || '';
    const isSectionHash = rawHash.startsWith('#') && !rawHash.startsWith('#/');
    const pendingHash = pendingSectionScrollRef.current ? `#${pendingSectionScrollRef.current}` : '';
    const shouldKeepExistingHash =
      !checkoutContext.isOpen &&
      isSectionHash &&
      (isInitialRouteSyncRef.current || isPopStateNavigationRef.current || window.location.pathname === targetPath);
    const targetHash = !checkoutContext.isOpen
      ? pendingHash || (shouldKeepExistingHash ? rawHash : '')
      : '';

    const targetUrl = `${targetPath}${targetSearch}${targetHash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    if (currentUrl !== targetUrl) {
      if (isInitialRouteSyncRef.current || isPopStateNavigationRef.current) {
        window.history.replaceState(null, '', targetUrl);
      } else {
        window.history.pushState(null, '', targetUrl);
      }
    }
    isInitialRouteSyncRef.current = false;
    isPopStateNavigationRef.current = false;

    const trackedKey = `${targetPath}${targetSearch}`;
    if (lastTrackedRouteRef.current !== trackedKey) {
      lastTrackedRouteRef.current = trackedKey;
      const routeTitle = checkoutContext.isOpen
        ? `${checkoutContext.itemName} | Checkout | RangeCraft AU`
        : document.title || `RangeCraft AU — ${activeTab}`;
      trackPageViewPath(targetPath, routeTitle, user?.subscriptionTier || 'guest');
      trackModuleAccess(checkoutContext.isOpen ? 'checkout' : activeTab, user?.subscriptionTier || 'guest');
    }
  }, [
    activeTab,
    selectedWeekNum,
    checkoutContext.isOpen,
    checkoutContext.planType,
    checkoutContext.exportId,
    checkoutContext.itemName,
    user?.subscriptionTier,
  ]);

  useEffect(() => {
    if (user && !isGuestUser(user)) {
      setUserAnalyticsContext(user.uid, user.subscriptionTier, user.companyName);
    } else {
      setUserAnalyticsContext('', 'guest', '');
    }
  }, [user]);

  // Listen to popstate & legacy hashchange for browser Back/Forward and updated-slug auto-redirects
  useEffect(() => {
    const syncFromBrowserLocation = () => {
      isPopStateNavigationRef.current = true;
      const match = resolveRouteFromLocation({
        pathname: window.location.pathname,
        hash: window.location.hash,
        search: window.location.search,
      });

      if (match.key === 'checkout') {
        const parsed = parseCheckoutParamsFromSearch(window.location.search);
        setCheckoutContext({
          isOpen: true,
          exportId: parsed.exportId,
          itemName: parsed.itemName,
          priceAud: parsed.priceAud,
          planType: parsed.planType,
          billingCycle: parsed.billingCycle,
          excludesGst: false,
          returnTab: user && !isGuestUser(user) ? 'dashboard' : 'overview',
        });
        return;
      }

      setCheckoutContext((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      const resolvedTab: AppTab =
        match.key === 'overview' && user && !isGuestUser(user) ? 'dashboard' : match.key;
      setActiveTab(resolvedTab);
      if (match.weekNumber) {
        setSelectedWeekNum(match.weekNumber);
      }
    };

    window.addEventListener('popstate', syncFromBrowserLocation);
    window.addEventListener('hashchange', syncFromBrowserLocation);
    return () => {
      window.removeEventListener('popstate', syncFromBrowserLocation);
      window.removeEventListener('hashchange', syncFromBrowserLocation);
    };
  }, [user]);
  
  // CRM & Trading Terms State (starts completely blank until signed in)
  const [accounts, setAccounts] = useState<CrmAccount[]>([]);
  const [deals, setDeals] = useState<CrmDeal[]>([]);
  const [activities, setActivities] = useState<CrmActivity[]>([]);
  const [tradingTerms, setTradingTerms] = useState<TradingTerms[]>([]);
  const [businessPersona, setBusinessPersona] = useState<BusinessPersona>('brand_sales_rep');

  // Wholesale Carton Orders State (starts completely blank until signed in)
  const [wholesaleOrders, setWholesaleOrders] = useState<WholesaleOrder[]>([]);

  const isAuthenticated = Boolean(authReady && user && !isGuestUser(user) && auth.currentUser && auth.currentUser.uid === user.uid);
  const isPublicMarketingPage =
    activeTab === 'overview' ||
    activeTab === 'who-its-for' ||
    activeTab === 'about' ||
    activeTab === 'sitemap' ||
    activeTab === 'contact' ||
    activeTab === 'terms' ||
    activeTab === 'privacy' ||
    activeTab === 'copyright';

  const [contactAdminStatus, setContactAdminStatus] = useState<{
    isAdmin: boolean;
    isPrimaryAdmin: boolean;
    ready: boolean;
  }>({ isAdmin: false, isPrimaryAdmin: false, ready: false });

  useEffect(() => {
    let cancelled = false;
    if (!authReady) {
      return;
    }
    if (!isAuthenticated || !user) {
      setContactAdminStatus({ isAdmin: false, isPrimaryAdmin: false, ready: true });
      return;
    }
    setContactAdminStatus((prev) => ({ ...prev, ready: false }));
    checkCurrentUserContactAdminStatus()
      .then((res) => {
        if (!cancelled) {
          setContactAdminStatus({
            isAdmin: res.isAdmin,
            isPrimaryAdmin: res.isPrimaryAdmin,
            ready: true,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setContactAdminStatus({ isAdmin: false, isPrimaryAdmin: false, ready: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, isAuthenticated, user?.uid, user?.email]);

  // Smoothly scroll to pending section or URL hash on public pages
  useEffect(() => {
    if (typeof window === 'undefined' || checkoutContext.isOpen || !isPublicMarketingPage) return;
    const rawHash = window.location.hash || '';
    const hashId = rawHash.startsWith('#') && !rawHash.startsWith('#/') ? rawHash.slice(1) : '';
    const targetId = pendingSectionScrollRef.current || hashId;
    pendingSectionScrollRef.current = null;

    if (targetId) {
      const frame = window.requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return () => window.cancelAnimationFrame(frame);
    }

    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab, checkoutContext.isOpen, isPublicMarketingPage]);
  const sessionVersionRef = React.useRef<number>(0);
  const hydratedUidRef = React.useRef<string | null>(null);
  const lastSyncedUidRef = React.useRef<string | null>(null);
  const pendingTrialRef = React.useRef<boolean>(false);
  const paypalReturnHandled = React.useRef(false);

  const resetAllWorkspaceState = (options?: { closeCheckout?: boolean }) => {
    setCatalogs([]);
    setActiveCatalogId('');
    setProducts([]);
    setPromotions([]);
    setCustomRules({ ...DEFAULT_CUSTOM_RULES });
    setAccounts([]);
    setDeals([]);
    setActivities([]);
    setTradingTerms([]);
    setBusinessPersona('brand_sales_rep');
    setWholesaleOrders([]);
    setActivityLogs([]);
    setPreloadedPromoConfig(null);
    setPendingTabAfterAuth(null);
    setPendingTrialAfterAuth(false);
    setAuthIntendedMessage(undefined);
    setOpenAddSkuRequest(0);
    setPaywallFeatureTriggered('Premium Feature');
    setIsSaving(false);
    setLastSyncedTime(null);
    setIsPricingModalOpen(false);
    setIsUploadModalOpen(false);
    setIsImportTutorialOpen(false);
    setIsAiModalOpen(false);
    setIsInventoryManagerOpen(false);
    setIsEditRangeOpen(false);
    setIsTradingTermsModalOpen(false);
    setActiveTradingTermsEditing(null);
    setPreselectedAccountForTerms(undefined);
    setIsEnterpriseQuoteOpen(false);
    if (options?.closeCheckout) {
      setCheckoutContext((prev) => ({
        ...prev,
        isOpen: false,
        exportId: '',
        itemName: '',
        returnTab: 'overview',
      }));
    }
  };

  // Ensure absolute blank workspace and zero retained data when signed out or guest
  useEffect(() => {
    if (!isAuthenticated) {
      hydratedUidRef.current = null;
      resetAllWorkspaceState();
      purgeWorkspaceLocalStorage();
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !user || hydratedUidRef.current !== user.uid) return;
    setStoredWorkspaceUid(user.uid);
    try {
      localStorage.setItem('rangecraft_wholesale_orders', JSON.stringify(wholesaleOrders));
    } catch (e) {}
  }, [wholesaleOrders, isAuthenticated, user?.uid]);

  useEffect(() => {
    if (!isAuthenticated || !user || hydratedUidRef.current !== user.uid) return;
    setStoredWorkspaceUid(user.uid);
    saveJsonArrayToStorage(CRM_ACCOUNTS_STORAGE_KEY, accounts);
    saveJsonArrayToStorage(CRM_DEALS_STORAGE_KEY, deals);
    saveJsonArrayToStorage(CRM_ACTIVITIES_STORAGE_KEY, activities);
    saveJsonArrayToStorage(TRADING_TERMS_STORAGE_KEY, tradingTerms);
  }, [accounts, deals, activities, tradingTerms, isAuthenticated, user?.uid]);
  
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

  const upsertActiveCatalogProducts = (sanitized: Product[]) => {
    const now = new Date().toISOString();
    setCatalogs(prev => {
      if (prev.length === 0 || !activeCatalogId || !prev.some(c => c.id === activeCatalogId)) {
        const createdId = `cat-${Date.now()}`;
        const created: SkuCatalog = {
          id: createdId,
          name: 'My Product Range',
          description: '',
          retailerBanner: '',
          categoryFocus: sanitized[0]?.category || '',
          isDefault: true,
          createdAt: now,
          updatedAt: now,
          products: sanitized,
        };
        setActiveCatalogId(createdId);
        return [created];
      }
      return prev.map(c => (c.id === activeCatalogId ? { ...c, products: sanitized, updatedAt: now } : c));
    });
  };

  // Save updated product range from ProductRangeEditorModal (recalculates 52-week plan on pricing/spec changes)
  const handleSaveRangeProducts = (updatedProducts: Product[]) => {
    const sanitized = sanitizeProducts(updatedProducts);
    setProducts(sanitized);
    upsertActiveCatalogProducts(sanitized);

    if (sanitized.length === 0) {
      setPromotions([]);
    } else {
      const updatedPlan = generateDefault52WeekPlan(sanitized);
      const audited = auditClashes(updatedPlan, sanitized, customRules);
      setPromotions(audited);
    }

    logActivity('Catalog', 'Updated Range Specifications', `Saved changes to ${sanitized.length} products across active range.`);
    showToast(
      sanitized.length > 0
        ? `Saved specifications for ${sanitized.length} SKUs and recalculated 52-week plan!`
        : 'Cleared all SKU specifications.',
      'success'
    );
  };

  // Save inventory-only updates across products without overwriting custom 52-week promotions
  const handleUpdateProductsInventory = (updatedProducts: Product[]) => {
    const sanitized = sanitizeProducts(updatedProducts);
    setProducts(sanitized);
    upsertActiveCatalogProducts(sanitized);
    setPromotions(prev => (sanitized.length === 0 ? [] : auditClashes(prev, sanitized, customRules)));
    logActivity('Catalog', 'Updated SKU Inventory', `Updated inventory levels across ${sanitized.length} SKUs.`);
    showToast(`Saved SKU inventory levels for ${sanitized.length} SKUs.`, 'success');
  };

  // Save single inline product edit (e.g. inventory stock edit/clear) without resetting 52-week promotions
  const handleUpdateSingleProduct = (updatedProduct: Product) => {
    const nextRaw = products.map(p => (p.sku === updatedProduct.sku ? updatedProduct : p));
    const sanitized = sanitizeProducts(nextRaw);
    setProducts(sanitized);
    upsertActiveCatalogProducts(sanitized);
    setPromotions(prev => (sanitized.length === 0 ? [] : auditClashes(prev, sanitized, customRules)));
    logActivity('Catalog', 'Updated SKU', `Updated ${updatedProduct.sku} (${updatedProduct.name}).`);
  };

  const handleUpdateCustomRules = (nextRules: CustomRulesSettings) => {
    const updated: CustomRulesSettings = { ...nextRules, updatedAt: new Date().toISOString() };
    setCustomRules(updated);
    if (isAuthenticated) {
      saveCustomRules(updated);
    }
    setPromotions(prev => (products.length === 0 ? [] : auditClashes(prev, products, updated)));
    logActivity(
      'Compliance',
      'Updated Custom Scheduling Rules',
      `Set minimum hiatus to ${updated.minHiatusWeeks}w and margin floor to ${updated.minMarginFloorPercent}%.`
    );
    showToast('Custom scheduling rules saved and calendar re-audited.', 'success');
  };

  // Activity Log State (starts completely blank until signed in)
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);

  useEffect(() => {
    if (!isAuthenticated || !user || hydratedUidRef.current !== user.uid) return;
    setStoredWorkspaceUid(user.uid);
    saveJsonArrayToStorage(ACTIVITY_LOGS_STORAGE_KEY, activityLogs);
  }, [activityLogs, isAuthenticated, user?.uid]);

  const logActivity = (category: ActivityLogEntry['category'], action: string, description: string) => {
    if (!isAuthenticated || !user) return;
    const entry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: new Date().toISOString(),
      category,
      action,
      description,
      userEmail: user.email || 'Account User'
    };
    setActivityLogs(prev => [entry, ...prev].slice(0, 250));
  };

  useEffect(() => {
    pendingTrialRef.current = pendingTrialAfterAuth;
  }, [pendingTrialAfterAuth]);

  const loadSignedInAccountWorkspace = async (profile: UserProfile, sessionVersion: number): Promise<UserProfile> => {
    const uid = profile.uid;
    if (!uid || uid === 'guest-local') return profile;
    if (sessionVersionRef.current !== sessionVersion || auth.currentUser?.uid !== uid) {
      return profile;
    }

    hydratedUidRef.current = null;
    const storedUid = getStoredWorkspaceUid();
    const canReadLocalCache = storedUid === uid;

    if (!canReadLocalCache) {
      purgeWorkspaceLocalStorage();
    }

    const rules = canReadLocalCache ? loadCustomRules() : { ...DEFAULT_CUSTOM_RULES };
    setCustomRules(rules);
    setAccounts(canReadLocalCache ? loadCrmAccountsLocal() : []);
    setDeals(canReadLocalCache ? loadCrmDealsLocal() : []);
    setActivities(canReadLocalCache ? loadCrmActivitiesLocal() : []);
    setTradingTerms(canReadLocalCache ? loadTradingTermsLocal() : []);
    setActivityLogs(canReadLocalCache ? loadActivityLogsLocal() : []);
    if (canReadLocalCache) {
      try {
        const savedOrders = localStorage.getItem('rangecraft_wholesale_orders');
        if (savedOrders) {
          const parsedOrders = JSON.parse(savedOrders);
          if (Array.isArray(parsedOrders)) setWholesaleOrders(parsedOrders);
        } else {
          setWholesaleOrders([]);
        }
      } catch {
        setWholesaleOrders([]);
      }
    } else {
      setWholesaleOrders([]);
    }

    let localCatalogsSnapshot: SkuCatalog[] = [];
    if (canReadLocalCache) {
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
        // ignore
      }
    }

    const savedLocalPlan = canReadLocalCache ? loadSavedPromoPlan() : null;
    const localPlanSnapshot = savedLocalPlan && savedLocalPlan.length > 0 ? savedLocalPlan : [];
    let savedActiveId = '';
    if (canReadLocalCache) {
      try {
        savedActiveId = localStorage.getItem('rangecraft_active_catalog_id') || '';
      } catch {
        // ignore
      }
    }

    const cloudCatalogs = await loadUserCatalogsFromCloud(uid);
    if (sessionVersionRef.current !== sessionVersion || auth.currentUser?.uid !== uid) {
      return profile;
    }

    const mergedCatalogs = mergeCatalogCollections(localCatalogsSnapshot, cloudCatalogs);
    const sanitizedMergedCatalogs = mergedCatalogs
      .map((c) => ({
        ...c,
        products: sanitizeProducts(c.products || []),
      }))
      .filter((c) => !(c.id === 'cat-default-range' && c.products.length === 0));

    let nextActiveProducts: Product[] = [];
    if (sanitizedMergedCatalogs.length > 0) {
      setCatalogs(sanitizedMergedCatalogs);
      const nextActiveCat =
        sanitizedMergedCatalogs.find((c) => c.id === savedActiveId) || sanitizedMergedCatalogs[0];
      if (nextActiveCat) {
        setActiveCatalogId(nextActiveCat.id);
        setProducts(nextActiveCat.products);
        nextActiveProducts = nextActiveCat.products;
      }
    } else {
      setCatalogs([]);
      setActiveCatalogId('');
      setProducts([]);
    }

    const cloudPlan = await loadUserPlanFromCloud(uid);
    if (sessionVersionRef.current !== sessionVersion || auth.currentUser?.uid !== uid) {
      return profile;
    }

    if (nextActiveProducts.length === 0) {
      setPromotions([]);
    } else if (cloudPlan && cloudPlan.length > 0) {
      const auditedCloudPlan = auditClashes(cloudPlan, nextActiveProducts, rules);
      setPromotions(auditedCloudPlan);
      setStoredWorkspaceUid(uid);
      savePromoPlanLocal(auditedCloudPlan);
    } else if (localPlanSnapshot.length > 0) {
      const auditedLocalPlan = auditClashes(localPlanSnapshot, nextActiveProducts, rules);
      setPromotions(auditedLocalPlan);
      await saveUserPlanToCloud(uid, auditedLocalPlan);
      if (sessionVersionRef.current !== sessionVersion || auth.currentUser?.uid !== uid) {
        return profile;
      }
    } else {
      setPromotions([]);
    }

    let finalProfile = profile;
    if (pendingTrialRef.current && canClaimFreeTrial(profile)) {
      pendingTrialRef.current = false;
      setPendingTrialAfterAuth(false);
      try {
        const trialFields = await startFreeTrial();
        if (sessionVersionRef.current !== sessionVersion || auth.currentUser?.uid !== uid) {
          return profile;
        }
        finalProfile = { ...profile, ...trialFields };
        setUser(finalProfile);
        showToast('Your 14-day Growth free trial is active!', 'success');
      } catch (trialErr: any) {
        if (trialErr?.message) {
          showToast(trialErr.message, 'info');
        }
      }
    }

    if (sessionVersionRef.current === sessionVersion && auth.currentUser?.uid === uid) {
      setStoredWorkspaceUid(uid);
      hydratedUidRef.current = uid;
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
            const version = ++sessionVersionRef.current;
            try {
              const profile = await syncUserProfile(firebaseUser);
              if (!active || sessionVersionRef.current !== version || auth.currentUser?.uid !== firebaseUser.uid) {
                return;
              }
              setUser(profile);
              setActiveTab(prev => (prev === 'overview' ? 'dashboard' : prev));
              if (lastSyncedUidRef.current !== firebaseUser.uid || hydratedUidRef.current !== firebaseUser.uid) {
                lastSyncedUidRef.current = firebaseUser.uid;
                await loadSignedInAccountWorkspace(profile, version);
              }
            } catch (err) {
              console.error('Error syncing user profile on load:', err);
            }
          } else {
            sessionVersionRef.current += 1;
            lastSyncedUidRef.current = null;
            hydratedUidRef.current = null;
            paypalReturnHandled.current = false;
            clearGuestSession();
            purgeWorkspaceLocalStorage();
            resetAllWorkspaceState();
            setUser(null);
          }
          if (active) setAuthReady(true);
        });
      })
      .catch((err) => {
        console.error('Firebase Auth initialization failed:', err);
        sessionVersionRef.current += 1;
        lastSyncedUidRef.current = null;
        hydratedUidRef.current = null;
        purgeWorkspaceLocalStorage();
        resetAllWorkspaceState();
        if (active) setAuthReady(true);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  // Route signed-in accounts out of public marketing landing page
  useEffect(() => {
    if (!authReady) return;
    if (isAuthenticated && activeTab === 'overview') {
      setActiveTab('dashboard');
    }
  }, [authReady, isAuthenticated, activeTab]);

  // 2. Confirm a payment when PayPal sends the buyer back (needs the signed-in user)
  useEffect(() => {
    if (!isAuthenticated || !user || paypalReturnHandled.current) return;
    paypalReturnHandled.current = true;
    handlePayPalReturn().then(async (result) => {
      if (!result) return;
      showToast(result.message, result.kind);
      const fields = await fetchEntitlements();
      setUser(prev => (prev ? { ...prev, ...fields } : prev));
      if (result.kind === 'success') {
        setCheckoutContext(prev => ({ ...prev, isOpen: false }));
        setActiveTab('billing');
      }
    }).catch((err) => console.warn('PayPal return handling failed:', err));
  }, [isAuthenticated, user?.uid]);

  // Save changes to cloud & localStorage only when signed in AND workspace hydration finished for current uid
  useEffect(() => {
    if (!isAuthenticated || !user || hydratedUidRef.current !== user.uid) return;
    setStoredWorkspaceUid(user.uid);
    try {
      localStorage.setItem('rangecraft_user_catalogs', JSON.stringify(catalogs));
      localStorage.setItem('rangecraft_active_catalog_id', activeCatalogId);
    } catch (e) {}

    setIsSaving(true);
    const savingUid = user.uid;
    saveUserCatalogsToCloud(savingUid, catalogs)
      .then(() => {
        if (auth.currentUser?.uid !== savingUid) return;
        setIsSaving(false);
        setLastSyncedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      })
      .catch(() => setIsSaving(false));
  }, [catalogs, activeCatalogId, isAuthenticated, user?.uid]);

  useEffect(() => {
    if (!isAuthenticated || !user || hydratedUidRef.current !== user.uid) return;
    setStoredWorkspaceUid(user.uid);
    savePromoPlanLocal(promotions);

    setIsSaving(true);
    const savingUid = user.uid;
    saveUserPlanToCloud(savingUid, promotions)
      .then(() => {
        if (auth.currentUser?.uid !== savingUid) return;
        setIsSaving(false);
        setLastSyncedTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      })
      .catch(() => setIsSaving(false));
  }, [promotions, isAuthenticated, user?.uid]);
  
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
    if (!isAuthenticated || !user) {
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
    if (!isAuthenticated || !user) {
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

  const clearPendingProductImport = (targetUid?: string) => {
    pendingImportProductsRef.current = null;
    setPendingImportInfo(null);
    if (typeof window !== 'undefined') {
      try {
        if (targetUid) {
          window.sessionStorage.removeItem(`${PENDING_IMPORT_STORAGE_KEY_PREFIX}${targetUid}`);
        } else {
          Object.keys(window.sessionStorage).forEach((k) => {
            if (k.startsWith(PENDING_IMPORT_STORAGE_KEY_PREFIX)) {
              window.sessionStorage.removeItem(k);
            }
          });
        }
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleSignOut = async () => {
    sessionVersionRef.current += 1;
    lastSyncedUidRef.current = null;
    hydratedUidRef.current = null;
    paypalReturnHandled.current = false;
    clearPendingProductImport(user?.uid);
    clearGuestSession();
    purgeWorkspaceLocalStorage();
    resetAllWorkspaceState({ closeCheckout: true });
    setUser(null);
    setActiveTab('overview');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/');
    }
    try {
      await ensureAuthInitialized();
      if (auth.currentUser) {
        await signOut(auth);
      }
      showToast('Signed out. Workspace cache cleared.', 'info');
    } catch (err) {
      console.error('Sign out error:', err);
    } finally {
      clearGuestSession();
      purgeWorkspaceLocalStorage();
    }
  };

  const handleTabNavigation = (tab: AppTab) => {
    if (tab === 'overview') {
      setActiveTab(isAuthenticated ? 'dashboard' : 'overview');
      return;
    }

    setActiveTab(tab);
    logActivity('System', 'Tab Navigation', `Navigated to view: ${tab}`);
  };

  const handleNavigateHomeSection = (sectionId: string) => {
    if (isAuthenticated && sectionId === 'pricing') {
      setPaywallFeatureTriggered('Commercial Plans & Top-Ups');
      setIsPricingModalOpen(true);
      return;
    }
    if (isAuthenticated) {
      setActiveTab('dashboard');
      return;
    }
    if (activeTab === 'overview') {
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `/#${sectionId}`);
      }
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    pendingSectionScrollRef.current = sectionId;
    setActiveTab('overview');
  };

  const handleNavigateWhoItsFor = (audienceId: AudienceId) => {
    pendingSectionScrollRef.current = audienceId;
    setActiveTab('who-its-for');
  };

  const triggerOpenAddSku = () => {
    setActiveTab('catalog');
    setOpenAddSkuRequest(prev => prev + 1);
  };

  // 3. Handlers
  const handleUpdatePromotion = (updatedPromo: WeekPromotion) => {
    const newPromotions = promotions.map(p => 
      p.weekNumber === updatedPromo.weekNumber ? updatedPromo : p
    );
    const audited = auditClashes(newPromotions, products, customRules);
    setPromotions(audited);
    const mechanicDesc = updatedPromo.mechanic?.label || `${updatedPromo.mechanic?.discountValue || 20}% Off`;
    const totalSkus = 1 + (updatedPromo.secondarySkus?.length || 0);
    logActivity('Promotion', 'Updated Week Mechanics', `Updated Week ${updatedPromo.weekNumber} (${updatedPromo.campaignTheme}): ${totalSkus} ${totalSkus === 1 ? 'SKU' : 'SKUs'} (Hero ${updatedPromo.heroSku}), Mechanic: ${mechanicDesc}.`);
    showToast(`Saved Week ${updatedPromo.weekNumber} (${totalSkus} ${totalSkus === 1 ? 'SKU' : 'SKUs'}) & recalculated 52-week plan.`, 'success');
  };

  const handleApplyPromotionsPlan = (nextPromos: WeekPromotion[], message?: string) => {
    if (products.length === 0) {
      setPromotions([]);
      return;
    }
    const audited = auditClashes(nextPromos, products, customRules);
    setPromotions(audited);
    const msg = message || 'Updated 52-week seasonal promotional calendar.';
    logActivity('Promotion', 'Seasonal Engine Update', msg);
    showToast(msg, 'success');
  };

  const handleMovePromotion = (sourceWeekNum: number, targetWeekNum: number) => {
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
    if (sanitized.length === 0) {
      setPromotions([]);
    } else {
      const newPlan = generateDefault52WeekPlan(sanitized);
      setPromotions(auditClashes(newPlan, sanitized, customRules));
    }
    logActivity('Catalog', 'Switched Active Catalog', `Switched active catalog range to "${target.name}" (${sanitized.length} SKUs).`);
    showToast(`Switched active catalogue to "${target.name}".`, 'info');
  };

  const handleCreateCatalog = (newCat: SkuCatalog) => {
    setCatalogs(prev => [...prev, newCat]);
    setActiveCatalogId(newCat.id);
    setProducts(newCat.products);
    if (newCat.products.length > 0) {
      const newPlan = generateDefault52WeekPlan(newCat.products);
      setPromotions(auditClashes(newPlan, newCat.products, customRules));
    } else {
      setPromotions([]);
    }
    logActivity('Catalog', 'Created Catalogue Range', `Created new range catalogue "${newCat.name}" with ${newCat.products.length} SKUs.`);
    showToast(`Created new catalogue "${newCat.name}".`, 'success');
  };

  const handleUpdateCatalog = (updatedCat: SkuCatalog) => {
    setCatalogs(prev => prev.map(c => c.id === updatedCat.id ? updatedCat : c));
    if (updatedCat.id === activeCatalogId) {
      setProducts(updatedCat.products);
      setPromotions(updatedCat.products.length === 0 ? [] : auditClashes(promotions, updatedCat.products, customRules));
    }
    logActivity('Catalog', 'Updated Catalogue', `Updated catalogue "${updatedCat.name}" settings and SKU items.`);
    showToast(`Saved changes to catalogue "${updatedCat.name}".`, 'success');
  };

  const handleDeleteCatalog = (catId: string) => {
    const target = catalogs.find(c => c.id === catId);
    if (!target) return;
    const remaining = catalogs.filter(c => c.id !== catId);
    setCatalogs(remaining);
    if (remaining.length === 0) {
      setActiveCatalogId('');
      setProducts([]);
      setPromotions([]);
    } else if (activeCatalogId === catId) {
      const nextActive = remaining[0];
      setActiveCatalogId(nextActive.id);
      setProducts(nextActive.products);
      if (nextActive.products.length === 0) {
        setPromotions([]);
      } else {
        const newPlan = generateDefault52WeekPlan(nextActive.products);
        setPromotions(auditClashes(newPlan, nextActive.products, customRules));
      }
    }
    logActivity('Catalog', 'Deleted Catalogue', `Deleted catalogue range "${target.name}".`);
    showToast(`Deleted catalogue "${target.name}".`, 'info');
  };

  const handleDeleteProduct = (sku: string) => {
    const nextProducts = products.filter(p => p.sku !== sku);
    setProducts(nextProducts);
    upsertActiveCatalogProducts(nextProducts);
    setPromotions(nextProducts.length === 0 ? [] : auditClashes(promotions, nextProducts, customRules));
    logActivity('Catalog', 'Deleted SKU', `Deleted SKU ${sku} from catalog.`);
    showToast(`Deleted SKU ${sku} from active catalogue.`, 'info');
  };

  const handleDeleteMultipleProducts = (skus: string[]) => {
    if (skus.length === 0) return;
    const nextProducts = products.filter(p => !skus.includes(p.sku));
    setProducts(nextProducts);
    upsertActiveCatalogProducts(nextProducts);
    setPromotions(nextProducts.length === 0 ? [] : auditClashes(promotions, nextProducts, customRules));
    logActivity('Catalog', 'Bulk Deleted SKUs', `Deleted ${skus.length} SKUs (${skus.slice(0, 3).join(', ')}${skus.length > 3 ? '...' : ''}) from catalog.`);
    showToast(`Deleted ${skus.length} SKUs from active catalogue.`, 'info');
  };

  const handleClearAllProducts = () => {
    setProducts([]);
    upsertActiveCatalogProducts([]);
    setPromotions([]);
    logActivity('Catalog', 'Cleared All SKUs', `Cleared all SKUs from active catalogue.`);
    showToast(`Cleared all SKUs from active catalogue.`, 'info');
  };

  const handleLoadSampleRange = () => {
    const limit = isAuthenticated && user ? getMaxProductsForUser(user) : 4;
    const sampleProducts = sanitizeProducts(getIllustrativeSampleForLimit(limit));
    if (sampleProducts.length === 0) return;
    setProducts(sampleProducts);
    upsertActiveCatalogProducts(sampleProducts);
    const samplePlan = auditClashes(generateDefault52WeekPlan(sampleProducts), sampleProducts, customRules);
    setPromotions(samplePlan);
    logActivity(
      'Catalog',
      'Loaded Illustrative Sample Range',
      `Loaded ${sampleProducts.length} illustrative sample SKU(s) to explore the 52-week planner.`
    );
    showToast(
      `Loaded ${sampleProducts.length} illustrative sample SKU${sampleProducts.length > 1 ? 's' : ''} — labelled as sample data and clearable anytime.`,
      'info'
    );
  };

  const handleClearSampleRange = () => {
    setProducts([]);
    upsertActiveCatalogProducts([]);
    setPromotions([]);
    logActivity('Catalog', 'Cleared Illustrative Sample Data', 'Cleared illustrative sample data back to a clean workspace.');
    showToast('Cleared illustrative sample data — your workspace is blank and ready for your own SKUs.', 'info');
  };

  const openOverLimitPaywall = (opts: {
    detectedCount: number;
    currentLimit: number;
    context: 'import' | 'add';
    products?: Product[];
    fileName?: string;
    mode?: PendingImportMode;
  }) => {
    const recommended = getRecommendedPlanForCount(opts.detectedCount);
    const headline = buildOverLimitHeadline({
      detectedCount: opts.detectedCount,
      currentLimit: opts.currentLimit,
      context: opts.context,
    });
    setPaywallFeatureTriggered(headline);
    setPaywallRecommendedTier(recommended.tier);
    setPaywallPendingImportCount(opts.context === 'import' ? opts.detectedCount : undefined);

    if (opts.context === 'import' && opts.products && opts.products.length > 0 && user?.uid) {
      const info: PendingProductImportInfo = {
        uid: user.uid,
        fileName: opts.fileName || 'products.csv',
        productCount: opts.products.length,
        mode: opts.mode || 'import_and_build',
        recommendedTier: recommended.tier,
        createdAt: new Date().toISOString(),
      };
      pendingImportProductsRef.current = opts.products;
      setPendingImportInfo(info);
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(
            `${PENDING_IMPORT_STORAGE_KEY_PREFIX}${user.uid}`,
            JSON.stringify({ info, products: opts.products })
          );
        } catch {
          // In-memory ref still keeps the file ready for this tab session
        }
      }
    }

    setIsPricingModalOpen(true);
  };

  // Restore saved pending CSV import after PayPal redirects back in the same tab
  useEffect(() => {
    if (!isAuthenticated || !user?.uid || pendingImportInfo) return;
    if (typeof window === 'undefined') return;
    try {
      const raw = window.sessionStorage.getItem(`${PENDING_IMPORT_STORAGE_KEY_PREFIX}${user.uid}`);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (
        parsed?.info?.uid === user.uid &&
        Array.isArray(parsed?.products) &&
        parsed.products.length > 0
      ) {
        pendingImportProductsRef.current = parsed.products;
        setPendingImportInfo(parsed.info);
      }
    } catch {
      // Ignore corrupt sessionStorage entries
    }
  }, [isAuthenticated, user?.uid, pendingImportInfo]);

  const handleAddProduct = (newProduct: Product) => {
    if (isAuthenticated && user) {
      const limit = getMaxProductsForUser(user);
      if (!user.unlimitedAi && user.subscriptionTier !== 'enterprise_tier' && products.length >= limit) {
        openOverLimitPaywall({
          detectedCount: products.length + 1,
          currentLimit: limit,
          context: 'add',
        });
        return;
      }
    }
    const updatedProducts = [...products, newProduct];
    setProducts(updatedProducts);
    upsertActiveCatalogProducts(updatedProducts);
    setPromotions(prev =>
      prev.length === 0
        ? auditClashes(generateDefault52WeekPlan(updatedProducts), updatedProducts, customRules)
        : auditClashes(prev, updatedProducts, customRules)
    );
    logActivity('Catalog', 'Added Product', `Added new product ${newProduct.sku} (${newProduct.name}, RRP $${newProduct.rrp}) to catalog.`);
    showToast(`Added product ${newProduct.name} (${newProduct.sku}) to your range.`);
  };

  const applyImportedProductsOnly = (importedProducts: Product[], sourceLabel?: string) => {
    setProducts(importedProducts);
    upsertActiveCatalogProducts(importedProducts);
    if (importedProducts.length === 0) {
      setPromotions([]);
    } else {
      setPromotions(prev =>
        prev.length === 0
          ? auditClashes(generateDefault52WeekPlan(importedProducts), importedProducts, customRules)
          : auditClashes(prev, importedProducts, customRules)
      );
    }
    logActivity('Catalog', 'Imported CSV Catalog', `Successfully imported ${importedProducts.length} products via CSV upload.`);
    showToast(
      sourceLabel || `Imported all ${importedProducts.length.toLocaleString()} products into your range.`,
      'success'
    );
  };

  const applyImportedProductsAndBuildPlan = (importedProducts: Product[], sourceLabel?: string) => {
    setProducts(importedProducts);
    upsertActiveCatalogProducts(importedProducts);
    if (importedProducts.length === 0) {
      setPromotions([]);
    } else {
      const newPlan = generateDefault52WeekPlan(importedProducts);
      setPromotions(auditClashes(newPlan, importedProducts, customRules));
    }
    setActiveTab('promotion-builder');
    if (importedProducts.length > 0) {
      setIsAiModalOpen(true);
    }
    logActivity('Promotion', 'Imported Range & Opened AI Builder', `Imported ${importedProducts.length} products and routed to AI Promo Plan Builder.`);
    showToast(
      sourceLabel || `Imported all ${importedProducts.length.toLocaleString()} products — ready in AI Promo Plan Builder!`,
      'success'
    );
  };

  const handleImportOnly = (importedProducts: Product[]) => {
    if (isAuthenticated && user) {
      const limit = getMaxProductsForUser(user);
      if (importedProducts.length > limit) {
        openOverLimitPaywall({
          detectedCount: importedProducts.length,
          currentLimit: limit,
          context: 'import',
          products: importedProducts,
          mode: 'import_only',
        });
        return;
      }
    }
    applyImportedProductsOnly(importedProducts);
  };

  const handleImportAndGeneratePlan = (importedProducts: Product[]) => {
    if (isAuthenticated && user) {
      const limit = getMaxProductsForUser(user);
      if (importedProducts.length > limit) {
        openOverLimitPaywall({
          detectedCount: importedProducts.length,
          currentLimit: limit,
          context: 'import',
          products: importedProducts,
          mode: 'import_and_build',
        });
        return;
      }
    }
    applyImportedProductsAndBuildPlan(importedProducts);
  };

  // Auto-resume queued CSV import once user's upgraded plan supports the full product count
  useEffect(() => {
    if (!isAuthenticated || !user || !pendingImportInfo) return;
    if (pendingImportInfo.uid !== user.uid) return;
    const queuedProducts = pendingImportProductsRef.current;
    const currentLimit = getMaxProductsForUser(user);
    if ((!queuedProducts || queuedProducts.length === 0) && currentLimit >= pendingImportInfo.productCount) {
      clearPendingProductImport(user.uid);
      setPaywallRecommendedTier(undefined);
      setPaywallPendingImportCount(undefined);
      showToast('Your plan is upgraded! Browser storage was cleared, so please re-select your CSV to import all rows.', 'info');
      setIsUploadModalOpen(true);
      return;
    }
    if (!queuedProducts || queuedProducts.length === 0) return;

    if (currentLimit >= pendingImportInfo.productCount) {
      const count = queuedProducts.length;
      const mode = pendingImportInfo.mode;
      const fName = pendingImportInfo.fileName;
      clearPendingProductImport(user.uid);
      setPaywallRecommendedTier(undefined);
      setPaywallPendingImportCount(undefined);
      if (mode === 'import_and_build') {
        applyImportedProductsAndBuildPlan(
          queuedProducts,
          `Imported all ${count.toLocaleString()} products from ${fName} and built your 52-week plan!`
        );
      } else {
        applyImportedProductsOnly(
          queuedProducts,
          `Imported all ${count.toLocaleString()} products from ${fName}!`
        );
      }
    }
  }, [isAuthenticated, user, pendingImportInfo]);

  const handleAutoGeneratePlanFromRange = () => {
    if (products.length === 0) {
      showToast('Upload or add at least one product SKU first.', 'info');
      setActiveTab('catalog');
      return;
    }
    const newPlan = generateDefault52WeekPlan(products);
    setPromotions(auditClashes(newPlan, products, customRules));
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

    if (!isAuthenticated) {
      openAuthFlow({ intendedMessage: 'Sign in to run 1-Click Auto-Reslot.' });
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
    const audited = auditClashes(aiPromotions, products, customRules);
    setPromotions(audited);
    if (isAuthenticated && user) {
      try {
        // Server already reserves and commits/refunds the AI credit during /api/generate-strategy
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
      className={`min-h-screen flex flex-col font-sans overflow-x-clip transition-colors duration-200 bg-[var(--rc-canvas)] text-[var(--rc-ink-primary)] selection:bg-[var(--rc-accent-primary)] selection:text-white ${
        isLight ? '' : 'dark'
      }`}
    >
      <SEOHead
        routeKey={checkoutContext.isOpen ? 'checkout' : activeTab}
        weekNumber={activeTab === 'week-studio' && !checkoutContext.isOpen ? selectedWeekNum : undefined}
        customTitle={checkoutContext.isOpen ? `${checkoutContext.itemName} | Checkout | RangeCraft AU` : undefined}
      />

      {/* Toast Notification */}
      {statusToast && (
        <div className="no-print fixed bottom-20 md:bottom-6 inset-x-3 md:inset-x-auto md:right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[var(--rc-accent-primary)] text-white border border-white/15 shadow-2xl text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 duration-200 max-w-md md:max-w-sm">
          <div className={`w-2 h-2 rounded-full shrink-0 ${statusToast.type === 'success' ? 'bg-[#9FF7C9]' : 'bg-[#D2E46E]'}`} />
          <span className="leading-snug">{statusToast.message}</span>
        </div>
      )}

      {/* Pending CSV Import Ready Banner */}
      {isAuthenticated && pendingImportInfo && !checkoutContext.isOpen && (
        <div className="no-print bg-[#ffe58a] text-[#1d1440] border-b border-[#e5c85c] px-4 py-2.5 text-xs font-bold">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>
              Saved file ready: <strong>{pendingImportInfo.fileName}</strong> ({pendingImportInfo.productCount.toLocaleString()}{' '}
              {pendingImportInfo.productCount === 1 ? 'product' : 'products'}). Upgrade to{' '}
              {getRecommendedPlanForCount(pendingImportInfo.productCount).shortLabel} and it will import automatically.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const rec = getRecommendedPlanForCount(pendingImportInfo.productCount);
                  setPaywallFeatureTriggered(
                    buildOverLimitHeadline({
                      detectedCount: pendingImportInfo.productCount,
                      currentLimit: getMaxProductsForUser(user),
                      context: 'import',
                    })
                  );
                  setPaywallRecommendedTier(rec.tier);
                  setPaywallPendingImportCount(pendingImportInfo.productCount);
                  setIsPricingModalOpen(true);
                }}
                className="px-3 py-1 rounded-full bg-[#3b1d8f] text-white hover:bg-[#1f0d55] cursor-pointer"
              >
                View plan
              </button>
              <button
                type="button"
                onClick={() => clearPendingProductImport(user?.uid)}
                className="px-2 py-1 rounded-full hover:bg-black/10 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {checkoutContext.isOpen ? (
        <ErrorBoundary
          variant="view"
          resetKey="checkout-view"
          returnHomeLabel="Back to Workspace"
          onReturnHome={() => {
            const target =
              checkoutContext.returnTab && checkoutContext.returnTab !== 'overview'
                ? checkoutContext.returnTab
                : isAuthenticated
                ? 'dashboard'
                : 'overview';
            trackCheckoutAbandoned(checkoutContext.itemName, checkoutContext.priceAud, 'error_return_home');
            setCheckoutContext(prev => ({ ...prev, isOpen: false }));
            setActiveTab(target);
          }}
        >
          <React.Suspense
            fallback={
              <div role="status" className="min-h-[60vh] flex items-center justify-center text-sm font-medium text-[var(--rc-ink-muted)]">
                Loading checkout…
              </div>
            }
          >
          <CheckoutPageView
            exportId={checkoutContext.exportId}
            itemName={checkoutContext.itemName}
            initialPlanType={checkoutContext.planType}
            returnTab={checkoutContext.returnTab}
            user={isAuthenticated ? user : null}
            pendingImportInfo={pendingImportInfo}
            onBack={() => {
              const target =
                checkoutContext.returnTab && checkoutContext.returnTab !== 'overview'
                  ? checkoutContext.returnTab
                  : isAuthenticated
                  ? 'dashboard'
                  : 'overview';
              trackCheckoutAbandoned(checkoutContext.itemName, checkoutContext.priceAud, 'clicked_back');
              setCheckoutContext(prev => ({ ...prev, isOpen: false }));
              setActiveTab(target);
            }}
            onRequireAuth={() => {
              setAuthIntendedMessage('Sign in or create an account to continue to PayPal.');
              setIsAuthModalOpen(true);
            }}
            onPaymentCaptured={(updatedFields, purchaseLabel, receipt) => {
              trackPurchaseSuccess(
                checkoutContext.exportId,
                purchaseLabel,
                receipt.totalIncGstAud,
                receipt.paypalCaptureId || receipt.paypalOrderId,
                'paypal'
              );
              setUser(prev => {
                if (prev) return { ...prev, ...updatedFields };
                return updatedFields as UserProfile;
              });
              logActivity(
                'Finance',
                'PayPal Order Captured',
                `Verified PayPal Order ${receipt.paypalOrderId} for ${purchaseLabel} (A$${receipt.totalIncGstAud.toFixed(2)} AUD inc. GST). Invoice ${receipt.id} issued.`
              );
              showToast(`PayPal payment verified! Tax Invoice ${receipt.id} generated.`, 'success');
            }}
            onPaymentSuccess={(updatedFields, purchaseLabel) => {
              setUser(prev => {
                if (prev) return { ...prev, ...updatedFields };
                return updatedFields as UserProfile;
              });
              const target =
                checkoutContext.returnTab &&
                checkoutContext.returnTab !== 'overview'
                  ? checkoutContext.returnTab
                  : 'dashboard';
              setCheckoutContext(prev => ({ ...prev, isOpen: false }));
              setActiveTab(target);
              showToast(`${purchaseLabel || checkoutContext.itemName} activated!`, 'success');
            }}
            onTrialStarted={async () => {
              trackTrialStarted('pro_planner', false);
              const fields = await fetchEntitlements();
              setUser(prev => (prev ? { ...prev, ...fields } : (fields as UserProfile)));
              setCheckoutContext(prev => ({ ...prev, isOpen: false }));
              setActiveTab('dashboard');
              showToast('Your 14-day Growth trial has started.', 'success');
            }}
            onOpenContact={() => {
              setCheckoutContext(prev => ({ ...prev, isOpen: false }));
              setActiveTab('contact');
            }}
          />
          </React.Suspense>
        </ErrorBoundary>
      ) : (
        <>
      {/* Global Navigation Header */}
      <Header
        activeTab={activeTab}
        setActiveTab={handleTabNavigation}
        kpis={kpis}
        user={isAuthenticated ? user : null}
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
        onNavigateHomeSection={handleNavigateHomeSection}
        isSaving={isSaving}
        lastSyncedTime={lastSyncedTime}
        productsCount={isAuthenticated ? products.length : 0}
        isContactAdmin={contactAdminStatus.isAdmin}
      />

      {/* Main Content Area */}
      {activeTab === 'overview' ? (
        <main className="flex-1 w-full">
          <LandingPageView
            kpis={kpis}
            currentTheme={currentTheme}
            user={isAuthenticated ? user : null}
            onNavigateTab={handleTabNavigation}
            onNavigateWhoItsFor={handleNavigateWhoItsFor}
            onOpenAiOptimizer={handleOpenAiStrategist}
            onOpenUploadModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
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
      ) : activeTab === 'who-its-for' ? (
        <main className="flex-1 w-full">
          <WhoItsForPageView
            isAuthenticated={isAuthenticated}
            onOpenAuthModal={() => {
              setAuthIntendedMessage(undefined);
              setIsAuthModalOpen(true);
            }}
            onNavigateTab={handleTabNavigation}
            onNavigateHomeSection={handleNavigateHomeSection}
          />
        </main>
      ) : activeTab === 'about' ? (
        <main className="flex-1 w-full">
          <AboutPageView
            isAuthenticated={isAuthenticated}
            onOpenAuthModal={() => {
              setAuthIntendedMessage(undefined);
              setIsAuthModalOpen(true);
            }}
            onNavigateTab={handleTabNavigation}
          />
        </main>
      ) : activeTab === 'resources' ? (
        <main className="flex-1 w-full">
          <ResourcesHubView
            onNavigateTab={handleTabNavigation}
            onOpenAuthModal={() => {
              setAuthIntendedMessage(undefined);
              setIsAuthModalOpen(true);
            }}
            isAuthenticated={isAuthenticated}
          />
        </main>
      ) : activeTab === 'sitemap' ? (
        <main className="flex-1 w-full">
          <SitemapPageView
            isAuthenticated={isAuthenticated}
            onOpenAuthModal={() => {
              setAuthIntendedMessage(undefined);
              setIsAuthModalOpen(true);
            }}
            onNavigateTab={handleTabNavigation}
            onNavigateHomeSection={handleNavigateHomeSection}
            onNavigateWhoItsFor={handleNavigateWhoItsFor}
            onOpenCheckout={() =>
              handleOpenCheckoutPage({
                exportId: 'pro_planner',
                itemName: 'Growth Plan',
                priceAud: 149,
                planType: 'pro_subscription',
                billingCycle: 'monthly',
                excludesGst: false,
              })
            }
          />
        </main>
      ) : activeTab === 'contact' ? (
        <main className="flex-1 w-full">
          <ErrorBoundary
            variant="view"
            resetKey={`contact-${user?.uid || 'guest'}`}
            onReturnHome={() => setActiveTab(isAuthenticated ? 'dashboard' : 'overview')}
            returnHomeLabel={isAuthenticated ? 'Back to Dashboard' : 'Back to Home'}
          >
            <React.Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  className="min-h-[45vh] flex flex-col items-center justify-center gap-3 text-sm font-medium text-[var(--rc-ink-muted)]"
                >
                  <div className="w-7 h-7 rounded-full border-2 border-[var(--rc-border)] border-t-[var(--rc-accent-primary)] animate-spin" />
                  <span>Loading contact page…</span>
                </div>
              }
            >
              <ContactPageView
                user={isAuthenticated ? user : null}
                isAuthenticated={isAuthenticated}
                isContactAdmin={contactAdminStatus.isAdmin}
                onOpenAdminInbox={() => setActiveTab('admin-messages')}
                onOpenAuthModal={(msg) =>
                  openAuthFlow({
                    intendedMessage: msg || 'Sign in to view your support messages and in-app replies.',
                    pendingTab: 'contact',
                  })
                }
                showToast={showToast}
              />
            </React.Suspense>
          </ErrorBoundary>
        </main>
      ) : activeTab === 'terms' || activeTab === 'privacy' || activeTab === 'copyright' ? (
        <main className="flex-1 w-full">
          <LegalPageView
            activeSection={activeTab}
            isAuthenticated={isAuthenticated}
            onNavigateTab={handleTabNavigation}
            onOpenAuthModal={() => {
              setAuthIntendedMessage(undefined);
              setIsAuthModalOpen(true);
            }}
          />
        </main>
      ) : !authReady ? (
        <main className="flex-1 flex items-center justify-center min-h-[60vh] px-4">
          <div role="status" className="text-sm font-medium text-[var(--rc-ink-muted)]">
            Checking account session…
          </div>
        </main>
      ) : activeTab === 'admin-messages' ? (
        <main className="flex-1 w-full">
          <ErrorBoundary
            variant="view"
            resetKey={`admin-messages-${user?.uid || 'guest'}`}
            onReturnHome={() => setActiveTab(isAuthenticated ? 'dashboard' : 'overview')}
            returnHomeLabel={isAuthenticated ? 'Back to Dashboard' : 'Back to Home'}
          >
            <React.Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  className="min-h-[45vh] flex flex-col items-center justify-center gap-3 text-sm font-medium text-[var(--rc-ink-muted)]"
                >
                  <div className="w-7 h-7 rounded-full border-2 border-[var(--rc-border)] border-t-[var(--rc-accent-primary)] animate-spin" />
                  <span>Loading admin inbox…</span>
                </div>
              }
            >
              <AdminMessagesInboxView
                user={isAuthenticated ? user : null}
                isAuthenticated={isAuthenticated}
                isAdmin={contactAdminStatus.isAdmin}
                isPrimaryAdmin={contactAdminStatus.isPrimaryAdmin}
                adminCheckReady={contactAdminStatus.ready}
                onOpenAuthModal={(msg) =>
                  openAuthFlow({
                    intendedMessage: msg || 'Sign in with a verified admin account to open the Messages Inbox.',
                    pendingTab: 'admin-messages',
                  })
                }
                showToast={showToast}
              />
            </React.Suspense>
          </ErrorBoundary>
        </main>
      ) : activeTab === 'admin-visibility' ? (
        <main className="flex-1 w-full">
          <ErrorBoundary
            variant="view"
            resetKey={`admin-visibility-${user?.uid || 'guest'}`}
            onReturnHome={() => setActiveTab(isAuthenticated ? 'dashboard' : 'overview')}
            returnHomeLabel={isAuthenticated ? 'Back to Dashboard' : 'Back to Home'}
          >
            <React.Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  className="min-h-[45vh] flex flex-col items-center justify-center gap-3 text-sm font-medium text-[var(--rc-ink-muted)]"
                >
                  <div className="w-7 h-7 rounded-full border-2 border-[var(--rc-border)] border-t-[var(--rc-accent-primary)] animate-spin" />
                  <span>Loading Live SEO &amp; Demand Console…</span>
                </div>
              }
            >
              <AdminVisibilityConsoleView
                user={isAuthenticated ? user : null}
                isAuthenticated={isAuthenticated}
                isAdmin={contactAdminStatus.isAdmin}
                adminCheckReady={contactAdminStatus.ready}
                onOpenAuthModal={(msg) =>
                  openAuthFlow({
                    intendedMessage: msg || 'Sign in with a verified admin account to open Live SEO & Demand.',
                    pendingTab: 'admin-visibility',
                  })
                }
                showToast={showToast}
              />
            </React.Suspense>
          </ErrorBoundary>
        </main>
      ) : !isAuthenticated ? (
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-lg rounded-[2rem] border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] p-8 text-center space-y-5 shadow-xl">
            <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] text-[var(--rc-accent-primary)]">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
                Sign in to access your workspace
              </h1>
              <p className="text-xs sm:text-sm text-[var(--rc-ink-muted)] leading-relaxed">
                Workspace screens remain completely blank with no preloaded SKUs, suppliers, purchase orders, or calendar slots until you sign in to your account.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => openAuthFlow({ intendedMessage: 'Sign in or create a free account to open your blank workspace.', pendingTab: activeTab })}
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In or Create Account</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-[var(--rc-ink-primary)] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Home</span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        <div key={user?.uid || 'signed-out'} className="flex flex-1 min-h-[calc(100vh-4rem)] w-full">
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
            isContactAdmin={contactAdminStatus.isAdmin}
          />
          <main className="flex-1 min-w-0 max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 md:pb-8 space-y-5 sm:space-y-6">
          <ErrorBoundary
            variant="view"
            resetKey={`${user?.uid || 'signed-out'}-${activeTab}-${selectedWeekNum}`}
            onReturnHome={() => setActiveTab('dashboard')}
            returnHomeLabel="Back to Dashboard"
          >
          <React.Suspense
            fallback={
              <div
                role="status"
                aria-live="polite"
                className="min-h-[45vh] flex flex-col items-center justify-center gap-3 text-sm font-medium text-[var(--rc-ink-muted)]"
              >
                <div className="w-7 h-7 rounded-full border-2 border-[var(--rc-border)] border-t-[var(--rc-accent-primary)] animate-spin" />
                <span>Loading view…</span>
              </div>
            }
          >

          {activeTab === 'scan-order' && (
            <StoreScanPoBuilderView
              key={user?.uid || 'signed-out'}
              currentTheme={currentTheme}
              rangeProducts={products}
              showToast={showToast}
              isAuthenticated={isAuthenticated}
              userUid={user?.uid}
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
              onOpenUploadModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV or Excel SKU range.')}
              onOpenAddProductModal={triggerOpenAddSku}
              onAutoFormulatePlan={handleOpenAiStrategist}
              onLoadSampleRange={handleLoadSampleRange}
              onClearSampleRange={handleClearSampleRange}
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
              onOpenCsvImportModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV or Excel SKU range.')}
              onOpenAutoBuildModal={handleAutoGeneratePlanFromRange}
              onLoadSampleRange={handleLoadSampleRange}
              onNavigateTab={handleTabNavigation}
            />
          )}

          {activeTab === 'commercial-journey' && (
            <TradeStrategyFunnelView
              products={products}
              promotions={promotions}
              currentTheme={currentTheme}
              user={user}
              onUpdatePromotions={(newPromos) =>
                handleApplyPromotionsPlan(newPromos, 'Applied new promotional plan scenario.')
              }
              onImportProducts={(newProducts) => handleImportOnly(sanitizeProducts(newProducts))}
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
                onAutoGeneratePlan={handleAutoGeneratePlanFromRange}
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
              onRequireAuth={(opts) => {
                const isTrialIntent = typeof opts === 'object' ? opts?.isTrialIntent : Boolean(opts);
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
          </React.Suspense>
          </ErrorBoundary>
          </main>
        </div>
      )}

      {/* Global Responsive Website Footer */}
      <Footer
        currentTheme={currentTheme}
        activeTab={activeTab}
        isAuthenticated={isAuthenticated}
        onNavigateTab={handleTabNavigation}
        onNavigateHomeSection={handleNavigateHomeSection}
        onOpenPricingModal={() => {
          setPaywallFeatureTriggered('Growth Plan Features');
          setIsPricingModalOpen(true);
        }}
        onOpenUploadModal={() => handleProtectedAction(() => setIsUploadModalOpen(true), 'Sign in to import your CSV SKU range.')}
        onOpenAboutModal={() => setIsAboutModalOpen(true)}
        onOpenThemeModal={() => setIsThemeModalOpen(true)}
        onOpenAuthModal={() => {
          setAuthIntendedMessage(undefined);
          setIsAuthModalOpen(true);
        }}
        onOpenAiOptimizer={handleOpenAiStrategist}
      />

      {/* Product Range Upload & Portfolio Analysis Modal */}
      {isAuthenticated && (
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
          maxProductsAllowed={getMaxProductsForUser(user)}
          currentTier={user?.subscriptionTier}
          onOverLimitUpgrade={({ products: fileProducts, fileName, mode }) => {
            openOverLimitPaywall({
              detectedCount: fileProducts.length,
              currentLimit: getMaxProductsForUser(user),
              context: 'import',
              products: fileProducts,
              fileName,
              mode,
            });
          }}
        />
      )}

      {/* AI Strategist Optimizer Modal */}
      {isAuthenticated && (
        <AIStrategistModal
          isOpen={isAiModalOpen}
          onClose={() => setIsAiModalOpen(false)}
          products={products}
          currentPromotions={promotions}
          onApplyGeneratedPlan={handleApplyAiStrategy}
        />
      )}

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
          const version = ++sessionVersionRef.current;
          setUser(profile);
          if (lastSyncedUidRef.current !== profile.uid || hydratedUidRef.current !== profile.uid) {
            lastSyncedUidRef.current = profile.uid;
            await loadSignedInAccountWorkspace(profile, version);
          }
          showToast(`Welcome ${profile.displayName}! Signed in successfully.`, 'success');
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
        onOpenLegal={(tab) => {
          setIsAuthModalOpen(false);
          setAuthIntendedMessage(undefined);
          setPendingTabAfterAuth(null);
          handleTabNavigation(tab);
        }}
      />

      {/* Subscription Paywall & One-Off Services Modal */}
      <PricingPaywallModal
        isOpen={isPricingModalOpen}
        onClose={() => {
          setIsPricingModalOpen(false);
          setPaywallRecommendedTier(undefined);
          setPaywallPendingImportCount(undefined);
        }}
        user={isAuthenticated ? user : null}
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
        recommendedTier={paywallRecommendedTier}
        pendingImportCount={paywallPendingImportCount}
      />

      {/* Enterprise Custom Quote Modal */}
      <EnterpriseQuoteModal
        isOpen={isEnterpriseQuoteOpen}
        onClose={() => setIsEnterpriseQuoteOpen(false)}
        currentTheme={currentTheme}
        defaultName={isAuthenticated ? user?.displayName || '' : ''}
        defaultEmail={isAuthenticated ? user?.email || '' : ''}
        defaultCompany={isAuthenticated ? user?.companyName || '' : ''}
        onOpenContact={() => {
          setIsEnterpriseQuoteOpen(false);
          handleTabNavigation('contact');
        }}
        onSubmitQuote={(payload) => {
          logActivity(
            'CRM',
            'Requested Enterprise Quote',
            `Enterprise Custom Quote ${payload.refCode ? `(${payload.refCode}) ` : ''}saved for ${payload.companyName} (${payload.brandCount}, ${payload.estimatedSkus}).`
          );
          showToast(
            `Enterprise Custom Quote saved (${payload.refCode || 'Inbox'}) for ${payload.companyName}. We'll reach out within 1 business day.`,
            'success'
          );
        }}
      />

      {/* Retail Trading Terms & Scan Rebates Builder Modal */}
      {isAuthenticated && (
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
      )}

      {/* About Company & Mission Showcase Modal */}
      <AboutCompanyModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
        currentTheme={currentTheme}
        userProfile={isAuthenticated ? user : null}
        onOpenFreeTrial={() => {
          setIsAboutModalOpen(false);
          setIsPricingModalOpen(true);
        }}
        onOpenContact={() => {
          setIsAboutModalOpen(false);
          handleTabNavigation('contact');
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

      {/* Persistent Left & Right Floating Step Navigation Paddles (Authenticated workspace step views only) */}
      {isAuthenticated && !isPublicMarketingPage && (
        <FloatingStepNavPaddles
          currentTab={activeTab}
          onSelectTab={handleTabNavigation}
          currentTheme={currentTheme}
        />
      )}

      {/* SKU & Inventory Stock Manager Modal */}
      {isAuthenticated && (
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
      )}

      {/* Product Range Specs & Pricing Editor Modal */}
      {isAuthenticated && (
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
      )}

      {/* Single Mobile Workspace Navigation Bar (Authenticated users only) */}
      {isAuthenticated && !isPublicMarketingPage && (
        <nav
          aria-label="Workspace Mobile Navigation"
          className="no-print fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-[var(--rc-border)] bg-[var(--rc-surface)]/95 text-[var(--rc-ink-muted)] h-16 px-1.5 grid grid-cols-5 items-center backdrop-blur-md"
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
                    ? 'text-[var(--rc-accent-primary)] font-bold'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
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
    </div>
  );
}
