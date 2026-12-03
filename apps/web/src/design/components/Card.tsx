import { createElement, forwardRef, type HTMLAttributes } from 'react';
import { cx } from '../cx';
import styles from './Card.module.css';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** HTML element to render (default div). Use ul/ol for a list of ListRows. */
  as?: 'div' | 'section' | 'article' | 'aside' | 'ul' | 'ol' | 'li';
  /** Inner padding: none (for ListRow lists), sm 12px, md 16px (default), lg 20px. */
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** Adds a soft shadow (floating cards such as the catch-up card). */
  elevated?: boolean;
  /** Indigo tint background for highlighted cards. */
  tone?: 'default' | 'primary' | 'amber' | 'green';
}

/** White rounded surface (radius 20) that groups related content. */
export const Card = forwardRef<HTMLElement, CardProps>(function Card(
  { as = 'div', padding = 'md', elevated = false, tone = 'default', className, children, ...rest },
  ref,
) {
  return createElement(
    as,
    {
      ref,
      className: cx(styles.card, styles[`pad-${padding}`], styles[`tone-${tone}`], elevated && styles.elevated, className),
      ...rest,
    },
    children,
  );
});
