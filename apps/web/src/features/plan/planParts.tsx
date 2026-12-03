// Small presentational pieces shared by the plan screens.
import type { CSSProperties } from 'react';
import { MEMBER_COLORS, PLAN_ITEM_KIND_INFO, dayOfMonth, weekdayShort, type MemberColor, type PlanItemKind } from '@fairvoyage/shared';
import { NamedIcon, cx } from '../../design/components';
import styles from './Plan.module.css';

/** "MON / 14" block used in itinerary rows and the diff. */
export function DayBlock({ date, className }: { date: string; className?: string }) {
  return (
    <span className={cx(styles.dayBlock, className)}>
      <span className={styles.dow}>{weekdayShort(date)}</span>
      <span className={styles.dom}>{dayOfMonth(date)}</span>
    </span>
  );
}

/** City name with a coloured dot (the dot is decorative; the name carries the meaning). */
export function CityLabel({ city, color }: { city: string; color?: MemberColor }) {
  const style = color ? ({ '--city-dot': MEMBER_COLORS[color].ink } as CSSProperties) : undefined;
  return (
    <span className={styles.city} style={style}>
      <span className={styles.cityDot} aria-hidden />
      {city}
    </span>
  );
}

/** Kind icon on a tinted tile (Transit, Stay, Food, Sight, Activity, Free time). */
export function KindTile({ kind }: { kind: PlanItemKind }) {
  return (
    <span className={cx(styles.kindTile, styles[`kind-${kind}`])} aria-hidden>
      <NamedIcon name={PLAN_ITEM_KIND_INFO[kind].icon} />
    </span>
  );
}
