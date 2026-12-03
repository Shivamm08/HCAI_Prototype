import type { MouseEventHandler, ReactNode } from 'react';
import { EyeOff, Sparkles } from 'lucide-react';
import { cx } from '../cx';
import styles from './Chip.module.css';

export type ChipVariant = 'neutral' | 'primary' | 'amber' | 'green' | 'rose' | 'dashed' | 'private';

export interface ChipProps {
  /**
   * neutral (grey), primary (indigo tint), amber (hard limit), green (fits / done),
   * rose (doesn't fit / warning), dashed (suggested, waiting for confirmation),
   * private (eye-slash, "1 private limit").
   */
  variant?: ChipVariant;
  /** sm 24px (list meta), md 28px (default; wishes, AI chips), lg 40px (selectable options). */
  size?: 'sm' | 'md' | 'lg';
  /** Leading icon element. `private` shows an eye-slash and `ai` a sparkle unless you pass one. */
  icon?: ReactNode;
  /** Marks AI-captured content with the sparkle icon (SPEC principle 3). */
  ai?: boolean;
  /** Content after the label, e.g. a tiny "Confirm?" or a count. */
  trailing?: ReactNode;
  /** Makes the chip a button. */
  onClick?: MouseEventHandler<HTMLButtonElement>;
  /** Makes the chip a toggle button (aria-pressed). Pressed chips are solid indigo. */
  pressed?: boolean;
  disabled?: boolean;
  /** Tooltip, e.g. "Hard limit". */
  title?: string;
  /** Accessible name when the visible text is not enough ("Alex: $150/night max, hard limit"). */
  'aria-label'?: string;
  className?: string;
  children: ReactNode;
}

/** Small rounded label used for wishes, statuses, filters and AI captures. */
export function Chip({
  variant = 'neutral',
  size = 'md',
  icon,
  ai = false,
  trailing,
  onClick,
  pressed,
  disabled,
  title,
  className,
  children,
  'aria-label': ariaLabel,
}: ChipProps) {
  const leading = icon ?? (variant === 'private' ? <EyeOff aria-hidden /> : ai ? <Sparkles aria-hidden /> : null);
  const interactive = onClick !== undefined || pressed !== undefined;
  const classes = cx(
    styles.chip,
    styles[size],
    pressed ? styles.pressed : styles[variant],
    interactive && styles.interactive,
    className,
  );
  const content = (
    <>
      {leading ? <span className={styles.icon}>{leading}</span> : null}
      <span className={styles.text}>{children}</span>
      {trailing ? <span className={styles.trailing}>{trailing}</span> : null}
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        aria-pressed={pressed}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
      >
        {content}
      </button>
    );
  }
  // A plain span cannot carry aria-label, so a longer description is read from hidden text instead.
  return (
    <span className={classes} title={title}>
      {ariaLabel ? (
        <>
          <span className="fv-sr-only">{ariaLabel}</span>
          <span className={styles.visual} aria-hidden>
            {content}
          </span>
        </>
      ) : (
        content
      )}
    </span>
  );
}
