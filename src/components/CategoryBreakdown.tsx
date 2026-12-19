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
  return (
    <section
      aria-label="Where it went"
      className="rounded-2xl bg-white dark:bg-[#151D30] p-5 shadow-sm border border-slate-200/70 dark:border-slate-800"
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Where it went
        </h2>
        {selectedCategory && (
          <button
            type="button"
            onClick={() => onSelectCategory(null)}
            className="text-xs font-medium text-[#153E75] dark:text-blue-300 hover:underline min-h-[32px] px-2 whitespace-nowrap cursor-pointer"
          >
            Show all
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
          No category spending in this period yet.
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const meta = CATEGORY_META[item.category];
            const isSelected = selectedCategory === item.category;
            const barColor = isDark ? meta.darkColor : meta.color;
            const iconBg = isDark ? meta.darkSoftBg : meta.softBg;
            const iconText = isDark ? meta.darkTextColor : meta.textColor;

            return (
              <button
                key={item.category}
                type="button"
                onClick={() =>
                  onSelectCategory(isSelected ? null : item.category)
                }
                className={`w-full text-left rounded-xl p-2.5 transition-colors cursor-pointer min-h-[56px] ${
                  isSelected
                    ? 'bg-[#E8F0FE] dark:bg-blue-950/60 ring-1 ring-[#153E75]/30 dark:ring-blue-400/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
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
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {meta.label}
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                        {formatINR(item.amount)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 mt-1.5">
                      <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(item.percent > 0 ? 3 : 0, Math.min(100, item.percent))}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                      <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400 w-10 text-right shrink-0">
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
