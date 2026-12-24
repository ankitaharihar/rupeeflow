import { useEffect, useState } from 'react';
import { CATEGORY_META, type ExpenseCategory } from '../types/expense';
import { formatINR } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

export interface CategoryTotal {
  category: ExpenseCategory;
  amount: number;
  count: number;
  percent: number;
}

interface CategoryBreakdownProps {
  items: CategoryTotal[];
  selectedCategory: ExpenseCategory | null;
  onSelectCategory: (cat: ExpenseCategory | null) => void;
  isDark: boolean;
}

export function CategoryBreakdown({
  items,
  selectedCategory,
  onSelectCategory,
  isDark,
}: CategoryBreakdownProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const sortedItems = [...items].sort((a, b) => b.amount - a.amount);

  return (
    <section aria-label="Where it went" className="rf-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-base font-semibold text-[var(--rf-text)]">
          Where it went
        </h2>
        {selectedCategory && (
          <button
            type="button"
            onClick={() => onSelectCategory(null)}
            className="text-xs font-medium text-[var(--rf-primary-text)] hover:underline min-h-[32px] px-2 whitespace-nowrap cursor-pointer rf-press"
          >
            Show all
          </button>
        )}
      </div>

      {sortedItems.length === 0 ? (
        <p className="text-sm text-[var(--rf-muted)] py-6 text-center">
          No category spending in this period yet.
        </p>
      ) : (
        <div className="space-y-1.5">
          {sortedItems.map((item) => {
            const meta = CATEGORY_META[item.category];
            const isSelected = selectedCategory === item.category;
            const barColor = isDark ? meta.darkColor : meta.color;
            const iconBg = isDark ? '#242428' : meta.softBg;
            const iconText = isDark ? meta.darkColor : meta.color;
            const barFraction = Math.max(
              item.percent > 0 ? 0.03 : 0,
              Math.min(1, item.percent / 100)
            );

            return (
              <button
                key={item.category}
                type="button"
                onClick={() =>
                  onSelectCategory(isSelected ? null : item.category)
                }
                className={`w-full text-left rounded-2xl p-2.5 rf-press cursor-pointer min-h-[56px] ${
                  isSelected
                    ? 'bg-[var(--rf-primary-soft)] ring-1 ring-[var(--rf-primary)]/40'
                    : 'hover:bg-[var(--rf-raised)]/70'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: iconBg, color: iconText }}
                  >
                    <CategoryIcon category={item.category} className="w-[18px] h-[18px]" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-[var(--rf-text)] truncate">
                        {meta.label}
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-[var(--rf-text)] shrink-0">
                        {formatINR(item.amount)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 mt-1.5">
                      <div className="flex-1 h-2 rounded-full bg-[var(--rf-track)] overflow-hidden">
                        <div
                          className="h-full w-full rounded-full origin-left transition-transform duration-300 ease-out"
                          style={{
                            transform: `scaleX(${ready ? barFraction : 0})`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                      <span className="text-xs font-medium tabular-nums text-[var(--rf-muted)] w-10 text-right shrink-0">
                        {item.percent < 1 && item.percent > 0
                          ? '<1%'
                          : `${Math.round(item.percent)}%`}
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
