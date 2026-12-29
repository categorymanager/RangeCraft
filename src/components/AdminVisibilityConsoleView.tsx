import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CalendarDays,
  Check,
  ExternalLink,
  Globe,
  History,
  Lock,
  LogIn,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Tag,
  Unlock,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types';
import {
  ROUTE_SEO_REGISTRY,
  buildLlmsTxt,
  getRouteSeoEntry,
  resolveClientOrigin,
} from '../shared/seoRoutes';
import {
  ENHANCEABLE_PUBLIC_ROUTES,
  type AdminVisibilityStateResponse,
  type VisibilityAdminConfig,
  type VisibilityRouteKey,
} from '../shared/visibilityTypes';
import {
  fetchAdminVisibilityState,
  loadVisibilityGovernanceFromFirestore,
  rollbackAdminVisibilitySnapshot,
  saveAdminVisibilityConfig,
  triggerAdminVisibilityRefresh,
} from '../lib/visibilityClient';

interface AdminVisibilityConsoleViewProps {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  adminCheckReady: boolean;
  onOpenAuthModal: (message?: string) => void;
  showToast: (msg: string, type?: 'success' | 'info') => void;
}

function formatMelbTime(iso?: string | null): string {
  if (!iso) return 'Not yet recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-AU', {
    timeZone: 'Australia/Melbourne',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const AdminVisibilityConsoleView: React.FC<AdminVisibilityConsoleViewProps> = ({
  user,
  isAuthenticated,
  isAdmin,
  adminCheckReady,
  onOpenAuthModal,
  showToast,
}) => {
  const [state, setState] = useState<AdminVisibilityStateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [firestoreAuditCount, setFirestoreAuditCount] = useState<number>(0);

  const [selectedRoute, setSelectedRoute] = useState<VisibilityRouteKey>('overview');
  const [draftConfig, setDraftConfig] = useState<VisibilityAdminConfig | null>(null);
  const [newExcludedTerm, setNewExcludedTerm] = useState('');
  const [newRoutePin, setNewRoutePin] = useState('');
  const [showLlmsPreview, setShowLlmsPreview] = useState(false);

  const loadConsole = useCallback(async () => {
    if (!isAuthenticated || !isAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [serverData, fsGov] = await Promise.all([
        fetchAdminVisibilityState(),
        loadVisibilityGovernanceFromFirestore().catch(() => ({ config: null, recentAuditCount: 0 })),
      ]);
      setState(serverData);
      setDraftConfig(serverData.config);
      setFirestoreAuditCount(fsGov.recentAuditCount || 0);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load Live SEO & Demand Console.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, isAdmin]);

  useEffect(() => {
    if (isAuthenticated && adminCheckReady && isAdmin) {
      void loadConsole();
    }
  }, [isAuthenticated, adminCheckReady, isAdmin, loadConsole]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const updated = await triggerAdminVisibilityRefresh();
      setState(updated);
      setDraftConfig(updated.config);
      showToast(
        updated.activeSnapshot.groundingUsed
          ? 'Live SEO & Google Search trends refreshed'
          : 'Refreshed using AU calendar & site demand signals',
        'success'
      );
    } catch (err: any) {
      const msg = err?.message || 'Live demand refresh failed.';
      setErrorMsg(msg);
      showToast(msg, 'info');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!draftConfig) return;
    setSavingConfig(true);
    setErrorMsg(null);
    try {
      const updated = await saveAdminVisibilityConfig(draftConfig);
      setState(updated);
      setDraftConfig(updated.config);
      showToast('SEO rules & route overrides saved and published', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Could not save visibility configuration.';
      setErrorMsg(msg);
      showToast(msg, 'info');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRollback = async (snapshotId: string) => {
    setRollingBackId(snapshotId);
    setErrorMsg(null);
    try {
      const updated = await rollbackAdminVisibilitySnapshot(snapshotId);
      setState(updated);
      setDraftConfig(updated.config);
      showToast('Restored selected SEO snapshot', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Rollback failed.';
      setErrorMsg(msg);
      showToast(msg, 'info');
    } finally {
      setRollingBackId(null);
    }
  };

  const baseEntry = useMemo(() => getRouteSeoEntry(selectedRoute), [selectedRoute]);
  const liveOverlay = state?.activeSnapshot?.routeOverlays?.[selectedRoute];

  const effectiveTitle = liveOverlay?.effectiveTitle || baseEntry.title;
  const effectiveDescription = liveOverlay?.effectiveDescription || baseEntry.description;
  const effectiveKeywords = liveOverlay?.effectiveKeywords || baseEntry.keywords;

  const isRouteLocked = Boolean(draftConfig?.lockedRoutes?.includes(selectedRoute));
  const routePins = draftConfig?.pinnedKeywordsByRoute?.[selectedRoute] || [];
  const routeManual = draftConfig?.manualRouteOverrides?.[selectedRoute] || {};

  const llmsPreviewText = useMemo(() => {
    if (!state?.activeSnapshot) return '';
    return buildLlmsTxt(resolveClientOrigin(), false, state.activeSnapshot);
  }, [state?.activeSnapshot]);

  const addExcludedTerm = () => {
    const clean = newExcludedTerm.trim();
    if (!clean || !draftConfig) return;
    if (draftConfig.excludedTerms.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setNewExcludedTerm('');
      return;
    }
    setDraftConfig({
      ...draftConfig,
      excludedTerms: [...draftConfig.excludedTerms, clean],
    });
    setNewExcludedTerm('');
  };

  const removeExcludedTerm = (term: string) => {
    if (!draftConfig) return;
    setDraftConfig({
      ...draftConfig,
      excludedTerms: draftConfig.excludedTerms.filter((t) => t !== term),
    });
  };

  const addRoutePin = () => {
    const clean = newRoutePin.trim();
    if (!clean || !draftConfig) return;
    const existing = draftConfig.pinnedKeywordsByRoute?.[selectedRoute] || [];
    if (existing.some((k) => k.toLowerCase() === clean.toLowerCase())) {
      setNewRoutePin('');
      return;
    }
    setDraftConfig({
      ...draftConfig,
      pinnedKeywordsByRoute: {
        ...draftConfig.pinnedKeywordsByRoute,
        [selectedRoute]: [...existing, clean],
      },
    });
    setNewRoutePin('');
  };

  const removeRoutePin = (kw: string) => {
    if (!draftConfig) return;
    const existing = draftConfig.pinnedKeywordsByRoute?.[selectedRoute] || [];
    setDraftConfig({
      ...draftConfig,
      pinnedKeywordsByRoute: {
        ...draftConfig.pinnedKeywordsByRoute,
        [selectedRoute]: existing.filter((k) => k !== kw),
      },
    });
  };

  const toggleRouteLock = () => {
    if (!draftConfig) return;
    const nextLocked = isRouteLocked
      ? draftConfig.lockedRoutes.filter((r) => r !== selectedRoute)
      : [...draftConfig.lockedRoutes, selectedRoute];
    setDraftConfig({ ...draftConfig, lockedRoutes: nextLocked });
  };

  const updateManualField = (field: 'title' | 'description', value: string) => {
    if (!draftConfig) return;
    const prev = draftConfig.manualRouteOverrides?.[selectedRoute] || {};
    const nextRouteOverride = { ...prev, [field]: value };
    if (!nextRouteOverride.title && !nextRouteOverride.description) {
      const copy = { ...draftConfig.manualRouteOverrides };
      delete copy[selectedRoute];
      setDraftConfig({ ...draftConfig, manualRouteOverrides: copy });
      return;
    }
    setDraftConfig({
      ...draftConfig,
      manualRouteOverrides: {
        ...draftConfig.manualRouteOverrides,
        [selectedRoute]: nextRouteOverride,
      },
    });
  };

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-8 text-center space-y-4">
          <Lock className="w-8 h-8 text-[var(--rc-accent-primary)] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[var(--rc-ink-primary)]">
            Administrator Sign-In Required
          </h1>
          <p className="text-sm text-[var(--rc-ink-muted)]">
            Sign in with a verified RangeCraft administrator account to access live SEO automation, demand signals, and metadata overrides.
          </p>
          <button
            type="button"
            onClick={() => onOpenAuthModal('Sign in with a verified admin account to view Live SEO & Demand.')}
            className="rc-btn-pill bg-[var(--rc-accent-primary)] text-white inline-flex items-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In</span>
          </button>
        </div>
      </div>
    );
  }

  if (!adminCheckReady) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 text-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-[var(--rc-border)] border-t-[var(--rc-accent-primary)] animate-spin mx-auto" />
        <p className="text-sm font-medium text-[var(--rc-ink-muted)]">Checking administrator permissions…</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-8 text-center space-y-3">
          <ShieldCheck className="w-8 h-8 text-amber-500 mx-auto" />
          <h1 className="font-display text-xl font-bold text-[var(--rc-ink-primary)]">
            Verified Administrator Access Only
          </h1>
          <p className="text-sm text-[var(--rc-ink-muted)]">
            Signed in as <span className="font-semibold text-[var(--rc-ink-primary)]">{user?.email}</span>, which is not on the administrator allowlist.
          </p>
        </div>
      </div>
    );
  }

  const snap = state?.activeSnapshot;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header & Instant Refresh */}
      <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--rc-accent-primary)]">
            <Sparkles className="w-4 h-4" />
            <span>Live SEO, AI Discovery &amp; Demand Console (Noindex)</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--rc-ink-primary)]">
            Automated RangeCraft Visibility Engine
          </h1>
          <p className="text-sm text-[var(--rc-ink-muted)] max-w-3xl">
            Blends Australian 52-week retail milestones, live Google Search grounding, and aggregated anonymous site demand to keep titles, schemas, sitemaps, and{' '}
            <code className="font-mono text-xs">/llms.txt</code> current automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void loadConsole()}
            disabled={loading}
            className="min-h-[42px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-canvas)] hover:bg-[var(--rc-surface-hover)] text-xs font-bold text-[var(--rc-ink-primary)] inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Reload State</span>
          </button>
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={refreshing}
            className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-60"
          >
            <Globe className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Querying Live AU Demand…' : 'Refresh Live Demand Now'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-800 dark:text-amber-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Status Strip */}
      {snap && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-4 space-y-1">
            <div className="text-[11px] font-bold uppercase text-[var(--rc-ink-dim)]">Last Snapshot</div>
            <div className="text-sm font-bold text-[var(--rc-ink-primary)]">{formatMelbTime(snap.generatedAt)}</div>
            <div className="text-xs text-[var(--rc-ink-muted)]">
              Mode: <span className="font-semibold">{snap.triggerMode}</span> · Melbourne: {state?.serverNowMelbourne}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-4 space-y-1">
            <div className="text-[11px] font-bold uppercase text-[var(--rc-ink-dim)]">Google Search Grounding</div>
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--rc-ink-primary)]">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  snap.groundingUsed ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>{snap.groundingUsed ? 'Live Web Grounded' : 'Calendar & Demand Fallback'}</span>
            </div>
            <div className="text-xs text-[var(--rc-ink-muted)] truncate" title={snap.groundingNote}>
              {snap.groundingNote || (state?.hasGeminiKey ? 'Gemini key connected' : 'No Gemini API key detected')}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-4 space-y-1">
            <div className="text-[11px] font-bold uppercase text-[var(--rc-ink-dim)]">Site Demand Signals</div>
            <div className="text-sm font-bold text-[var(--rc-ink-primary)] tabular-nums">
              {snap.siteDemand.totalSignals.toLocaleString('en-AU')} aggregated events
            </div>
            <div className="text-xs text-[var(--rc-ink-muted)]">
              Top routes: {snap.siteDemand.topRoutes.length} · Interests: {snap.siteDemand.topInterests.length}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-4 space-y-1">
            <div className="text-[11px] font-bold uppercase text-[var(--rc-ink-dim)]">Next Scheduled Refresh</div>
            <div className="text-sm font-bold text-[var(--rc-ink-primary)]">
              {draftConfig?.autoRefreshEnabled ? formatMelbTime(snap.nextScheduledRefreshAt) : 'Paused (Manual Only)'}
            </div>
            <div className="text-xs text-[var(--rc-ink-muted)]">
              Every {draftConfig?.refreshIntervalHours || 24}h · Firestore logs: {firestoreAuditCount}
            </div>
          </div>
        </div>
      )}

      {/* 3-Signal Live Feed */}
      {snap && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Signal 1: AU 52-Week Calendar */}
          <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display font-bold text-base text-[var(--rc-ink-primary)]">
                <CalendarDays className="w-4 h-4 text-[var(--rc-accent-primary)]" />
                <span>AU 52-Week Calendar</span>
              </div>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[var(--rc-tile-lavender)] text-[var(--rc-tile-lavender-ink)]">
                Week {snap.activeCalendarWindow.currentWeekNumber} · {snap.activeCalendarWindow.currentMonth}
              </span>
            </div>
            <div className="space-y-2.5">
              {snap.activeCalendarWindow.upcomingEvents.map((ev) => (
                <div
                  key={ev.weekNumber}
                  className="rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-canvas)] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[var(--rc-accent-primary)]">Week {ev.weekNumber}</span>
                    <span className="text-[var(--rc-ink-dim)]">{ev.startDate}</span>
                  </div>
                  <div className="text-sm font-bold text-[var(--rc-ink-primary)]">{ev.eventName}</div>
                  <div className="text-xs text-[var(--rc-ink-muted)]">
                    {ev.targetCategoryAffinities.slice(0, 3).join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Signal 2: Google Search Grounded Trends */}
          <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display font-bold text-base text-[var(--rc-ink-primary)]">
                <Globe className="w-4 h-4 text-emerald-600" />
                <span>Grounded Web Trends</span>
              </div>
              <span className="text-xs font-bold text-[var(--rc-ink-dim)]">
                {snap.trendingTopics.length} active
              </span>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {snap.trendingTopics.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-canvas)] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[var(--rc-ink-primary)]">{t.keyword}</span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)]">
                      {t.origin.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--rc-ink-muted)] leading-relaxed">{t.topicSummary}</p>
                  {t.citations.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {t.citations.map((c, idx) => (
                        <a
                          key={`${t.id}-c-${idx}`}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--rc-accent-primary)] hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span className="truncate max-w-[180px]">{c.title || c.url}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Signal 3: Aggregated Site Demand Telemetry */}
          <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display font-bold text-base text-[var(--rc-ink-primary)]">
                <Activity className="w-4 h-4 text-amber-600" />
                <span>Aggregated Site Demand</span>
              </div>
              <span className="text-xs font-bold text-[var(--rc-ink-dim)]">PII-Free</span>
            </div>

            {snap.siteDemand.topRoutes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--rc-border)] p-4 text-xs text-[var(--rc-ink-muted)]">
                Waiting for non-excluded visitor route views and calculator interactions.
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <div className="text-[11px] font-bold uppercase text-[var(--rc-ink-dim)] mb-1.5">Top Public Routes</div>
                  <div className="space-y-1">
                    {snap.siteDemand.topRoutes.slice(0, 5).map((r) => (
                      <div key={r.path} className="flex items-center justify-between text-xs">
                        <span className="font-mono text-[var(--rc-ink-primary)] truncate">{r.path}</span>
                        <span className="font-bold tabular-nums text-[var(--rc-ink-muted)]">{r.count}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {snap.siteDemand.topInterests.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase text-[var(--rc-ink-dim)] mb-1.5">Top Topic Interests</div>
                    <div className="flex flex-wrap gap-1.5">
                      {snap.siteDemand.topInterests.slice(0, 6).map((i) => (
                        <span
                          key={i.topic}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--rc-tile-yellow)] text-[var(--rc-tile-yellow-ink)] text-[11px] font-bold"
                        >
                          <span>{i.topic}</span>
                          <span className="opacity-70">({i.count})</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {snap.siteDemand.topReferrers.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase text-[var(--rc-ink-dim)] mb-1">Referrer Channels</div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--rc-ink-muted)]">
                      {snap.siteDemand.topReferrers.map((ref) => (
                        <span key={ref.source}>
                          {ref.source}: <strong className="text-[var(--rc-ink-primary)]">{ref.count}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Automation Settings & Route Meta Matrix */}
      {draftConfig && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Route Selector & Automation Settings */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[var(--rc-ink-primary)]">
                  Automation &amp; Guardrails
                </h2>
                <button
                  type="button"
                  onClick={() => void handleSaveConfig()}
                  disabled={savingConfig}
                  className="min-h-[36px] px-4 py-1.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingConfig ? 'Saving…' : 'Save & Publish'}</span>
                </button>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--rc-canvas)] border border-[var(--rc-border-subtle)] cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-[var(--rc-ink-primary)]">Automatic Periodic Refresh</div>
                  <div className="text-xs text-[var(--rc-ink-muted)]">Refresh keywords &amp; metadata on schedule</div>
                </div>
                <input
                  type="checkbox"
                  checked={draftConfig.autoRefreshEnabled}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, autoRefreshEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[var(--rc-accent-primary)]"
                />
              </label>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--rc-ink-primary)]">
                  Refresh Cadence
                </label>
                <select
                  value={draftConfig.refreshIntervalHours}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, refreshIntervalHours: Number(e.target.value) })
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-sm font-semibold text-[var(--rc-ink-primary)]"
                >
                  <option value={6}>Every 6 hours (High frequency)</option>
                  <option value={12}>Every 12 hours</option>
                  <option value={24}>Every 24 hours (Daily · Recommended)</option>
                  <option value={72}>Every 3 days</option>
                  <option value={168}>Every 7 days (Weekly)</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-[var(--rc-ink-primary)]">
                  Global Excluded Terms (never inject into titles or keywords)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newExcludedTerm}
                    onChange={(e) => setNewExcludedTerm(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addExcludedTerm();
                      }
                    }}
                    placeholder="e.g. competitor name, cheap, discount"
                    className="flex-1 min-h-[38px] px-3 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs text-[var(--rc-ink-primary)]"
                  />
                  <button
                    type="button"
                    onClick={addExcludedTerm}
                    className="px-3 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] hover:bg-[var(--rc-surface-hover)] text-xs font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                {draftConfig.excludedTerms.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {draftConfig.excludedTerms.map((term) => (
                      <span
                        key={term}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-bold"
                      >
                        <span>{term}</span>
                        <button
                          type="button"
                          onClick={() => removeExcludedTerm(term)}
                          aria-label={`Remove ${term}`}
                          className="cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Route Selector */}
            <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-5 space-y-3">
              <h2 className="font-display text-lg font-bold text-[var(--rc-ink-primary)]">
                Public Routes ({ENHANCEABLE_PUBLIC_ROUTES.length})
              </h2>
              <p className="text-xs text-[var(--rc-ink-muted)]">
                Legal pages (<code className="font-mono">/terms</code>, <code className="font-mono">/privacy</code>,{' '}
                <code className="font-mono">/copyright</code>) and <code className="font-mono">/checkout</code> stay protected from automatic keyword changes.
              </p>
              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                {ROUTE_SEO_REGISTRY.filter((r) =>
                  ENHANCEABLE_PUBLIC_ROUTES.includes(r.key as VisibilityRouteKey)
                ).map((entry) => {
                  const key = entry.key as VisibilityRouteKey;
                  const active = selectedRoute === key;
                  const overlay = snap?.routeOverlays?.[key];
                  const locked = draftConfig.lockedRoutes.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedRoute(key)}
                      className={`w-full px-3.5 py-2.5 rounded-2xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer border ${
                        active
                          ? 'bg-[var(--rc-accent-primary)] text-white border-[var(--rc-accent-primary)]'
                          : 'bg-[var(--rc-canvas)] text-[var(--rc-ink-primary)] border-[var(--rc-border-subtle)] hover:border-[var(--rc-accent-primary)]/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{entry.label}</div>
                        <div className={`font-mono text-[11px] truncate ${active ? 'text-white/80' : 'text-[var(--rc-ink-dim)]'}`}>
                          {entry.path}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          active
                            ? 'bg-white/20 text-white'
                            : locked
                            ? 'bg-slate-200 dark:bg-slate-700 text-[var(--rc-ink-primary)]'
                            : overlay?.sourceMode === 'admin_override'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {locked ? 'Locked' : overlay?.sourceMode === 'admin_override' ? 'Override' : 'Auto Live'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Live SERP Preview, Pin Keywords & Manual Overrides */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs text-[var(--rc-accent-primary)] font-bold">
                    {baseEntry.path}
                  </span>
                  <h2 className="font-display text-xl font-bold text-[var(--rc-ink-primary)]">
                    {baseEntry.label} — Live Search &amp; Schema Output
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={toggleRouteLock}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    isRouteLocked
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                      : 'bg-[var(--rc-canvas)] border-[var(--rc-border)] text-[var(--rc-ink-primary)]'
                  }`}
                >
                  {isRouteLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{isRouteLocked ? 'Locked to Baseline' : 'Auto-Enhancement Active'}</span>
                </button>
              </div>

              {/* Google Search Preview */}
              <div className="rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-canvas)] p-4 space-y-1.5">
                <div className="text-[11px] font-bold uppercase text-[var(--rc-ink-dim)]">
                  Live Google Search Snippet Preview
                </div>
                <div className="text-xs text-[var(--rc-ink-muted)] truncate">
                  {resolveClientOrigin()}
                  {baseEntry.path}
                </div>
                <div className="text-base sm:text-lg font-semibold text-blue-700 dark:text-blue-400 leading-snug">
                  {effectiveTitle}
                </div>
                <div className="text-xs sm:text-sm text-[var(--rc-ink-muted)] leading-relaxed">
                  {effectiveDescription}
                </div>
                <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-mono text-[var(--rc-ink-dim)]">
                  <span>Title: {effectiveTitle.length} chars (ideal ≤ 65)</span>
                  <span>Description: {effectiveDescription.length} chars (ideal ≤ 160)</span>
                </div>
              </div>

              {/* Effective Keywords */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[var(--rc-ink-primary)] flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[var(--rc-accent-primary)]" />
                  <span>Active Meta Keywords ({effectiveKeywords.length})</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {effectiveKeywords.map((kw) => {
                    const isPinned = routePins.some((p) => p.toLowerCase() === kw.toLowerCase());
                    const isAdded = liveOverlay?.addedKeywords?.some(
                      (a) => a.toLowerCase() === kw.toLowerCase()
                    );
                    return (
                      <span
                        key={kw}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                          isPinned
                            ? 'bg-[var(--rc-accent-primary)] text-white'
                            : isAdded
                            ? 'bg-[var(--rc-tile-mint)] text-[var(--rc-tile-mint-ink)]'
                            : 'bg-[var(--rc-canvas)] border border-[var(--rc-border-subtle)] text-[var(--rc-ink-primary)]'
                        }`}
                      >
                        <span>{kw}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Pin Keywords for Selected Route */}
              <div className="space-y-2 pt-2 border-t border-[var(--rc-border-subtle)]">
                <label className="block text-xs font-bold text-[var(--rc-ink-primary)]">
                  Pin Priority Keywords for {baseEntry.label}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newRoutePin}
                    onChange={(e) => setNewRoutePin(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addRoutePin();
                      }
                    }}
                    placeholder="e.g. coles woolworths promo calendar, eofy margin"
                    className="flex-1 min-h-[38px] px-3 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs text-[var(--rc-ink-primary)]"
                  />
                  <button
                    type="button"
                    onClick={addRoutePin}
                    className="px-3.5 rounded-xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Pin</span>
                  </button>
                </div>
                {routePins.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {routePins.map((pin) => (
                      <span
                        key={pin}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--rc-accent-primary)]/15 text-[var(--rc-accent-primary)] text-xs font-bold"
                      >
                        <Check className="w-3 h-3" />
                        <span>{pin}</span>
                        <button
                          type="button"
                          onClick={() => removeRoutePin(pin)}
                          aria-label={`Unpin ${pin}`}
                          className="cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Manual Route Overrides */}
              <div className="space-y-3 pt-2 border-t border-[var(--rc-border-subtle)]">
                <div className="text-xs font-bold text-[var(--rc-ink-primary)]">
                  Optional Manual Title &amp; Description Override (leave blank for automatic demand optimization)
                </div>
                <input
                  type="text"
                  value={routeManual.title || ''}
                  onChange={(e) => updateManualField('title', e.target.value)}
                  placeholder={`Auto: ${effectiveTitle}`}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs text-[var(--rc-ink-primary)]"
                />
                <textarea
                  rows={2}
                  value={routeManual.description || ''}
                  onChange={(e) => updateManualField('description', e.target.value)}
                  placeholder={`Auto: ${effectiveDescription}`}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs text-[var(--rc-ink-primary)]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSaveConfig()}
                    disabled={savingConfig}
                    className="min-h-[38px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingConfig ? 'Publishing…' : 'Apply & Publish Changes'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Live AI Discovery Manifest & Snapshot Rollback */}
            <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-display text-lg font-bold text-[var(--rc-ink-primary)]">
                  <History className="w-4 h-4 text-[var(--rc-accent-primary)]" />
                  <span>Snapshot History &amp; AI Manifest Preview</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLlmsPreview((v) => !v)}
                    className="min-h-[34px] px-3.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs font-bold cursor-pointer"
                  >
                    {showLlmsPreview ? 'Hide /llms.txt' : 'Preview Live /llms.txt'}
                  </button>
                  <a
                    href="/llms.txt"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] px-3.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs font-bold inline-flex items-center gap-1 text-[var(--rc-accent-primary)]"
                  >
                    <span>Open /llms.txt</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {showLlmsPreview && (
                <pre className="rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-canvas)] p-4 text-[11px] font-mono text-[var(--rc-ink-primary)] overflow-x-auto max-h-64 whitespace-pre-wrap">
                  {llmsPreviewText}
                </pre>
              )}

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {(state?.history || []).map((item, idx) => (
                  <div
                    key={item.snapshotId}
                    className="rounded-2xl border border-[var(--rc-border-subtle)] bg-[var(--rc-canvas)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                        <span className="text-[var(--rc-ink-primary)]">{formatMelbTime(item.generatedAt)}</span>
                        {idx === 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px]">
                            Active
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)] text-[10px]">
                          {item.triggerMode}
                        </span>
                        {item.groundingUsed && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px]">
                            Web Grounded
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--rc-ink-muted)] truncate">
                        {item.changeSummary.join(' · ') || `${item.routesEnhancedCount} routes synced`}
                      </p>
                    </div>

                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleRollback(item.snapshotId)}
                        disabled={rollingBackId === item.snapshotId}
                        className="min-h-[34px] px-3.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:border-[var(--rc-accent-primary)] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{rollingBackId === item.snapshotId ? 'Restoring…' : 'Restore'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
