import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'settings' | 'compact';
}

export function PWAInstallButton({ variant = 'settings' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (!isInstallable && !isIOS) {
    return null;
  }

  if (variant === 'compact') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          aria-label="Install RupeeFlow app"
          className="h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <IOSInstallModal onClose={() => setShowIOSGuide(false)} />
        )}
      </>
    );
  }

  return (
    <>
      <section className="rounded-2xl bg-white dark:bg-[#151D30] shadow-sm border border-slate-200/70 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={handleClick}
          className="w-full px-5 py-4 min-h-[68px] flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <div className="w-10 h-10 rounded-full bg-[#E8F0FE] dark:bg-blue-950/60 text-[#153E75] dark:text-blue-300 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isInstallable ? 'Install RupeeFlow on your device' : 'Add RupeeFlow to Home Screen'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isInstallable
                ? 'Opens full-screen like a native app and works offline'
                : 'Tap for quick Safari instructions'}
            </p>
          </div>
          <span className="h-9 px-3.5 rounded-full bg-[#153E75] text-white text-xs font-semibold flex items-center shrink-0">
            Install
          </span>
        </button>
      </section>

      {showIOSGuide && (
        <IOSInstallModal onClose={() => setShowIOSGuide(false)} />
      )}
    </>
  );
}

function IOSInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Add RupeeFlow to Home Screen"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#151D30] p-6 shadow-2xl text-slate-900 dark:text-slate-100 animate-modal-fade"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold">Add to Home Screen</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 -mt-1 -mr-1 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <ol className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
          <li>
            Tap the <strong className="text-slate-900 dark:text-white">Share</strong> button in Safari.
          </li>
          <li>
            Scroll down and tap <strong className="text-slate-900 dark:text-white">Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong className="text-slate-900 dark:text-white">Add</strong> to open RupeeFlow full-screen.
          </li>
        </ol>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full h-11 rounded-full bg-[#153E75] text-white text-sm font-semibold cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
