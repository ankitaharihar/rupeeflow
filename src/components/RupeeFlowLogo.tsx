interface RupeeFlowLogoProps {
  size?: number;
  className?: string;
}

/**
 * Original RupeeFlow logo: #7550C8/white in light mode, #B9A7F5/#17141F in dark mode.
 */
export function RupeeFlowLogo({ size = 32, className = '' }: RupeeFlowLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
    >
      <rect width="512" height="512" rx="112" fill="var(--rf-logo-bg)" />
      <g
        fill="none"
        stroke="var(--rf-logo-fg)"
        strokeWidth="36"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="168" y1="142" x2="344" y2="142" />
        <line x1="168" y1="210" x2="344" y2="210" />
        <path d="M214 142 C278 142, 306 168, 306 210 C306 254, 272 280, 174 280 L312 390" />
      </g>
    </svg>
  );
}

interface LoadingScreenProps {
  label?: string;
}

export function LoadingScreen({ label = 'Loading RupeeFlow...' }: LoadingScreenProps) {
  return (
    <div className="min-h-screen bg-[var(--rf-bg)] text-[var(--rf-text)] flex flex-col items-center justify-center px-6 animate-app-fade">
      <div className="flex flex-col items-center">
        <RupeeFlowLogo size={52} />
        <p className="mt-4 text-sm font-medium text-[var(--rf-muted)]">
          {label}
        </p>
      </div>
    </div>
  );
}
