import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { cx } from '../cx';
import styles from './IconButton.module.css';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  /** Accessible name, also shown as a tooltip ("Send", "Back to trips"). Required: the button has no visible text. */
  label: string;
  icon: ReactNode;
  /** ghost (no fill, indigo icon; default), tint (indigo tint circle), primary (solid indigo), plain (grey icon). */
  variant?: 'ghost' | 'tint' | 'primary' | 'plain';
  /** sm 36px (hit area still 44px), md 44px (default). */
  size?: 'sm' | 'md';
  /** Shows the label as a tooltip (default true). */
  tooltip?: boolean;
}

/** A round icon-only button with an aria-label. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, variant = 'ghost', size = 'md', tooltip = true, className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={tooltip ? label : undefined}
      className={cx(styles.iconButton, styles[variant], styles[size], className)}
      {...rest}
    >
      {icon}
    </button>
  );
});

export interface IconButtonLinkProps extends Omit<LinkProps, 'children' | 'aria-label'> {
  /** Accessible name and tooltip ("New trip"). */
  label: string;
  icon: ReactNode;
  variant?: IconButtonProps['variant'];
  size?: IconButtonProps['size'];
}

/** The same round icon button, as a router link (for actions that open another screen). */
export const IconButtonLink = forwardRef<HTMLAnchorElement, IconButtonLinkProps>(function IconButtonLink(
  { label, icon, variant = 'ghost', size = 'md', className, ...rest },
  ref,
) {
  return (
    <Link ref={ref} aria-label={label} title={label} className={cx(styles.iconButton, styles[variant], styles[size], className)} {...rest}>
      {icon}
    </Link>
  );
});
