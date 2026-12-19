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
    <section
      aria-label={title}
      className="rounded-2xl bg-white dark:bg-[#151D30] p-5 shadow-sm border border-slate-200/70 dark:border-slate-800"
    >
      <div className="flex items-center justify-between gap-4 mb-4 min-h-[28px]">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h2>
        {activeDatum ? (
          <div className="text-sm font-medium tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
            <span className="text-slate-500 dark:text-slate-400 mr-1.5">
              {activeDatum.fullLabel}:
            </span>
            <span className="font-semibold text-[#153E75] dark:text-blue-300">
              {formatINR(activeDatum.value)}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            Peak {formatINRCompact(maxValue)}
          </span>
        )}
      </div>

      {maxValue === 0 ? (
        <div className="h-[190px] flex flex-col items-center justify-center text-center rounded-xl bg-slate-50 dark:bg-slate-900/50">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            No spending recorded for this period
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Tap the + button to add an expense
          </p>
        </div>
      ) : (
        <div className="relative">
          {/* Y-axis subtle horizontal guide lines */}
          <div className="flex gap-1.5 sm:gap-2">
            <div className="flex flex-col justify-between h-[168px] text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 text-right shrink-0 w-9 sm:w-11 pt-0.5 pb-0.5">
              <span>{formatINRCompact(yMax)}</span>
              <span>{formatINRCompact(yMax / 2)}</span>
              <span>₹0</span>
            </div>

            <div className="flex-1 min-w-0">
              <div className="relative h-[168px] flex items-end gap-[2px] sm:gap-1.5 border-b border-slate-200 dark:border-slate-700">
                {/* Horizontal gridlines */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-slate-200/80 dark:border-slate-800"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-slate-200/80 dark:border-slate-800"
                />

                {data.map((d) => {
                  const pct = d.value > 0 ? Math.max(4, (d.value / yMax) * 100) : 0;
                  const isActive = activeKey === d.key;
                  const defaultFill = isDark ? '#3B82F6' : '#153E75';
                  const activeFill = isDark ? '#F472B6' : '#C2185B';
                  const barColor = isActive
                    ? activeFill
                    : d.color
                    ? d.color
                    : d.isCurrent
                    ? isDark
                      ? '#60A5FA'
                      : '#1E56A0'
                    : defaultFill;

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
                      className="group relative flex-1 h-full flex items-end justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#153E75] dark:focus-visible:ring-blue-400 rounded-t-sm cursor-pointer min-w-[4px]"
                    >
                      {d.value > 0 ? (
                        <div
                          className="w-full max-w-[34px] rounded-t-md transition-all duration-200"
                          style={{
                            height: `${pct}%`,
                            backgroundColor: barColor,
                            opacity: activeKey && !isActive ? 0.45 : 1,
                          }}
                        />
                      ) : (
                        <div className="w-full max-w-[34px] h-[2px] rounded-full bg-slate-200 dark:bg-slate-800" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* X-axis labels */}
              <div className="flex items-center gap-[2px] sm:gap-1.5 mt-2">
                {data.map((d, idx) => {
                  const shouldShow =
                    barCount <= 15 ||
                    idx === 0 ||
                    idx === barCount - 1 ||
                    (idx + 1) % showEveryNthLabel === 0;
                  const isActive = activeKey === d.key;
                  return (
                    <div
                      key={d.key}
                      className={`flex-1 text-center text-[11px] tabular-nums truncate ${
                        isActive
                          ? 'font-semibold text-[#C2185B] dark:text-pink-400'
                          : d.isCurrent
                          ? 'font-semibold text-slate-800 dark:text-slate-100'
                          : 'text-slate-500 dark:text-slate-400'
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
