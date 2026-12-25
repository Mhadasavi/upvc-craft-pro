import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { BusinessOperationErrorCode, reportOperationFailure } from '../../lib/monitoring';

interface SectionErrorBoundaryProps {
  children: React.ReactNode;
  errorCode: BusinessOperationErrorCode;
  operation: string;
  title?: string;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  eventId: string | null;
}

/**
 * Lightweight recoverable error boundary for isolated feature panels such as Parametric CAD rendering.
 */
export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, eventId: null };
  }

  static getDerivedStateFromError(): Partial<SectionErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    const reported = reportOperationFailure({
      errorCode: this.props.errorCode,
      operation: this.props.operation,
      error,
      severity: 'error',
    });
    this.setState({ eventId: reported.eventId });
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-center space-y-2.5"
      >
        <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <span>{this.props.title || 'This preview panel could not render.'}</span>
        </div>
        {this.state.eventId && (
          <div className="text-[11px] font-mono text-amber-800">
            Diagnostic Ref: {this.state.eventId}
          </div>
        )}
        <div>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, eventId: null })}
            className="h-8 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
          >
            Retry Preview
          </button>
        </div>
      </div>
    );
  }
}

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  eventId: string | null;
  retryCount: number;
}

/**
 * Top-level React Error Boundary.
 * Captures render-time exceptions, assigns a sanitized diagnostic eventId,
 * offers safe recovery without exposing raw stack traces or infinite retry loops.
 */
export class AppErrorBoundary extends React.Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      eventId: null,
      retryCount: 0,
    };
  }

  static getDerivedStateFromError(): Partial<AppErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    const componentDepth = info?.componentStack
      ? info.componentStack
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 3)
          .join(' -> ')
      : undefined;

    const result = reportOperationFailure({
      errorCode: 'REACT_RENDER_FAILED',
      operation: 'react.error_boundary',
      error,
      severity: 'fatal',
      metadata: {
        retryCount: this.state.retryCount,
        componentHint: componentDepth,
      },
    });

    this.setState({ eventId: result.eventId });
  }

  private handleRetryRender = () => {
    if (this.state.retryCount >= 2) {
      this.handleReloadApp();
      return;
    }
    this.setState((prev) => ({
      hasError: false,
      eventId: null,
      retryCount: prev.retryCount + 1,
    }));
  };

  private handleReloadApp = () => {
    try {
      if (typeof window !== 'undefined') {
        if (window.location.hash) {
          window.location.hash = '';
        }
        window.location.reload();
      }
    } catch {
      this.setState({ hasError: false, retryCount: 0 });
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const canSoftRetry = this.state.retryCount < 2;

    return (
      <div className="min-h-screen bg-[#f8f9ff] text-slate-900 flex items-center justify-center p-4 sm:p-6">
        <div
          role="alert"
          aria-live="assertive"
          className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-6 sm:p-8 text-center space-y-5"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>

          <div className="space-y-2">
            <h1 className="text-lg font-extrabold text-slate-900">Something went wrong</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              The screen ran into an unexpected display issue. Your locally saved quotations, invoices, and customer records remain safe.
            </p>
          </div>

          {this.state.eventId && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
              Diagnostic Reference ID:{' '}
              <span className="font-mono font-bold text-slate-900 select-all" data-testid="error-reference-id">
                {this.state.eventId}
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            {canSoftRetry && (
              <button
                type="button"
                onClick={this.handleRetryRender}
                className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
            )}
            <button
              type="button"
              onClick={this.handleReloadApp}
              className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Reload Workspace</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
