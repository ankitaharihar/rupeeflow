import { Moon, Sun } from 'lucide-react';
import { RupeeFlowLogo } from './RupeeFlowLogo';

interface WelcomeScreenProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onGetStarted: () => void;
}

function WelcomeIllustration({ isDark }: { isDark: boolean }) {
  const outerCircle = isDark ? 'rgba(185, 167, 245, 0.10)' : '#DFD5F4';
  const innerCircle = isDark ? 'rgba(185, 167, 245, 0.16)' : '#E8E0F8';
  const walletBody = isDark ? '#B9A7F5' : '#7550C8';
  const walletBack = isDark ? '#9782DF' : '#5B39AC';
  const walletHighlight = isDark ? '#D2C5FA' : '#8F6CE0';
  const walletStitch = isDark ? 'rgba(23, 20, 31, 0.25)' : 'rgba(255, 255, 255, 0.34)';
  const claspBg = isDark ? '#F3EFE3' : '#FFFFFF';
  const claspDot = isDark ? '#17141F' : '#7550C8';
  const cardBg = isDark ? '#1A1A1D' : '#FFFFFF';
  const cardBorder = isDark ? '#2C2C31' : '#E5DEF2';
  const cardShadow = isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(117, 80, 200, 0.14)';
  const barMuted = isDark ? '#3A3550' : '#DDD2F5';
  const barPrimary = isDark ? '#B9A7F5' : '#7550C8';
  const barAccent = isDark ? '#4ADE80' : '#2E9E74';
  const lineStroke = isDark ? '#B9A7F5' : '#7550C8';
  const lineFill = isDark ? 'rgba(185, 167, 245, 0.20)' : 'rgba(117, 80, 200, 0.14)';

  return (
    <svg
      viewBox="0 0 320 250"
      role="img"
      aria-label="Illustration of a purple wallet surrounded by mini bar, pie, and line chart cards"
      className="w-full max-w-[300px] max-h-[240px] h-auto select-none"
    >
      <defs>
        <filter id="rfCardShadow" x="-25%" y="-25%" width="150%" height="165%">
          <feDropShadow dx="0" dy="6" stdDeviation="8" floodColor={cardShadow} />
        </filter>
      </defs>

      {/* Soft lavender background circles */}
      <circle cx="160" cy="128" r="102" fill={outerCircle} />
      <circle cx="160" cy="128" r="74" fill={innerCircle} />
      <circle cx="64" cy="176" r="12" fill={innerCircle} />
      <circle cx="256" cy="70" r="10" fill={outerCircle} />
      <circle cx="268" cy="166" r="6" fill={innerCircle} />

      {/* Center violet wallet */}
      <g>
        {/* Subtle rupee card peeking from wallet top */}
        <rect
          x="108"
          y="78"
          width="88"
          height="52"
          rx="10"
          fill={isDark ? '#F3EFE3' : '#EFE9FA'}
          transform="rotate(-8 152 104)"
        />
        <rect
          x="118"
          y="86"
          width="28"
          height="5"
          rx="2.5"
          fill={walletBody}
          opacity="0.45"
          transform="rotate(-8 152 104)"
        />

        {/* Wallet back fold */}
        <rect x="86" y="88" width="146" height="98" rx="22" fill={walletBack} />

        {/* Wallet front body */}
        <rect x="86" y="96" width="148" height="96" rx="22" fill={walletBody} />

        {/* Soft top highlight strip */}
        <rect x="92" y="102" width="136" height="18" rx="12" fill={walletHighlight} opacity="0.32" />

        {/* Stitched inner trim */}
        <rect
          x="96"
          y="106"
          width="128"
          height="76"
          rx="15"
          fill="none"
          stroke={walletStitch}
          strokeWidth="2"
          strokeDasharray="6 5"
        />

        {/* Wallet clasp strap */}
        <rect x="190" y="128" width="52" height="32" rx="12" fill={walletBack} />
        <rect x="192" y="130" width="50" height="28" rx="11" fill={claspBg} filter="url(#rfCardShadow)" />
        <circle cx="208" cy="144" r="6" fill={claspDot} />
      </g>

      {/* Floating Card 1: Mini bar chart (top-left) */}
      <g filter="url(#rfCardShadow)" transform="translate(26, 36)">
        <rect width="74" height="58" rx="14" fill={cardBg} stroke={cardBorder} strokeWidth="1.5" />
        <rect x="14" y="34" width="8" height="13" rx="3" fill={barMuted} />
        <rect x="27" y="25" width="8" height="22" rx="3" fill={barMuted} />
        <rect x="40" y="18" width="8" height="29" rx="3" fill={barPrimary} />
        <rect x="53" y="12" width="8" height="35" rx="3" fill={barAccent} />
      </g>

      {/* Floating Card 2: Mini pie chart (top-right) */}
      <g filter="url(#rfCardShadow)" transform="translate(222, 28)">
        <rect width="72" height="62" rx="14" fill={cardBg} stroke={cardBorder} strokeWidth="1.5" />
        <g transform="translate(36, 31)">
          <circle r="19" fill={isDark ? '#2B253E' : '#EFEAF8'} />
          {/* Primary slice */}
          <path d="M 0 0 L 0 -19 A 19 19 0 0 1 18.07 5.87 Z" fill={barPrimary} />
          {/* Accent emerald slice */}
          <path d="M 0 0 L 18.07 5.87 A 19 19 0 0 1 -11.17 15.37 Z" fill={barAccent} />
          {/* Warm amber slice */}
          <path d="M 0 0 L -11.17 15.37 A 19 19 0 0 1 -15.37 -11.17 Z" fill={isDark ? '#E0A96D' : '#D9902A'} />
          {/* Inner cutout for crisp donut polish */}
          <circle r="7.5" fill={cardBg} />
        </g>
      </g>

      {/* Floating Card 3: Mini line chart (bottom-right) */}
      <g filter="url(#rfCardShadow)" transform="translate(208, 168)">
        <rect width="84" height="54" rx="14" fill={cardBg} stroke={cardBorder} strokeWidth="1.5" />
        <path
          d="M 13 38 L 28 30 L 42 33 L 57 20 L 71 15 L 71 42 L 13 42 Z"
          fill={lineFill}
        />
        <path
          d="M 13 38 L 28 30 L 42 33 L 57 20 L 71 15"
          fill="none"
          stroke={lineStroke}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="57" cy="20" r="3" fill={cardBg} stroke={lineStroke} strokeWidth="2.2" />
        <circle cx="71" cy="15" r="3.5" fill={barAccent} />
      </g>
    </svg>
  );
}

export function WelcomeScreen({
  isDark,
  onToggleTheme,
  onGetStarted,
}: WelcomeScreenProps) {
  return (
    <div className="h-[100dvh] overflow-hidden bg-[var(--rf-bg)] text-[var(--rf-text)] flex flex-col">
      <header className="w-full px-4 pt-[max(0.875rem,env(safe-area-inset-top))] flex items-center justify-end shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="w-10 h-10 rounded-full rf-icon-btn flex items-center justify-center rf-press cursor-pointer"
        >
          {isDark ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
        </button>
      </header>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between w-full max-w-sm mx-auto px-6 pt-2 pb-[max(1.75rem,env(safe-area-inset-bottom))] animate-hero-in">
        {/* Top brand */}
        <div className="flex flex-col items-center text-center shrink-0">
          <RupeeFlowLogo size={54} />
          <h1 className="mt-3.5 text-[28px] leading-tight font-bold tracking-tight text-[var(--rf-text)]">
            RupeeFlow
          </h1>
          <p className="mt-1.5 text-[13px] font-medium text-[var(--rf-muted)] tracking-wide">
            Track &bull; Budget &bull; Analyze &bull; Save
          </p>
        </div>

        {/* Middle original inline SVG illustration */}
        <div className="flex-1 min-h-0 w-full flex items-center justify-center py-2">
          <WelcomeIllustration isDark={isDark} />
        </div>

        {/* Bottom CTA button */}
        <div className="w-full shrink-0">
          <button
            type="button"
            onClick={onGetStarted}
            className="w-full h-[52px] rounded-full bg-[#7550C8] hover:bg-[#6440B6] text-white dark:bg-[#B9A7F5] dark:hover:bg-[#C8B9F8] dark:text-[#17141F] text-[15px] font-semibold flex items-center justify-center gap-2 shadow-sm rf-press cursor-pointer"
          >
            <span>Get Started &rarr;</span>
          </button>
        </div>
      </main>
    </div>
  );
}
