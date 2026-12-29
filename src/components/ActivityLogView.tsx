import React, { useEffect, useState } from 'react';
import { ActivityLogEntry } from '../types';
import {
  History,
  Search,
  Download,
  Trash2,
  Clock,
  ShieldBan,
  ShieldCheck,
  Activity,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Play,
} from 'lucide-react';
import {
  TrackingHealthSnapshot,
  fetchTrackingHealth,
  runTrackingTest,
  setMyIpBlocked,
} from '../utils/analytics';

interface ActivityLogViewProps {
  logs: ActivityLogEntry[];
  onClearLogs: () => void;
  currentTheme: string;
}

type LogSubView = 'history' | 'tracking_health' | 'visitors';
type HealthCategoryFilter = 'ALL' | 'funnel' | 'feature' | 'api_health' | 'error';

export const ActivityLogView: React.FC<ActivityLogViewProps> = ({
  logs,
  onClearLogs,
}) => {
  const [subView, setSubView] = useState<LogSubView>('tracking_health');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Tracking & Site Health state
  const [health, setHealth] = useState<TrackingHealthSnapshot | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthSearch, setHealthSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState<HealthCategoryFilter>('ALL');
  const [ipBusy, setIpBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    status: string;
    headline: string;
    detail: string;
  } | null>(null);

  // Unique Visitors state
  const [visitors, setVisitors] = useState<any[]>([]);
  const [visitorsLoading, setVisitorsLoading] = useState<boolean>(false);
  const [visitorSearch, setVisitorSearch] = useState('');

  const loadHealth = async () => {
    setHealthLoading(true);
    const snap = await fetchTrackingHealth();
    setHealth(snap);
    setHealthLoading(false);
  };

  const loadVisitors = async () => {
    setVisitorsLoading(true);
    try {
      const resp = await fetch('/api/admin/visitors');
      if (resp.ok) {
        const data = await resp.json();
        setVisitors(data.visitors || []);
      }
    } catch {
      // ignore
    }
    setVisitorsLoading(false);
  };

  useEffect(() => {
    void loadHealth();
    void loadVisitors();
  }, []);

  const handleToggleIpBlock = async () => {
    if (ipBusy) return;
    setIpBusy(true);
    const currentlyBlocked = Boolean(health?.exclusion?.isBlocked);
    await setMyIpBlocked(!currentlyBlocked, 'ip_and_browser');
    await loadHealth();
    setIpBusy(false);
  };

  const handleRunTest = async () => {
    if (testBusy) return;
    setTestBusy(true);
    const res = await runTrackingTest();
    setTestResult(res);
    await loadHealth();
    setTestBusy(false);
  };

  const handleExportHealthCsv = () => {
    const events = health?.events || [];
    const headers = ['Timestamp', 'Where', 'Group', 'Event', 'Page', 'Status', 'Summary'];
    const rows = events.map((ev) => [
      ev.timestamp,
      ev.source === 'server' ? 'Server' : 'Browser',
      ev.category,
      ev.eventName,
      ev.routePath,
      ev.status,
      `"${String(ev.summary || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `RangeCraft_Site_Health_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const categories = Array.from(new Set(logs.map((l) => l.category)));
  const filteredLogs = logs.filter((log) => {
    if (selectedCategory !== 'ALL' && log.category !== selectedCategory) return false;
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      return (
        log.description.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredHealthEvents = (health?.events || []).filter((ev) => {
    if (healthFilter !== 'ALL' && ev.category !== healthFilter) return false;
    if (healthSearch.trim() !== '') {
      const q = healthSearch.toLowerCase();
      return (
        ev.summary.toLowerCase().includes(q) ||
        ev.eventName.toLowerCase().includes(q) ||
        ev.routePath.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleExportAuditCsv = () => {
    const headers = ['Timestamp', 'Category', 'Action', 'Description', 'User'];
    const rows = logs.map((l) => [
      new Date(l.timestamp).toISOString(),
      l.category,
      l.action,
      `"${l.description.replace(/"/g, '""')}"`,
      l.userEmail || 'Guest',
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `RangeCraft_Activity_History_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const isIpBlocked = Boolean(health?.exclusion?.isBlocked);
  const hasServerSecret = Boolean(health?.config?.hasServerSecret);
  const errorsCount = health?.counts?.errorsFound ?? 0;

  const getStatusDisplay = (status: 'working' | 'ignored_blocked_ip' | 'needs_api_key' | 'issue') => {
    switch (status) {
      case 'working':
        return {
          label: 'Working',
          cls: 'text-[#16A34A] dark:text-emerald-400',
          dot: 'bg-[#16A34A]',
        };
      case 'ignored_blocked_ip':
        return {
          label: 'Ignored (Your IP)',
          cls: 'text-slate-500 dark:text-slate-400',
          dot: 'bg-slate-400',
        };
      case 'needs_api_key':
        return {
          label: 'Needs API Key',
          cls: 'text-[#D97706] dark:text-amber-400',
          dot: 'bg-[#D97706]',
        };
      case 'issue':
        return {
          label: 'Issue Found',
          cls: 'text-[#DC2626] dark:text-rose-400',
          dot: 'bg-[#DC2626]',
        };
    }
  };

  const formatCategoryLabel = (cat: HealthCategoryFilter | string) => {
    switch (cat) {
      case 'funnel':
        return 'Visits & Checkout';
      case 'feature':
        return 'Tool Usage';
      case 'api_health':
        return 'Scans & Checks';
      case 'error':
        return 'Errors & Drop-offs';
      default:
        return cat;
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 animate-fade-in">
      {/* Header & Conversational Section Switcher */}
      <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-600 dark:text-blue-400 shrink-0">
            {subView === 'tracking_health' ? (
              <Activity className="w-5 h-5 sm:w-6 sm:h-6" />
            ) : (
              <History className="w-5 h-5 sm:w-6 sm:h-6" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white">
              {subView === 'tracking_health' ? 'Tracking & Site Health' : 'Activity History'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {subView === 'tracking_health'
                ? 'Block your own IP from reports, test Google Analytics & server tracking, and see what pages or scans have issues.'
                : 'Saved record of product changes, calendar updates, exports, and account actions.'}
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-1 shrink-0 self-start lg:self-center">
          <button
            type="button"
            onClick={() => setSubView('tracking_health')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'tracking_health'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Tracking &amp; Site Health
          </button>
          <button
            type="button"
            onClick={() => setSubView('visitors')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              subView === 'visitors'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Unique Visitors ({visitors.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('history')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              subView === 'history'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Activity History ({logs.length})
          </button>
        </div>
      </div>

      {subView === 'tracking_health' ? (
        <div className="space-y-4 sm:space-y-5">
          {/* Developer IP Block Control */}
          <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`p-2.5 rounded-xl border shrink-0 ${
                  isIpBlocked
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-[#16A34A]'
                    : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-[#D97706]'
                }`}
              >
                {isIpBlocked ? <ShieldBan className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Block My Visits From Analytics
                  </h2>
                  <span
                    className={`text-xs font-semibold ${
                      isIpBlocked ? 'text-[#16A34A] dark:text-emerald-400' : 'text-[#D97706] dark:text-amber-400'
                    }`}
                  >
                    {isIpBlocked ? '• Your IP is blocked' : '• Tracking active on your IP'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Stops Google Analytics, server tracking, and Microsoft Clarity from counting your own visits while you build or review the site.
                </p>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Detected IP: {health?.exclusion?.detectedIp || 'Checking…'}
                  {health?.exclusion?.blockedByEnv ? ' · Matched server env blocklist' : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleIpBlock}
                disabled={ipBusy}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  isIpBlocked
                    ? 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    : 'bg-[#2563EB] hover:bg-blue-700 border-[#2563EB] text-white'
                }`}
              >
                {ipBusy ? 'Saving…' : isIpBlocked ? 'Unblock My IP' : 'Block My IP'}
              </button>

              <button
                type="button"
                onClick={handleRunTest}
                disabled={testBusy}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{testBusy ? 'Testing…' : 'Test Tracking'}</span>
              </button>
            </div>
          </div>

          {testResult && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 text-xs ${
                testResult.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : testResult.status === 'needs_api_key'
                  ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
              ) : testResult.status === 'needs_api_key' ? (
                <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold">{testResult.headline}</div>
                <div className="mt-0.5 opacity-90">{testResult.detail}</div>
              </div>
            </div>
          )}

          {/* Connection Status & What's Working */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Google Analytics</div>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isIpBlocked ? 'bg-slate-400' : 'bg-[#16A34A]'}`} />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {isIpBlocked ? 'Paused for Your IP' : 'Working'}
                </span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                ID: {health?.config?.measurementId || 'Loading…'}
              </div>
            </div>

            <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Server Tracking</div>
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isIpBlocked
                      ? 'bg-slate-400'
                      : hasServerSecret
                      ? 'bg-[#16A34A]'
                      : 'bg-[#D97706]'
                  }`}
                />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {isIpBlocked
                    ? 'Paused for Your IP'
                    : hasServerSecret
                    ? 'Working'
                    : 'Needs GA4 API Key'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {hasServerSecret
                  ? 'Direct server conversion tracking ready'
                  : 'Add GA4_API_SECRET in Secrets'}
              </div>
            </div>

            <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Clarity Recordings</div>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isIpBlocked ? 'bg-slate-400' : 'bg-[#16A34A]'}`} />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {isIpBlocked ? 'Paused for Your IP' : 'Working'}
                </span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Project: {health?.config?.clarityProjectId || 'Loading…'}
              </div>
            </div>

            <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Site Errors</div>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${errorsCount > 0 ? 'bg-[#DC2626]' : 'bg-[#16A34A]'}`} />
                <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {errorsCount === 0 ? 'No Errors Found' : `${errorsCount} Issue${errorsCount > 1 ? 's' : ''}`}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {health?.counts?.blockedVisitsIgnored || 0} developer visits ignored
              </div>
            </div>
          </div>

          {/* Real Funnel & Activity Summary */}
          <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-3">
              Live User Activity Summary (Since Server Start)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
              <div className="pt-2 sm:pt-0 sm:pr-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Page Visits</div>
                <div className="text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                  {health?.counts?.pageVisits ?? 0}
                </div>
              </div>
              <div className="pt-2 sm:pt-0 sm:px-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Checkouts Started</div>
                <div className="text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                  {health?.counts?.checkoutsStarted ?? 0}
                </div>
              </div>
              <div className="pt-2 sm:pt-0 sm:px-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Trials &amp; Sales</div>
                <div className="text-lg font-black text-[#16A34A] dark:text-emerald-400 font-mono tabular-nums mt-0.5">
                  {health?.counts?.trialsOrPurchases ?? 0}
                </div>
              </div>
              <div className="pt-2 sm:pt-0 sm:px-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Scans Found</div>
                <div className="text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                  {health?.counts?.scansFound ?? 0}
                </div>
              </div>
              <div className="pt-2 sm:pt-0 sm:px-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Scans Missed</div>
                <div className="text-lg font-black text-[#D97706] dark:text-amber-400 font-mono tabular-nums mt-0.5">
                  {health?.counts?.scansMissed ?? 0}
                </div>
              </div>
              <div className="pt-2 sm:pt-0 sm:pl-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">AI Runs</div>
                <div className="text-lg font-black text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                  {health?.counts?.aiRuns ?? 0}
                </div>
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search pages, scans, checkout events..."
                  value={healthSearch}
                  onChange={(e) => setHealthSearch(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <select
                value={healthFilter}
                onChange={(e) => setHealthFilter(e.target.value as HealthCategoryFilter)}
                className="min-h-[40px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="ALL">All Events</option>
                <option value="funnel">Visits &amp; Checkout</option>
                <option value="feature">Tool Usage</option>
                <option value="api_health">Scans &amp; Checks</option>
                <option value="error">Errors &amp; Drop-offs</option>
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={loadHealth}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={handleExportHealthCsv}
                disabled={!health?.events?.length}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Report</span>
              </button>
            </div>
          </div>

          {/* Events Table */}
          <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {healthLoading && !health ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="p-4 flex items-center justify-between gap-4 animate-pulse">
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-24" />
                  </div>
                ))}
              </div>
            ) : filteredHealthEvents.length > 0 ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredHealthEvents.map((ev) => {
                  const st = getStatusDisplay(ev.status);
                  const timeStr = new Date(ev.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });
                  return (
                    <div
                      key={ev.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">{ev.summary}</span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {ev.routePath}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{ev.source === 'server' ? 'Server' : 'Browser'}</span>
                          <span>·</span>
                          <span>{formatCategoryLabel(ev.category)}</span>
                          <span>·</span>
                          <span className="font-mono">{ev.eventName}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 text-xs">
                        <span className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${st.cls}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {timeStr}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 px-4 text-center space-y-3">
                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                  <Activity className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  No tracking events recorded yet
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  As visitors browse pages, scan barcodes, or start checkout, real activity and any errors will appear here. Click below to test your tracking setup right now.
                </p>
                <button
                  type="button"
                  onClick={handleRunTest}
                  disabled={testBusy}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{testBusy ? 'Testing…' : 'Test Tracking'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : subView === 'visitors' ? (
        <div className="space-y-4 sm:space-y-5">
          <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search visitor ID, IP, user tier..."
                value={visitorSearch}
                onChange={(e) => setVisitorSearch(e.target.value)}
                className="w-full min-h-[40px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={loadVisitors}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${visitorsLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const headers = ['Visitor ID', 'IP Address', 'User Tier', 'Total Visits', 'Action Count', 'Last Seen', 'User Agent'];
                  const rows = visitors.map(v => [
                    v.visitorId,
                    v.ip || 'Unknown',
                    v.userTier || 'guest',
                    v.totalVisits || 1,
                    v.actionCount || 1,
                    v.lastSeenAt || '',
                    `"${String(v.userAgent || '').replace(/"/g, '""')}"`
                  ]);
                  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = `RangeCraft_Unique_Visitors_${new Date().toISOString().slice(0, 10)}.csv`;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }}
                disabled={visitors.length === 0}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Visitors CSV</span>
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {visitorsLoading && visitors.length === 0 ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {[1, 2, 3].map(i => (
                  <div key={i} className="p-4 flex items-center justify-between gap-4 animate-pulse">
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-24" />
                  </div>
                ))}
              </div>
            ) : visitors.filter(v => {
                if (!visitorSearch.trim()) return true;
                const q = visitorSearch.toLowerCase();
                return (
                  String(v.visitorId || '').toLowerCase().includes(q) ||
                  String(v.ip || '').toLowerCase().includes(q) ||
                  String(v.userTier || '').toLowerCase().includes(q) ||
                  String(v.userAgent || '').toLowerCase().includes(q)
                );
              }).length > 0 ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {visitors.filter(v => {
                  if (!visitorSearch.trim()) return true;
                  const q = visitorSearch.toLowerCase();
                  return (
                    String(v.visitorId || '').toLowerCase().includes(q) ||
                    String(v.ip || '').toLowerCase().includes(q) ||
                    String(v.userTier || '').toLowerCase().includes(q) ||
                    String(v.userAgent || '').toLowerCase().includes(q)
                  );
                }).map((v) => {
                  const lastSeen = v.lastSeenAt ? new Date(v.lastSeenAt).toLocaleString() : 'Recently';
                  return (
                    <div key={v.visitorId} className="p-4 space-y-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded">
                            {v.visitorId}
                          </span>
                          <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                            Tier: {v.userTier || 'guest'}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            IP: {v.ip || 'Unknown'}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
                          <span>Visits: <strong className="text-slate-800 dark:text-slate-200">{v.totalVisits || 1}</strong></span>
                          <span>Actions: <strong className="text-slate-800 dark:text-slate-200">{v.actionCount || 1}</strong></span>
                          <span>Last Seen: {lastSeen}</span>
                        </div>
                      </div>
                      {Array.isArray(v.recentEvents) && v.recentEvents.length > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-xl p-2.5 space-y-1">
                          <div className="font-bold text-slate-700 dark:text-slate-300">Recent Visitor Actions:</div>
                          <div className="space-y-0.5 max-h-28 overflow-y-auto">
                            {v.recentEvents.slice(-5).reverse().map((ev: any, idx: number) => (
                              <div key={idx} className="flex items-center justify-between gap-2 font-mono">
                                <span className="text-slate-800 dark:text-slate-200 truncate">{ev.summary || ev.eventName}</span>
                                <span className="text-slate-400 shrink-0">{new Date(ev.timestamp).toLocaleTimeString()}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 px-4 text-center space-y-3">
                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                  <Activity className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">No unique visitors recorded yet</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  As visitors and team members browse RangeCraft, unique visitor profiles and action history will be retained here automatically.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Activity History Tab */
        <div className="space-y-4 sm:space-y-5">
          <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search saved changes, exports..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full min-h-[40px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="min-h-[40px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="ALL">All Groups ({categories.length})</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportAuditCsv}
                disabled={logs.length === 0}
                className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Download Report</span>
              </button>

              <button
                type="button"
                onClick={onClearLogs}
                disabled={logs.length === 0}
                className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-bold border border-rose-200 dark:border-rose-500/30 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4" />
                <span>Clear History</span>
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {filteredLogs.length > 0 ? (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredLogs.map((log) => {
                  const timeFormatted = new Date(log.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });
                  const dateFormatted = new Date(log.timestamp).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  });

                  return (
                    <div
                      key={log.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-blue-500 shrink-0 mt-0.5 sm:mt-0">
                          <Clock className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              {log.category}
                            </span>
                            <span className="text-xs font-black text-slate-900 dark:text-white">{log.action}</span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                            {log.description}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 self-end sm:self-center text-xs">
                        <div className="text-slate-500 dark:text-slate-400 font-mono text-[11px] tabular-nums">
                          <div>{timeFormatted}</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500">{dateFormatted}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 px-4 text-center space-y-3">
                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                  <History className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">No activity saved yet</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Changes to your product list, promotional calendar, purchase orders, or exports will appear here automatically.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
