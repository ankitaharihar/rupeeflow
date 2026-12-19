import {
  UtensilsCrossed,
  Car,
  ShoppingBag,
  ReceiptText,
  HeartPulse,
  Gamepad2,
  GraduationCap,
  MoreHorizontal,
} from 'lucide-react';
import type { ExpenseCategory } from '../types/expense';

interface CategoryIconProps {
  category: ExpenseCategory;
  className?: string;
}

export function CategoryIcon({ category, className = 'w-5 h-5' }: CategoryIconProps) {
  switch (category) {
    case 'Food':
      return <UtensilsCrossed className={className} />;
    case 'Transport':
      return <Car className={className} />;
    case 'Shopping':
      return <ShoppingBag className={className} />;
    case 'Bills':
      return <ReceiptText className={className} />;
    case 'Health':
      return <HeartPulse className={className} />;
    case 'Fun':
      return <Gamepad2 className={className} />;
    case 'Education':
      return <GraduationCap className={className} />;
    case 'Other':
    default:
      return <MoreHorizontal className={className} />;
  }
}
