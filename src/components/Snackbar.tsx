import { AlertTriangle, X } from 'lucide-react';

interface SnackbarProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  variant?: 'default' | 'warning';
  closing?: boolean;
}

export function Snackbar({
  message,
  actionLabel,
  onAction,
  onDismiss,
  variant = 'default',
  closing = false,
}: SnackbarProps) {
  const isWarning = variant === 'warning';

  return (
    <div
      role={isWarning ? 'alert' : 'status'}
      aria-live={isWarning ? 'assertive' : 'polite'}
      className={`fixed bottom-5 left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:min-w-[320px] sm:max-w-[460px] z-50 rounded-xl px-4 py-3 border shadow-lg flex items-center justify-between gap-3 ${
        closing ? 'animate-snackbar-out pointer-events-none' : 'animate-snackbar-in'
      } ${
        isWarning
          ? 'bg-[var(--rf-warning-soft)] text-[var(--rf-warning-text)] border-[var(--rf-warning-border)]'
          : 'bg-[#242033] dark:bg-[#F3EFE3] text-[#F3F0FA] dark:text-[#17141F] border-transparent'
      }`}
    >
      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
        {isWarning && <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />}
        <span className="text-sm font-medium leading-snug break-words">{message}</span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className={`text-sm font-semibold hover:underline px-2.5 min-h-[36px] rounded-lg cursor-pointer whitespace-nowrap rf-press ${
              isWarning
                ? 'text-[var(--rf-warning-text)]'
                : 'text-[#C4B0F2] dark:text-[#3D2E72]'
            }`}
          >
            {actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className={`w-8 h-8 flex items-center justify-center rounded-lg rf-press cursor-pointer ${
            isWarning
              ? 'hover:bg-[var(--rf-warning)]/15'
              : 'hover:bg-white/15 dark:hover:bg-black/10'
          }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
