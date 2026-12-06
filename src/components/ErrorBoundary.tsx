import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { safeStorageRemove } from '../lib/safe.ts';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorStack: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'An unexpected error occurred while rendering the application.';
    const stack = error instanceof Error && error.stack ? error.stack : '';
    return {
      hasError: true,
      errorMessage: message,
      errorStack: stack,
    };
  }

  componentDidCatch(error: unknown, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary caught an error:', error, errorInfo);
  }

  private handleRetry = (): void => {
    this.setState({
      hasError: false,
      errorMessage: '',
      errorStack: '',
    });
  };

  private handleReload = (): void => {
    try {
      window.location.reload();
    } catch {
      this.handleRetry();
    }
  };

  private handleResetCacheAndReload = (): void => {
    safeStorageRemove('kentepay_public_site_v2');
    safeStorageRemove('kentepay_public_site_v1');
    try {
      if (window.location.hash) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      window.location.reload();
    } catch {
      this.handleRetry();
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#14171A] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg rounded-2xl border border-black/10 bg-white p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-red-50 p-2.5 text-red-700 shrink-0">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Something went wrong</h1>
              <p className="text-sm text-neutral-600 mt-1">
                The page encountered an unexpected error instead of loading properly.
              </p>
            </div>
          </div>

          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 break-words"
          >
            <span className="font-semibold">Error: </span>
            <span>{this.state.errorMessage || 'Unknown rendering error'}</span>
          </div>

          {this.state.errorStack && (
            <details className="rounded-xl border border-black/10 bg-neutral-50 px-4 py-3 text-xs text-neutral-700">
              <summary className="cursor-pointer font-medium">Technical details</summary>
              <pre className="mt-2 whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed">
                {this.state.errorStack}
              </pre>
            </details>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F5132] px-4 py-2.5 text-sm font-semibold text-white cursor-pointer hover:opacity-95"
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Reload Page</span>
            </button>

            <button
              type="button"
              onClick={this.handleResetCacheAndReload}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/15 bg-white px-4 py-2.5 text-sm font-medium text-neutral-800 cursor-pointer hover:bg-neutral-50"
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Clear Cache &amp; Reload</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
