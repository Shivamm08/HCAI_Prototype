// See SPEC 3.3. "Start from": Blank chat | Import WhatsApp chat (.txt) | Paste messages.
import { useId } from 'react';
import { ClipboardPaste, FileUp, MessageSquarePlus, type LucideIcon } from 'lucide-react';
import { cx } from '../../design/components';
import type { StartMode } from './newTripModel';
import styles from './NewTripPage.module.css';

const MODES: readonly { value: StartMode; title: string; sub: string; icon: LucideIcon }[] = [
  { value: 'blank', title: 'Blank chat', sub: 'Invite friends and start planning together.', icon: MessageSquarePlus },
  { value: 'import', title: 'Import WhatsApp chat (.txt)', sub: 'Bring your group chat; ideas and wishes get sorted.', icon: FileUp },
  { value: 'paste', title: 'Paste messages', sub: 'A few lines copied from any chat.', icon: ClipboardPaste },
];

export function StartModePicker({ value, onChange }: { value: StartMode; onChange: (mode: StartMode) => void }) {
  const id = useId();
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.label}>Start from</legend>
      <div className={styles.modes}>
        {MODES.map(({ value: mode, title, sub, icon: Icon }) => {
          const checked = value === mode;
          return (
            <label key={mode} className={cx(styles.mode, checked && styles.modeChecked)}>
              <input
                type="radio"
                name={`${id}-start`}
                value={mode}
                checked={checked}
                onChange={() => onChange(mode)}
                className={styles.modeRadio}
                aria-labelledby={`${id}-${mode}-title`}
                aria-describedby={`${id}-${mode}`}
              />
              <span className={styles.modeIcon} aria-hidden>
                <Icon />
              </span>
              <span className={styles.modeText}>
                <span id={`${id}-${mode}-title`} className={styles.modeTitle}>
                  {title}
                </span>
                <span id={`${id}-${mode}`} className={styles.modeSub}>
                  {sub}
                </span>
              </span>
              <span className={styles.modeCheck} aria-hidden />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
