// See SPEC 3.3. The "From" and "To" tiles of the design; each opens the phone's own date picker.
import { useId, type KeyboardEvent, type MouseEvent } from 'react';
import { AlertCircle, CalendarDays } from 'lucide-react';
import { formatDate, isIsoDate, parseIsoDate } from '@fairvoyage/shared';
import { cx } from '../../design/components';
import { dateWindowError } from './newTripModel';
import styles from './NewTripPage.module.css';

export interface DateTilesProps {
  from: string;
  to: string;
  onChange: (window: { from: string; to: string }) => void;
  /** Show the error only after the person tried to continue. */
  showError: boolean;
  hint?: string;
}

/** "Aug 14", with the year only when it is not this year. */
function tileValue(iso: string): string {
  if (!isIsoDate(iso)) return iso;
  const date = parseIsoDate(iso);
  const thisYear = new Date().getFullYear();
  return date.getUTCFullYear() === thisYear ? formatDate(iso) : `${formatDate(iso)}, ${date.getUTCFullYear()}`;
}

function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // Not supported or not allowed here; the input still takes typed dates.
  }
}

export function DateTiles({ from, to, onChange, showError, hint }: DateTilesProps) {
  const id = useId();
  const error = showError ? dateWindowError(from, to) : undefined;

  const tile = (field: 'from' | 'to', label: string) => {
    const value = field === 'from' ? from : to;
    const invalid = error?.field === field;
    return (
      <label className={cx(styles.dateTile, invalid && styles.dateTileInvalid)}>
        <span className={styles.dateLabel}>{label}</span>
        <span className={cx(styles.dateValue, !value && styles.datePlaceholder)} aria-hidden>
          {value ? tileValue(value) : 'Add date'}
        </span>
        <CalendarDays className={styles.dateIcon} aria-hidden />
        <input
          type="date"
          className={styles.dateInput}
          value={value}
          min={field === 'to' && from ? from : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          onClick={(event: MouseEvent<HTMLInputElement>) => openPicker(event.currentTarget)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openPicker(event.currentTarget);
            }
          }}
          onChange={(event) => {
            const next = event.target.value;
            if (field === 'from') onChange({ from: next, to: to && next && to < next ? '' : to });
            else onChange({ from, to: next });
          }}
        />
      </label>
    );
  };

  return (
    <div className={styles.field} role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className={styles.label}>
        Dates
      </span>
      <div className={styles.dates}>
        {tile('from', 'From')}
        {tile('to', 'To')}
      </div>
      {error ? (
        <p id={`${id}-error`} className={styles.error} role="alert">
          <AlertCircle aria-hidden />
          {error.message}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
