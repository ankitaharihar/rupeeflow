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
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#ECE8F3] dark:bg-[#0B0B0D] text-[#1E1A2B] dark:text-[#FFFFFF]">
          <div className="max-w-sm w-full rounded-2xl dark:rounded-[24px] bg-[#F8F6FB] dark:bg-[#1A1A1D] p-6 shadow-md border border-[#DDD6EA] dark:border-[#2C2C31] text-center">
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className="text-xs text-[#5A5468] dark:text-[#9B9BA3] mt-2 font-mono break-words">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="mt-5 h-11 px-5 rounded-full bg-[#7550C8] dark:bg-[#F3EFE3] text-white dark:text-[#17141F] text-sm font-semibold cursor-pointer"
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
