import React, { Component, ErrorInfo, ReactNode } from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = 'Something went wrong while rendering the workspace.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) readable = parsed.error;
    } catch {
      if (error.message && error.message.length < 220) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application error boundary caught:', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#081121] flex items-center justify-center px-6 py-12">
          <div className="w-full max-w-md bg-[#111C30] border border-[#22314A] rounded-xl p-8">
            <div className="w-10 h-10 rounded-lg bg-red-500/15 text-red-400 flex items-center justify-center mb-5">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-semibold text-[#22D3EE] tracking-tight mb-2">
              Unable to load this view
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#06131F] bg-[#22D3EE] rounded-lg hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reload Locker
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
