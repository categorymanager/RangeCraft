import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureAuthInitialized,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  AdminVisibilityStateResponse,
  LiveVisibilitySnapshot,
  PublicVisibilityPayload,
  VisibilityAdminConfig,
} from '../shared/visibilityTypes';

type Listener = (payload: PublicVisibilityPayload | null) => void;

let cachedVisibility: PublicVisibilityPayload | null =
  typeof window !== 'undefined' && window.__RANGECRAFT_BOOT__?.visibility
    ? window.__RANGECRAFT_BOOT__.visibility
    : null;

let fetchPromise: Promise<PublicVisibilityPayload | null> | null = null;
const listeners = new Set<Listener>();

function notifyListeners(next: PublicVisibilityPayload | null) {
  cachedVisibility = next;
  if (typeof window !== 'undefined' && window.__RANGECRAFT_BOOT__ && next) {
    window.__RANGECRAFT_BOOT__.visibility = next;
  }
  listeners.forEach((fn) => fn(next));
}

export function getInitialPublicVisibility(): PublicVisibilityPayload | null {
  if (!cachedVisibility && typeof window !== 'undefined' && window.__RANGECRAFT_BOOT__?.visibility) {
    cachedVisibility = window.__RANGECRAFT_BOOT__.visibility;
  }
  return cachedVisibility;
}

export async function fetchActivePublicVisibility(force = false): Promise<PublicVisibilityPayload | null> {
  if (!force && fetchPromise) return fetchPromise;

  fetchPromise = (async () => {
    try {
      const resp = await fetch('/api/visibility/active', {
        cache: force ? 'no-store' : 'default',
      });
      if (!resp.ok) return cachedVisibility;
      const data = (await resp.json()) as PublicVisibilityPayload;
      if (data && data.snapshotId) {
        notifyListeners(data);
        return data;
      }
      return cachedVisibility;
    } catch {
      return cachedVisibility;
    } finally {
      fetchPromise = null;
    }
  })();

  return fetchPromise;
}

export function updateSharedPublicVisibilityFromAdmin(snapshot: LiveVisibilitySnapshot): void {
  notifyListeners({
    snapshotId: snapshot.snapshotId,
    generatedAt: snapshot.generatedAt,
    nextScheduledRefreshAt: snapshot.nextScheduledRefreshAt,
    groundingUsed: snapshot.groundingUsed,
    activeCalendarWindow: snapshot.activeCalendarWindow,
    trendingTopics: snapshot.trendingTopics,
    siteDemand: snapshot.siteDemand,
    routeOverlays: snapshot.routeOverlays,
    globalTopKeywords: snapshot.globalTopKeywords,
    llmsSeasonalBrief: snapshot.llmsSeasonalBrief,
  });
}

export function usePublicVisibility(): PublicVisibilityPayload | null {
  const [visibility, setVisibility] = useState<PublicVisibilityPayload | null>(() =>
    getInitialPublicVisibility()
  );

  useEffect(() => {
    const handler: Listener = (next) => setVisibility(next);
    listeners.add(handler);

    if (!cachedVisibility) {
      void fetchActivePublicVisibility();
    }

    return () => {
      listeners.delete(handler);
    };
  }, []);

  return visibility;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  await ensureAuthInitialized();
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sign in with a verified administrator account first.');
  }
  const token = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchAdminVisibilityState(): Promise<AdminVisibilityStateResponse> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/visibility/admin/state', {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Could not load Live Visibility Console.');
  }
  return data as AdminVisibilityStateResponse;
}

export async function triggerAdminVisibilityRefresh(): Promise<AdminVisibilityStateResponse> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/visibility/admin/refresh', {
    method: 'POST',
    headers,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Live demand refresh failed.');
  }
  const typed = data as AdminVisibilityStateResponse;
  if (typed.activeSnapshot) {
    updateSharedPublicVisibilityFromAdmin(typed.activeSnapshot);
    void persistVisibilityGovernanceToFirestore(typed.config, typed.activeSnapshot).catch(() => {});
  }
  return typed;
}

export async function saveAdminVisibilityConfig(
  config: Partial<VisibilityAdminConfig>
): Promise<AdminVisibilityStateResponse> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/visibility/admin/config', {
    method: 'POST',
    headers,
    body: JSON.stringify(config),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Could not save SEO visibility settings.');
  }
  const typed = data as AdminVisibilityStateResponse;
  if (typed.activeSnapshot) {
    updateSharedPublicVisibilityFromAdmin(typed.activeSnapshot);
    void persistVisibilityGovernanceToFirestore(typed.config, typed.activeSnapshot).catch(() => {});
  }
  return typed;
}

export async function rollbackAdminVisibilitySnapshot(
  snapshotId: string
): Promise<AdminVisibilityStateResponse> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetch('/api/visibility/admin/rollback', {
    method: 'POST',
    headers,
    body: JSON.stringify({ snapshotId }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Could not restore the selected snapshot.');
  }
  const typed = data as AdminVisibilityStateResponse;
  if (typed.activeSnapshot) {
    updateSharedPublicVisibilityFromAdmin(typed.activeSnapshot);
    void persistVisibilityGovernanceToFirestore(typed.config, typed.activeSnapshot).catch(() => {});
  }
  return typed;
}

// ---------------------------------------------------------------------------
// Firestore Admin Governance & Snapshot Audit Sync
// ---------------------------------------------------------------------------
export async function persistVisibilityGovernanceToFirestore(
  config: VisibilityAdminConfig,
  snapshot: LiveVisibilitySnapshot
): Promise<void> {
  await ensureAuthInitialized();
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !currentUser.email) return;

  const nowIso = new Date().toISOString();
  const configPath = 'seoVisibilityConfig/active';
  try {
    await setDoc(doc(db, 'seoVisibilityConfig', 'active'), {
      autoRefreshEnabled: Boolean(config.autoRefreshEnabled),
      refreshIntervalHours: Number(config.refreshIntervalHours || 24),
      excludedTerms: (config.excludedTerms || []).slice(0, 60),
      lockedRoutes: (config.lockedRoutes || []).slice(0, 20),
      pinnedKeywordsByRoute: config.pinnedKeywordsByRoute || {},
      manualRouteOverrides: config.manualRouteOverrides || {},
      updatedByEmail: currentUser.email.toLowerCase(),
      updatedAt: nowIso,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, configPath);
  }

  const safeSnapId = snapshot.snapshotId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `vis_${Date.now()}`;
  const snapPath = `seoVisibilitySnapshots/${safeSnapId}`;
  try {
    const snapRef = doc(db, 'seoVisibilitySnapshots', safeSnapId);
    const existingSnap = await getDoc(snapRef);
    if (!existingSnap.exists()) {
      await setDoc(snapRef, {
        snapshotId: safeSnapId,
        generatedAt: snapshot.generatedAt.slice(0, 64),
        triggerMode: snapshot.triggerMode,
        groundingUsed: Boolean(snapshot.groundingUsed),
        globalTopKeywords: (snapshot.globalTopKeywords || []).slice(0, 18),
        changeSummary: (snapshot.changeSummary || []).slice(0, 8),
        recordedByEmail: currentUser.email.toLowerCase(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, snapPath);
  }
}

export async function loadVisibilityGovernanceFromFirestore(): Promise<{
  config: Partial<VisibilityAdminConfig> | null;
  recentAuditCount: number;
}> {
  await ensureAuthInitialized();
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return { config: null, recentAuditCount: 0 };
  }

  let parsedConfig: Partial<VisibilityAdminConfig> | null = null;
  try {
    const snap = await getDoc(doc(db, 'seoVisibilityConfig', 'active'));
    if (snap.exists()) {
      const d = snap.data();
      parsedConfig = {
        autoRefreshEnabled: Boolean(d.autoRefreshEnabled),
        refreshIntervalHours: Number(d.refreshIntervalHours || 24),
        excludedTerms: Array.isArray(d.excludedTerms) ? d.excludedTerms : [],
        lockedRoutes: Array.isArray(d.lockedRoutes) ? d.lockedRoutes : [],
        pinnedKeywordsByRoute:
          d.pinnedKeywordsByRoute && typeof d.pinnedKeywordsByRoute === 'object'
            ? d.pinnedKeywordsByRoute
            : {},
        manualRouteOverrides:
          d.manualRouteOverrides && typeof d.manualRouteOverrides === 'object'
            ? d.manualRouteOverrides
            : {},
      };
    }
  } catch {
    // Non-fatal read fallback
  }

  let recentAuditCount = 0;
  try {
    const q = query(
      collection(db, 'seoVisibilitySnapshots'),
      orderBy('generatedAt', 'desc'),
      limit(10)
    );
    const snaps = await getDocs(q);
    recentAuditCount = snaps.size;
  } catch {
    // Non-fatal audit read fallback
  }

  return { config: parsedConfig, recentAuditCount };
}
