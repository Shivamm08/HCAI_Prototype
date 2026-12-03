import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cx } from '../cx';
import styles from './Tabs.module.css';

export interface TabItem {
  label: string;
  /** Route for link tabs (renders a NavLink with aria-current="page" when active). */
  to?: string;
  /** Value for button tabs (controlled with `value` / `onChange`). */
  value?: string;
  /** Small count after the label. */
  badge?: ReactNode;
  /** Text for assistive tech that explains the badge ("2 open conflicts"). */
  badgeLabel?: string;
  /** Button tabs: id of the panel the tab controls (aria-controls). */
  controls?: string;
  /** Link tabs: only active on the exact route (default false, so /decide stays active on its sub-pages). */
  end?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  /** Accessible name of the group, e.g. "Trip sections". */
  label: string;
  /** Button tabs: the selected value. */
  value?: string;
  onChange?: (value: string) => void;
  /** md 40px (default) or sm 34px. */
  size?: 'md' | 'sm';
  className?: string;
}

/**
 * Segmented control in the design's style (Chat / Organizer / Plan).
 * With `to` on the items it is a navigation bar of links; otherwise a tablist of buttons.
 */
export function Tabs({ items, label, value, onChange, size = 'md', className }: TabsProps) {
  const isNav = items.some((item) => item.to !== undefined);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const badge = (item: TabItem) =>
    item.badge !== undefined && item.badge !== null && item.badge !== false ? (
      <span className={styles.badge}>
        <span aria-hidden>{item.badge}</span>
        {item.badgeLabel ? <span className="fv-sr-only">{`, ${item.badgeLabel}`}</span> : null}
      </span>
    ) : null;

  if (isNav) {
    return (
      <nav aria-label={label} className={cx(styles.track, styles[size], className)}>
        {items.map((item) => (
          <NavLink key={item.to ?? item.label} to={item.to ?? '.'} end={item.end} className={({ isActive }) => cx(styles.tab, isActive && styles.active)}>
            <span className={styles.text}>{item.label}</span>
            {badge(item)}
          </NavLink>
        ))}
      </nav>
    );
  }

  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = items.length - 1;
    const next =
      event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : -1;
    if (next < 0) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    const nextValue = items[next]?.value;
    if (nextValue !== undefined) onChange?.(nextValue);
  }

  return (
    <div role="tablist" aria-label={label} className={cx(styles.track, styles[size], className)}>
      {items.map((item, index) => {
        const selected = index === selectedIndex;
        return (
          <button
            key={item.value ?? item.label}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={item.controls}
            tabIndex={selected ? 0 : -1}
            className={cx(styles.tab, selected && styles.active)}
            onClick={() => item.value !== undefined && onChange?.(item.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className={styles.text}>{item.label}</span>
            {badge(item)}
          </button>
        );
      })}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the choice, e.g. "Pace". */
  label: string;
  size?: 'md' | 'sm';
  disabled?: boolean;
  className?: string;
}

/** The same look as Tabs, for choosing a value (radio group): Pace, Group / Private, Hard / Soft. */
export function SegmentedControl<T extends string>({ options, value, onChange, label, size = 'md', disabled, className }: SegmentedControlProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1;
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!forward && !backward) return;
    event.preventDefault();
    const next = forward ? (index === last ? 0 : index + 1) : index === 0 ? last : index - 1;
    buttons.current[next]?.focus();
    const option = options[next];
    if (option) onChange(option.value);
  }

  return (
    <div role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className={cx(styles.track, styles[size], className)}>
      {options.map((option, index) => {
        const checked = index === selectedIndex;
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={disabled}
            className={cx(styles.tab, checked && styles.active)}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.icon}
            <span className={styles.text}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
