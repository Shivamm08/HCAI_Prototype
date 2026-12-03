import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Link, type LinkProps } from 'react-router-dom';
import { cx } from '../cx';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'amber';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonLookProps {
  /** primary (indigo), secondary (indigo tint), ghost (text only), danger (rose), amber (tint, e.g. "Keep flagged"). */
  variant?: ButtonVariant;
  /** sm 36px, md 44px (default), lg 56px with radius 18 (main screen actions). */
  size?: ButtonSize;
  /** Full width. */
  block?: boolean;
  /** Icon before the label, e.g. <Flag />. */
  icon?: ReactNode;
  /** Icon after the label, e.g. <ChevronRight />. */
  iconAfter?: ReactNode;
}

/** Class names for something that should look like a button (also used by ButtonLink). */
export function buttonClass({ variant = 'primary', size = 'md', block }: ButtonLookProps, className?: string): string {
  return cx(styles.button, styles[variant], styles[size], block && styles.block, className);
}

export interface ButtonProps extends ButtonLookProps, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** The visible label (every button has one; icon-only buttons use IconButton). */
  children: ReactNode;
  /** Shows a spinner, sets aria-busy and blocks clicks. */
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, block, icon, iconAfter, loading = false, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClass({ variant, size, block }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <LoaderCircle className={styles.spinner} aria-hidden /> : icon}
      <span className={styles.label}>{children}</span>
      {iconAfter}
    </button>
  );
});

export interface ButtonLinkProps extends ButtonLookProps, Omit<LinkProps, 'children'> {
  children: ReactNode;
}

/** A router link that looks like a Button ("Draft plan v1", "Work it out together"). */
export const ButtonLink = forwardRef<HTMLAnchorElement, ButtonLinkProps>(function ButtonLink(
  { variant, size, block, icon, iconAfter, className, children, ...rest },
  ref,
) {
  return (
    <Link ref={ref} className={buttonClass({ variant, size, block }, className)} {...rest}>
      {icon}
      <span className={styles.label}>{children}</span>
      {iconAfter}
    </Link>
  );
});
