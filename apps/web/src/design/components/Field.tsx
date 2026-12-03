import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { CircleAlert, Search } from 'lucide-react';
import { cx } from '../cx';
import styles from './Field.module.css';

interface FieldFrameProps {
  /** Visible label in the "GROUP NAME" style (also the accessible name). */
  label: string;
  /** Keep the label for assistive tech only. */
  hideLabel?: boolean;
  /** Help text under the control. */
  hint?: ReactNode;
  /** Error text under the control; also sets aria-invalid. */
  error?: string;
  /** Class for the outer wrapper. */
  className?: string;
}

function useFieldIds(id: string | undefined, describedBy: string | undefined, hint: ReactNode, error: string | undefined) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const ids = [describedBy, error ? errorId : undefined, hint ? hintId : undefined].filter(Boolean);
  return { controlId, hintId, errorId, describedBy: ids.length > 0 ? ids.join(' ') : undefined };
}

function FieldFrame({
  controlId,
  hintId,
  errorId,
  label,
  hideLabel,
  hint,
  error,
  className,
  children,
}: FieldFrameProps & { controlId: string; hintId: string; errorId: string; children: ReactNode }) {
  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={controlId} className={hideLabel ? 'fv-sr-only' : styles.label}>
        {label}
      </label>
      {children}
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className={styles.error}>
          <CircleAlert aria-hidden />
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface TextFieldProps extends FieldFrameProps, Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'size'> {
  /** Icon or text inside the field, before the input. */
  leading?: ReactNode;
  /** Icon, text or a small button inside the field, after the input. */
  trailing?: ReactNode;
  inputClassName?: string;
}

/** Labelled text input (white, radius 16, 52px), as in the design's New trip form. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hideLabel, hint, error, className, leading, trailing, inputClassName, id, 'aria-describedby': describedBy, ...rest },
  ref,
) {
  const ids = useFieldIds(id, describedBy, hint, error);
  return (
    <FieldFrame {...ids} label={label} hideLabel={hideLabel} hint={hint} error={error} className={className}>
      <div className={cx(styles.control, error && styles.invalid)}>
        {leading ? <span className={styles.adornment}>{leading}</span> : null}
        <input
          ref={ref}
          id={ids.controlId}
          className={cx(styles.input, inputClassName)}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids.describedBy}
          {...rest}
        />
        {trailing ? <span className={styles.adornment}>{trailing}</span> : null}
      </div>
    </FieldFrame>
  );
});

export interface TextAreaProps extends FieldFrameProps, Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> {
  inputClassName?: string;
}

/** Labelled multi-line input (change requests, pasted messages). */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, hideLabel, hint, error, className, inputClassName, id, rows = 4, 'aria-describedby': describedBy, ...rest },
  ref,
) {
  const ids = useFieldIds(id, describedBy, hint, error);
  return (
    <FieldFrame {...ids} label={label} hideLabel={hideLabel} hint={hint} error={error} className={className}>
      <div className={cx(styles.control, styles.multiline, error && styles.invalid)}>
        <textarea
          ref={ref}
          id={ids.controlId}
          rows={rows}
          className={cx(styles.input, styles.textarea, inputClassName)}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids.describedBy}
          {...rest}
        />
      </div>
    </FieldFrame>
  );
});

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps extends FieldFrameProps, Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> {
  /** Options; or pass <option> children instead. */
  options?: SelectOption[];
  inputClassName?: string;
}

/** Labelled native select (member mapping, "Who books?"). */
export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  { label, hideLabel, hint, error, className, options, inputClassName, id, children, 'aria-describedby': describedBy, ...rest },
  ref,
) {
  const ids = useFieldIds(id, describedBy, hint, error);
  return (
    <FieldFrame {...ids} label={label} hideLabel={hideLabel} hint={hint} error={error} className={className}>
      <div className={cx(styles.control, styles.selectControl, error && styles.invalid)}>
        <select
          ref={ref}
          id={ids.controlId}
          className={cx(styles.input, styles.select, inputClassName)}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids.describedBy}
          {...rest}
        >
          {options
            ? options.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </option>
              ))
            : children}
        </select>
      </div>
    </FieldFrame>
  );
});

export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> {
  /** Accessible label (visually hidden), e.g. "Search trips". */
  label: string;
  className?: string;
}

/** Grey search box with a magnifier, as in the design's chat list. */
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField({ label, className, id, ...rest }, ref) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cx(styles.search, className)}>
      <label htmlFor={inputId} className="fv-sr-only">
        {label}
      </label>
      <Search className={styles.searchIcon} aria-hidden />
      <input ref={ref} id={inputId} type="search" className={styles.searchInput} placeholder={label} {...rest} />
    </div>
  );
});
