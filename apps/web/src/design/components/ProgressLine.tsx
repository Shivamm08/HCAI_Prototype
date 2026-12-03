import { STAGE_STEPS, stageStepIndex, type Stage } from '@fairvoyage/shared';
import { cx } from '../cx';
import styles from './ProgressLine.module.css';

export interface ProgressLineProps {
  /** trip.stage; "voting" counts as the Planning step. */
  stage: Stage;
  /** Hide the step names (only the thin line). */
  compact?: boolean;
  className?: string;
}

/** Thin 4-step line under the trip tabs: Gathering → Sorting out → Planning → Agreed. */
export function ProgressLine({ stage, compact = false, className }: ProgressLineProps) {
  const current = stageStepIndex(stage);
  const allDone = stage === 'agreed';
  return (
    <ol className={cx(styles.line, compact && styles.compact, className)} aria-label="Trip progress">
      {STAGE_STEPS.map((step, index) => {
        const state = allDone || index < current ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li key={step.stage} className={cx(styles.step, styles[state])} aria-current={state === 'current' ? 'step' : undefined}>
            <span className={styles.bar} aria-hidden />
            <span className={compact ? 'fv-sr-only' : styles.name}>
              {step.label}
              <span className="fv-sr-only">{state === 'done' ? ' (done)' : state === 'current' ? ' (current step)' : ' (to come)'}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
