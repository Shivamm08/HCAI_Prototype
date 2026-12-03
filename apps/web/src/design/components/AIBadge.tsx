import { createContext, useContext } from 'react';
import { Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cx } from '../cx';
import styles from './AIBadge.module.css';

/** Opens the "How FairVoyage's AI works" sheet. The app shell provides it (shell/AboutAI.tsx). */
const AboutAIOpenerContext = createContext<(() => void) | null>(null);
export const AboutAIOpenerProvider = AboutAIOpenerContext.Provider;

/** Returns a function that opens the About AI sheet, or null outside the app shell. */
export function useAboutAIOpener(): (() => void) | null {
  return useContext(AboutAIOpenerContext);
}

export interface AIBadgeProps {
  /** Visible text (default "AI"). */
  label?: string;
  /**
   * true (default): a button that opens About AI as a sheet (or links to /about-ai).
   * false: a plain label, for use inside other buttons or links.
   */
  interactive?: boolean;
  size?: 'sm' | 'md';
  /** Custom click handler instead of opening About AI. */
  onClick?: () => void;
  className?: string;
}

/** Sparkle plus "AI" on everything the AI made (SPEC principle 3). Tapping it explains the AI. */
export function AIBadge({ label = 'AI', interactive = true, size = 'sm', onClick, className }: AIBadgeProps) {
  const openAboutAI = useAboutAIOpener();
  const classes = cx(styles.badge, styles[size], interactive && styles.interactive, className);
  const content = (
    <>
      <Sparkles className={styles.icon} aria-hidden />
      <span>{label}</span>
    </>
  );

  if (!interactive) {
    return (
      <span className={classes} title="Made by FairVoyage's AI">
        {content}
      </span>
    );
  }
  const accessibleName = `${label}: how FairVoyage's AI works`;
  const handler = onClick ?? openAboutAI;
  if (!handler) {
    return (
      <Link to="/about-ai" className={classes} aria-label={accessibleName} title="How FairVoyage's AI works">
        {content}
      </Link>
    );
  }
  return (
    <button type="button" className={classes} onClick={handler} aria-label={accessibleName} title="How FairVoyage's AI works">
      {content}
    </button>
  );
}
