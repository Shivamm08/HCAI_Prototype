import { Check } from 'lucide-react';
import { cx } from '../cx';
import styles from './Switch.module.css';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name; usually the same text as the row title next to it. */
  label: string;
  /** id of an element that describes the setting (aria-describedby). */
  describedBy?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/** On/off toggle in the design's green (profile and data permissions). */
export function Switch({ checked, onChange, label, describedBy, disabled, id, className }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(styles.switch, checked && styles.on, className)}
    >
      <span className={styles.knob}>{checked ? <Check className={styles.check} aria-hidden /> : null}</span>
    </button>
  );
}
