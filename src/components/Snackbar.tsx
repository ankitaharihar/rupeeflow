import { X } from 'lucide-react';

interface SnackbarProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}

export function Snackbar({ message, actionLabel, onAction, onDismiss }: SnackbarProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:min-w-[340px] sm:max-w-[460px] z-50 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 px-4 py-3 shadow-xl flex items-center justify-between gap-3 animate-snackbar-in"
    >
      <span className="text-sm font-medium truncate">{message}</span>
      <div className="flex items-center gap-1 shrink-0">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="text-sm font-semibold text-pink-300 dark:text-[#C2185B] hover:underline px-2.5 min-h-[36px] rounded-lg cursor-pointer whitespace-nowrap"
          >
            {actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10 dark:hover:bg-black/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
