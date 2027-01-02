import { useEffect, useRef, useState, type PointerEvent } from 'react';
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
const COLLAPSE_DURATION_MS = 200;

export function SwipeableExpenseRow({
  expense,
  isDark,
  onEdit,
  onDelete,
  isLast,
}: SwipeableExpenseRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [collapsing, setCollapsing] = useState(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const draggingHorizontalRef = useRef<boolean | null>(null);
  const movedRef = useRef(false);
  const deleteTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const meta = CATEGORY_META[expense.category];
  const iconBg = isDark ? '#242428' : meta.softBg;
  const iconColor = isDark ? meta.darkColor : meta.color;

  const triggerDelete = () => {
    if (collapsing) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onDelete(expense);
      return;
    }

    setCollapsing(true);
    deleteTimerRef.current = window.setTimeout(() => {
      onDelete(expense);
      resetTimerRef.current = window.setTimeout(() => {
        setCollapsing(false);
        setOffsetX(0);
      }, 900);
    }, COLLAPSE_DURATION_MS);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (collapsing) return;
    if ((e.target as HTMLElement).closest('button[data-delete-btn]')) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    draggingHorizontalRef.current = null;
    movedRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging || collapsing) return;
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
      triggerDelete();
      return;
    }
    setOffsetX(0);
  };

  const handleClick = () => {
    if (collapsing) return;
    if (movedRef.current) {
      movedRef.current = false;
      return;
    }
    onEdit(expense);
  };

  return (
    <div
      data-swipe-row="true"
      className="grid"
      style={{
        gridTemplateRows: collapsing ? '0fr' : '1fr',
        opacity: collapsing ? 0 : 1,
        transition: `grid-template-rows ${COLLAPSE_DURATION_MS}ms ease-out, opacity 180ms ease-out`,
      }}
    >
      <div
        className={`relative overflow-hidden min-h-0 ${
          !isLast && !collapsing ? 'border-b border-[var(--rf-border)]' : ''
        }`}
      >
        {/* Revealed calm swipe delete background */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-end pr-6 transition-opacity duration-150 ease-out ${
            offsetX <= -SWIPE_THRESHOLD
              ? 'bg-[var(--rf-danger-btn)] text-[var(--rf-danger-btn-ink)]'
              : 'bg-[var(--rf-danger-soft)] text-[var(--rf-danger-text)]'
          }`}
          style={{ opacity: offsetX < -4 || collapsing ? 1 : 0 }}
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
              triggerDelete();
            }
          }}
          className="group relative flex items-center gap-3.5 px-4 py-3.5 min-h-[64px] bg-[var(--rf-surface)] hover:bg-[var(--rf-raised)]/65 active:bg-[var(--rf-raised)] cursor-pointer select-none touch-pan-y focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--rf-primary)]"
          style={{
            transform: collapsing ? 'translateX(-100%)' : `translateX(${offsetX}px)`,
            transition: isDragging
              ? 'none'
              : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease-out',
          }}
        >
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: iconBg, color: iconColor }}
          >
            <CategoryIcon category={expense.category} className="w-[18px] h-[18px]" />
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-[var(--rf-text)] truncate">
              {expense.note || meta.label}
            </p>
            <p className="text-xs text-[var(--rf-muted)] truncate mt-0.5">
              {expense.note ? meta.label : 'No note added'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-sm font-semibold tabular-nums text-[var(--rf-text)]">
              {formatINR(expense.amount)}
            </span>
            <button
              type="button"
              data-delete-btn="true"
              onClick={(e) => {
                e.stopPropagation();
                triggerDelete();
              }}
              aria-label={`Delete ${expense.note || meta.label} expense`}
              className="hidden sm:flex w-8 h-8 items-center justify-center rounded-lg text-[var(--rf-muted)] hover:text-[var(--rf-danger-text)] hover:bg-[var(--rf-danger-soft)] opacity-0 group-hover:opacity-100 focus:opacity-100 rf-press cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
