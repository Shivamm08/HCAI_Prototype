import {
  BadgeCheck,
  Ban,
  BedDouble,
  CalendarDays,
  Check,
  CircleDashed,
  CircleHelp,
  Coffee,
  Contrast,
  Gauge,
  Heart,
  Landmark,
  MapPin,
  Quote,
  Salad,
  Shapes,
  Star,
  Ticket,
  TrainFront,
  UtensilsCrossed,
  Wallet,
  X,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react';

/**
 * The icon names used in @fairvoyage/shared constants (IDEA_CATEGORY_INFO, WISH_TYPE_INFO,
 * CERTAINTY_INFO, FIT_INFO, PLAN_ITEM_KIND_INFO), mapped to lucide components.
 * Listing them explicitly keeps the bundle small (no import of every icon).
 */
export const SHARED_ICONS: Record<string, LucideIcon> = {
  BadgeCheck,
  Ban,
  BedDouble,
  CalendarDays,
  Check,
  CircleDashed,
  CircleHelp,
  Coffee,
  Contrast,
  Gauge,
  Heart,
  Landmark,
  MapPin,
  Quote,
  Salad,
  Shapes,
  Star,
  Ticket,
  TrainFront,
  UtensilsCrossed,
  Wallet,
  X,
};

/** The lucide component for a shared icon name (falls back to a neutral shape). */
export function iconFor(name: string): LucideIcon {
  return SHARED_ICONS[name] ?? Shapes;
}

export interface NamedIconProps extends LucideProps {
  /** An icon name from the shared constants, for example IDEA_CATEGORY_INFO.stay.icon. */
  name: string;
}

/** Renders a shared icon by name: <NamedIcon name={IDEA_CATEGORY_INFO.food.icon} size={18} />. */
export function NamedIcon({ name, ...props }: NamedIconProps) {
  const Icon = iconFor(name);
  return <Icon {...props} />;
}
