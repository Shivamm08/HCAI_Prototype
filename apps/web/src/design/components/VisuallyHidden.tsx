import type { ReactNode } from 'react';

/** Text for screen readers only (the global .fv-sr-only class as a component). */
export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="fv-sr-only">{children}</span>;
}
