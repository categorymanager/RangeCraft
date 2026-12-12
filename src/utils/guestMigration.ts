import {
  ActivityLogEntry,
  CrmAccount,
  CrmActivity,
  CrmDeal,
  CustomRulesSettings,
  Product,
  SkuCatalog,
  TradingTerms,
  WeekPromotion,
} from '../types';
import {
  loadScanCatalogue,
  loadScanPoDraft,
  loadScanPoHistory,
} from '../data/scanCatalogueDefaults';

export const CUSTOM_RULES_STORAGE_KEY = 'rangecraft_custom_rules_v1';
export const PROMO_PLAN_STORAGE_KEY = 'rangecraft_promo_plan_v1';
export const CRM_ACCOUNTS_STORAGE_KEY = 'rangecraft_crm_accounts_v1';
export const CRM_DEALS_STORAGE_KEY = 'rangecraft_crm_deals_v1';
export const CRM_ACTIVITIES_STORAGE_KEY = 'rangecraft_crm_activities_v1';
export const TRADING_TERMS_STORAGE_KEY = 'rangecraft_trading_terms_v1';
export const ACTIVITY_LOGS_STORAGE_KEY = 'rangecraft_activity_logs_v1';
export const GUEST_WORK_DIRTY_KEY = 'rangecraft_guest_has_local_work_v1';

export const DEFAULT_CUSTOM_RULES: CustomRulesSettings = {
  minHiatusWeeks: 4,
  minMarginFloorPercent: 20,
  enforceCategoryCannibalization: true,
  enforceSeasonalityCheck: true,
};

export function loadCustomRules(): CustomRulesSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_CUSTOM_RULES };
  try {
    const raw = localStorage.getItem(CUSTOM_RULES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        minHiatusWeeks: Math.max(1, Math.min(12, Number(parsed.minHiatusWeeks) || 4)),
        minMarginFloorPercent: Math.max(5, Math.min(60, Number(parsed.minMarginFloorPercent) || 20)),
        enforceCategoryCannibalization: parsed.enforceCategoryCannibalization !== false,
        enforceSeasonalityCheck: parsed.enforceSeasonalityCheck !== false,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
      };
    }
  } catch {
    // ignore storage failures
  }
  return { ...DEFAULT_CUSTOM_RULES };
}

export function saveCustomRules(rules: CustomRulesSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_RULES_STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // ignore storage failures
  }
}

export function loadSavedPromoPlan(): WeekPromotion[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PROMO_PLAN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore storage failures
  }
  return null;
}

export function savePromoPlanLocal(promotions: WeekPromotion[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PROMO_PLAN_STORAGE_KEY, JSON.stringify(promotions));
  } catch {
    // ignore storage failures
  }
}

export function loadJsonArrayFromStorage<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as T[];
    }
  } catch {
    // ignore storage failures
  }
  return [];
}

export function saveJsonArrayToStorage<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage failures
  }
}

export function loadCrmAccountsLocal(): CrmAccount[] {
  return loadJsonArrayFromStorage<CrmAccount>(CRM_ACCOUNTS_STORAGE_KEY);
}

export function loadCrmDealsLocal(): CrmDeal[] {
  return loadJsonArrayFromStorage<CrmDeal>(CRM_DEALS_STORAGE_KEY);
}

export function loadCrmActivitiesLocal(): CrmActivity[] {
  return loadJsonArrayFromStorage<CrmActivity>(CRM_ACTIVITIES_STORAGE_KEY);
}

export function loadTradingTermsLocal(): TradingTerms[] {
  return loadJsonArrayFromStorage<TradingTerms>(TRADING_TERMS_STORAGE_KEY);
}

export function loadActivityLogsLocal(): ActivityLogEntry[] {
  return loadJsonArrayFromStorage<ActivityLogEntry>(ACTIVITY_LOGS_STORAGE_KEY);
}

export function markGuestLocalWorkDirty(dirty = true): void {
  if (typeof window === 'undefined') return;
  try {
    if (dirty) {
      localStorage.setItem(GUEST_WORK_DIRTY_KEY, 'true');
    } else {
      localStorage.removeItem(GUEST_WORK_DIRTY_KEY);
    }
  } catch {
    // ignore
  }
}

export function hasGuestLocalWorkDirty(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(GUEST_WORK_DIRTY_KEY) === 'true';
  } catch {
    return false;
  }
}

export const ACTIVE_UID_STORAGE_KEY = 'rangecraft_active_uid_v1';

const WORKSPACE_PURGE_KEYS = [
  ACTIVE_UID_STORAGE_KEY,
  'rangecraft_user_catalogs',
  'rangecraft_active_catalog_id',
  PROMO_PLAN_STORAGE_KEY,
  CUSTOM_RULES_STORAGE_KEY,
  CRM_ACCOUNTS_STORAGE_KEY,
  CRM_DEALS_STORAGE_KEY,
  CRM_ACTIVITIES_STORAGE_KEY,
  TRADING_TERMS_STORAGE_KEY,
  'rangecraft_wholesale_orders',
  ACTIVITY_LOGS_STORAGE_KEY,
  'rangecraft_scan_catalogue_v1',
  'rangecraft_scan_po_draft_v1',
  'rangecraft_scan_po_history_v1',
  'rangecraft_scan_supplier_profiles_v1',
  'rangecraft_auth_user',
  'rangecraft_guest_session',
  'rangecraft_guest_pending_entitlements',
  GUEST_WORK_DIRTY_KEY,
];

export function getStoredWorkspaceUid(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_UID_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredWorkspaceUid(uid: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      localStorage.setItem(ACTIVE_UID_STORAGE_KEY, uid);
    } else {
      localStorage.removeItem(ACTIVE_UID_STORAGE_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

/**
 * Purges all cached workspace/product/supplier/PO/CRM/auth keys from localStorage
 * when signed out or signing out, while preserving UI/analytics preferences
 * (theme, active currency, analytics exclusion flag, GA client ID, camera pref).
 */
export function purgeWorkspaceLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    WORKSPACE_PURGE_KEYS.forEach((key) => {
      localStorage.removeItem(key);
    });
  } catch {
    // ignore storage failures
  }
}

function deduplicateProducts(list: Product[]): Product[] {
  const bySku = new Map<string, Product>();
  list.forEach((item) => {
    const key = String(item.sku || '').trim();
    if (!key) return;
    bySku.set(key, item);
  });
  return Array.from(bySku.values());
}

/**
 * Merges local guest catalogs with cloud catalogs while preserving any uploaded
 * or added SKUs in either store without duplicates.
 */
export function mergeCatalogCollections(
  localCatalogs: SkuCatalog[],
  cloudCatalogs: SkuCatalog[] | null
): SkuCatalog[] {
  if (!cloudCatalogs || cloudCatalogs.length === 0) {
    return localCatalogs;
  }
  if (!localCatalogs || localCatalogs.length === 0) {
    return cloudCatalogs;
  }

  const mergedById = new Map<string, SkuCatalog>();
  cloudCatalogs.forEach((cat) => {
    mergedById.set(cat.id, {
      ...cat,
      products: deduplicateProducts(cat.products || []),
    });
  });

  localCatalogs.forEach((localCat) => {
    const localProducts = deduplicateProducts(localCat.products || []);
    const existing = mergedById.get(localCat.id);
    if (!existing) {
      if (localProducts.length > 0 || !localCat.isDefault) {
        mergedById.set(localCat.id, { ...localCat, products: localProducts });
      }
      return;
    }

    if (localProducts.length === 0) {
      return;
    }

    const combinedProducts = deduplicateProducts([
      ...(existing.products || []),
      ...localProducts,
    ]);
    const localUpdatedMs = Date.parse(localCat.updatedAt || '') || 0;
    const cloudUpdatedMs = Date.parse(existing.updatedAt || '') || 0;

    mergedById.set(localCat.id, {
      ...(localUpdatedMs >= cloudUpdatedMs ? localCat : existing),
      products: combinedProducts,
      updatedAt: new Date(Math.max(localUpdatedMs, cloudUpdatedMs, Date.now())).toISOString(),
    });
  });

  return Array.from(mergedById.values());
}

export function countMeaningfulLocalItems(catalogs: SkuCatalog[], promotions: WeekPromotion[]): {
  skus: number;
  scheduledWeeks: number;
  scanItems: number;
  draftPoLines: number;
} {
  const skus = catalogs.reduce((sum, c) => sum + (c.products?.length || 0), 0);
  const scheduledWeeks = promotions.filter((p) => !p.isPromoSkipped && Boolean(p.heroSku)).length;
  const scanItems = loadScanCatalogue().length;
  const draftPoLines = loadScanPoDraft().lines.length + loadScanPoHistory().length;
  return { skus, scheduledWeeks, scanItems, draftPoLines };
}
