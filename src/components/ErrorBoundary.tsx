import React from 'react';
import { AlertTriangle, RefreshCw, Home, RotateCcw } from 'lucide-react';
import { reportAppError } from '../utils/analytics';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  variant?: 'fullscreen' | 'view';
  resetKey?: string | number;
  onReturnHome?: () => void;
  returnHomeLabel?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
}

function parseDisplayError(error: Error | null): { message: string; isChunkError: boolean } {
  const raw = error?.message || 'An unexpected error occurred while loading this view.';
  const isChunkError =
    /dynamically imported module|Failed to fetch|Loading chunk|ChunkLoadError|Invalid hook call|Cannot read properties of null \(reading 'useState'\)/i.test(
      raw
    );

  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.error) {
      return {
        message: `Workspace sync error (${parsed.operationType || 'operation'}): ${parsed.error}`,
        isChunkError: false,
      };
    }
  } catch {
    // Plain error message
  }

  if (isChunkError) {
    return {
      message: 'A module update or script reload interrupted this view. Retry the view or refresh the page to load the latest bundle.',
      isChunkError: true,
    };
  }

  return { message: raw, isChunkError };
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  declare state: ErrorBoundaryState;
  declare props: ErrorBoundaryProps;
  declare setState: (
    state: Partial<ErrorBoundaryState> | ((prevState: ErrorBoundaryState) => Partial<ErrorBoundaryState>),
    callback?: () => void
  ) => void;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '', isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const { message, isChunkError } = parseDisplayError(error);
    return { hasError: true, errorMessage: message, isChunkError };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('RangeCraft ErrorBoundary caught:', error, errorInfo);
    reportAppError(String(this.props.resetKey || 'app_view'), error?.message || 'View crash');
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', isChunkError: false });
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '', isChunkError: false });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.variant === 'view') {
        return (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1d1440] p-6 sm:p-10 text-center max-w-xl mx-auto my-8 space-y-5">
            <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6 text-[#D97706]" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                This workspace view ran into an issue
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleRetry}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#3b1d8f] hover:bg-[#2b1470] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry View</span>
              </button>
              {this.props.onReturnHome && (
                <button
                  type="button"
                  onClick={() => {
                    this.handleRetry();
                    this.props.onReturnHome?.();
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Home className="w-4 h-4" />
                  <span>{this.props.returnHomeLabel || 'Back to Dashboard'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Refresh App</span>
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-[#f7f4ff] text-[#1d1440] flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5 text-center">
            <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6 text-[#F59E0B]" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-[#1d1440]">
                Something interrupted your session
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#3b1d8f] hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload RangeCraft</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
