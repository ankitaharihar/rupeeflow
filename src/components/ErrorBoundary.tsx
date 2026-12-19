import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RupeeFlow error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F4F6FA] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
          <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-[#151D30] p-6 shadow-md border border-slate-200 dark:border-slate-800 text-center">
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 font-mono break-words">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="mt-5 h-11 px-5 rounded-full bg-[#153E75] text-white text-sm font-semibold cursor-pointer"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
