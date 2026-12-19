import { useRef, useState, type PointerEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { CATEGORY_META, type Expense } from '../types/expense';
import { formatINR } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

interface SwipeableExpenseRowProps {
  expense: Expense;
  isDark: boolean;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
  isLast: boolean;
}

const SWIPE_THRESHOLD = 88;
const MAX_SWIPE = 120;

export function SwipeableExpenseRow({
  expense,
  isDark,
  onEdit,
  onDelete,
  isLast,
}: SwipeableExpenseRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const draggingHorizontalRef = useRef<boolean | null>(null);
  const movedRef = useRef(false);

  const meta = CATEGORY_META[expense.category];
  const iconBg = isDark ? meta.darkSoftBg : meta.softBg;
  const iconColor = isDark ? meta.darkTextColor : meta.textColor;

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-delete-btn]')) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    draggingHorizontalRef.current = null;
    movedRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (draggingHorizontalRef.current === null) {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        draggingHorizontalRef.current = Math.abs(dx) > Math.abs(dy);
      } else {
        return;
      }
    }

    if (!draggingHorizontalRef.current) return;

    movedRef.current = true;
    const clamped = Math.max(-MAX_SWIPE, Math.min(0, dx));
    setOffsetX(clamped);
  };

  const finishDrag = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (offsetX <= -SWIPE_THRESHOLD) {
      setOffsetX(0);
      onDelete(expense);
      return;
    }
    setOffsetX(0);
  };

  const handleClick = () => {
    if (movedRef.current) {
      movedRef.current = false;
      return;
    }
    onEdit(expense);
  };

  return (
    <div
      className={`relative overflow-hidden ${
        !isLast ? 'border-b border-slate-100 dark:border-slate-800' : ''
      }`}
    >
      {/* Revealed swipe delete background */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 flex items-center justify-end pr-6 transition-colors ${
          offsetX <= -SWIPE_THRESHOLD
            ? 'bg-red-600 text-white'
            : 'bg-red-500/90 text-white'
        }`}
        style={{ opacity: offsetX < -4 ? 1 : 0 }}
      >
        <div className="flex items-center gap-2 text-sm font-medium">
          <Trash2 className="w-4 h-4" />
          <span>Delete</span>
        </div>
      </div>

      {/* Foreground interactive row */}
      <div
        role="button"
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onEdit(expense);
          } else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            onDelete(expense);
          }
        }}
        className="group relative flex items-center gap-3.5 px-4 py-3.5 min-h-[64px] bg-white dark:bg-[#151D30] hover:bg-slate-50 dark:hover:bg-[#1B253C] active:bg-slate-100 dark:active:bg-[#202C47] cursor-pointer select-none touch-pan-y focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#153E75] dark:focus-visible:ring-blue-400"
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: isDragging ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <div
          className="w-11 h-11 rounded-full flex items-center justify-center shrink-0"
          style={{ backgroundColor: iconBg, color: iconColor }}
        >
          <CategoryIcon category={expense.category} className="w-5 h-5" />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-medium text-slate-900 dark:text-slate-100 truncate">
            {expense.note || expense.category}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {expense.note ? meta.label : 'Tap to add a note or edit'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[15px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatINR(expense.amount)}
          </span>
          <button
            type="button"
            data-delete-btn="true"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(expense);
            }}
            aria-label={`Delete ${expense.note || expense.category} expense`}
            className="hidden sm:flex w-9 h-9 items-center justify-center rounded-full text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 dark:hover:text-red-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
