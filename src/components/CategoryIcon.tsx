import type { CSSProperties } from 'react';
import {
  UtensilsCrossed,
  Car,
  ShoppingBag,
  ReceiptText,
  HeartPulse,
  Gamepad2,
  GraduationCap,
  Landmark,
  MoreHorizontal,
} from 'lucide-react';
import type { ExpenseCategory } from '../types/expense';

interface CategoryIconProps {
  category: ExpenseCategory;
  className?: string;
  style?: CSSProperties;
}

export function CategoryIcon({ category, className = 'w-5 h-5', style }: CategoryIconProps) {
  switch (category) {
    case 'Food':
      return <UtensilsCrossed className={className} style={style} />;
    case 'Transport':
      return <Car className={className} style={style} />;
    case 'Shopping':
      return <ShoppingBag className={className} style={style} />;
    case 'Bills':
      return <ReceiptText className={className} style={style} />;
    case 'Health':
      return <HeartPulse className={className} style={style} />;
    case 'Fun':
      return <Gamepad2 className={className} style={style} />;
    case 'Education':
      return <GraduationCap className={className} style={style} />;
    case 'Loan':
      return <Landmark className={className} style={style} />;
    case 'Other':
    default:
      return <MoreHorizontal className={className} style={style} />;
  }
}
