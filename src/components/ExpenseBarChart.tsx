import { useState } from 'react';
import type { PeriodTab } from '../types/expense';
import { formatINR, formatINRCompact } from '../utils/format';

export interface ChartDatum {
  key: string;
  label: string;
  fullLabel: string;
  value: number;
  color?: string;
  isCurrent?: boolean;
}

interface ExpenseBarChartProps {
  period: PeriodTab;
  data: ChartDatum[];
  isDark: boolean;
}

export function ExpenseBarChart({ period, data, isDark }: ExpenseBarChartProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const maxValue = Math.max(...data.map((d) => d.value), 0);
  const yMax = maxValue > 0 ? Math.ceil((maxValue * 1.15) / 100) * 100 : 1000;
  const activeDatum = data.find((d) => d.key === activeKey) ?? null;

  const title =
    period === 'Year'
      ? 'Monthly spending'
      : period === 'Today'
      ? 'Today by category'
      : 'Daily spending';

  const barCount = data.length;
  const showEveryNthLabel = barCount > 15 ? 5 : 1;

  return (
    <section aria-label={title} data-no-tab-swipe="true" className="rf-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-4 mb-4 min-h-[28px]">
        <h2 className="text-base font-semibold text-[var(--rf-text)]">
          {title}
        </h2>
        {activeDatum ? (
          <div className="text-sm font-medium tabular-nums text-[var(--rf-text)] whitespace-nowrap">
            <span className="text-[var(--rf-muted)] mr-1.5">
              {activeDatum.fullLabel}:
            </span>
            <span className="font-semibold text-[var(--rf-primary-text)]">
              {formatINR(activeDatum.value)}
            </span>
          </div>
        ) : (
          <span className="text-xs font-medium text-[#3F3A4D] dark:text-[var(--rf-muted)] tabular-nums whitespace-nowrap">
            Peak {formatINRCompact(maxValue)}
          </span>
        )}
      </div>

      {maxValue === 0 ? (
        <div className="h-[188px] flex flex-col items-center justify-center text-center rounded-2xl bg-[var(--rf-raised)]">
          <p className="text-sm font-medium text-[var(--rf-text)]">
            No spending recorded for this period
          </p>
          <p className="text-xs text-[var(--rf-muted)] mt-1">
            Tap the + button to add an expense
          </p>
        </div>
      ) : (
        <div className="relative">
          <div className="flex gap-2">
            <div className="flex flex-col justify-between h-[176px] text-xs tabular-nums text-[#3F3A4D] dark:text-[var(--rf-muted)] text-right shrink-0 w-10 sm:w-12 pt-0.5 pb-0.5">
              <span>{formatINRCompact(yMax)}</span>
              <span>{formatINRCompact(yMax / 2)}</span>
              <span>₹0</span>
            </div>

            <div className="flex-1 min-w-0">
              <div className="relative h-[176px] flex items-end gap-[3px] sm:gap-1.5 border-b border-[var(--rf-border)]">
                {/* Light horizontal grid lines */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[var(--rf-border)]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--rf-border)]"
                />

                {data.map((d) => {
                  const pct = d.value > 0 ? Math.max(5, (d.value / yMax) * 100) : 0;
                  const isActive = activeKey === d.key;
                  const isPeak = maxValue > 0 && d.value === maxValue;
                  const isHighlighted = !d.color && (d.isCurrent || isPeak || isActive);

                  const barBackground = d.color
                    ? d.color
                    : isHighlighted
                    ? isDark
                      ? '#B9A7F5'
                      : '#7550C8'
                    : isDark
                    ? '#F3EFE3'
                    : '#A98AE8';

                  return (
                    <button
                      key={d.key}
                      type="button"
                      onMouseEnter={() => setActiveKey(d.key)}
                      onMouseLeave={() => setActiveKey(null)}
                      onFocus={() => setActiveKey(d.key)}
                      onBlur={() => setActiveKey(null)}
                      onClick={() => setActiveKey((prev) => (prev === d.key ? null : d.key))}
                      aria-label={`${d.fullLabel}: ${formatINR(d.value)}`}
                      className="group relative flex-1 h-full flex items-end justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rf-primary)] rounded-t-md cursor-pointer min-w-[4px]"
                    >
                      {d.value > 0 ? (
                        <div
                          className="w-full max-w-[30px] rounded-t-lg animate-bar-y transition-opacity duration-150 ease-out"
                          style={{
                            height: `${pct}%`,
                            background: barBackground,
                            opacity: activeKey && !isActive ? 0.38 : 1,
                          }}
                        />
                      ) : (
                        <div className="w-full max-w-[30px] h-[2px] rounded-full bg-[var(--rf-border)]" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* X-axis labels */}
              <div className="flex items-center gap-[3px] sm:gap-1.5 mt-2">
                {data.map((d, idx) => {
                  const shouldShow =
                    barCount <= 15 ||
                    idx === 0 ||
                    idx === barCount - 1 ||
                    (idx + 1) % showEveryNthLabel === 0;
                  const isActive = activeKey === d.key;
                  const isPeak = maxValue > 0 && d.value === maxValue;
                  return (
                    <div
                      key={d.key}
                      className={`flex-1 text-center text-xs tabular-nums truncate ${
                        isActive || d.isCurrent || isPeak
                          ? 'font-semibold text-[var(--rf-primary-text)]'
                          : 'text-[#3F3A4D] dark:text-[var(--rf-muted)]'
                      }`}
                    >
                      {shouldShow ? d.label : ''}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
