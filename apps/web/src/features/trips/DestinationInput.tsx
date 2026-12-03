// See SPEC 3.3. Destinations as chips ("Tokyo ×", "Kyoto ×", "Add city"), which may be left undecided.
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Vote, X } from 'lucide-react';
import { Switch } from '../../design/components';
import { MAX_DESTINATIONS, addPlaces } from './newTripModel';
import styles from './NewTripPage.module.css';

export interface DestinationInputProps {
  destinations: string[];
  onChange: (destinations: string[]) => void;
  undecided: boolean;
  onUndecidedChange: (undecided: boolean) => void;
}

export function DestinationInput({ destinations, onChange, undecided, onUndecidedChange }: DestinationInputProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const full = destinations.length >= MAX_DESTINATIONS;

  function commit(text = draft) {
    if (!text.trim()) return;
    onChange(addPlaces(destinations, text));
    setDraft('');
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Backspace' && draft === '' && destinations.length > 0) {
      event.preventDefault();
      onChange(destinations.slice(0, -1));
    }
  }

  function remove(place: string) {
    onChange(destinations.filter((item) => item !== place));
    inputRef.current?.focus();
  }

  const hint = undecided
    ? destinations.length >= 2
      ? `The group gets a blind vote, “Where should we go?”, between ${destinations.length} places.`
      : 'Add the places you are choosing between. With two or more, the group votes.'
    : 'Press Enter after each place. Not sure yet? Turn on “Still undecided”.';

  return (
    <div className={styles.field} role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className={styles.label}>
        Destinations
      </span>
      {/* Clicking the empty space of the box puts the cursor in the input. */}
      <div className={styles.chipBox} onClick={() => inputRef.current?.focus()}>
        {destinations.map((place) => (
          <span key={place} className={styles.placeChip}>
            {place}
            <button
              type="button"
              className={styles.placeRemove}
              aria-label={`Remove ${place}`}
              onClick={(event) => {
                event.stopPropagation();
                remove(place);
              }}
            >
              <X aria-hidden />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={`${id}-input`}
          className={styles.chipInput}
          value={draft}
          placeholder={full ? 'That is the maximum' : destinations.length > 0 ? 'Add city' : 'Add a city, e.g. Kyoto'}
          disabled={full}
          maxLength={120}
          enterKeyHint="done"
          autoComplete="off"
          aria-label="Add a destination"
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            const value = event.target.value;
            // Pasting "Tokyo, Kyoto" adds both.
            if (/[,;\n]/.test(value)) commit(value);
            else setDraft(value);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => commit()}
        />
      </div>
      <div className={styles.undecided}>
        <span className={styles.undecidedIcon}>
          <Vote aria-hidden />
        </span>
        <label htmlFor={`${id}-undecided`} className={styles.undecidedText}>
          Still undecided
          <span className={styles.undecidedSub}>Let the group vote on where to go</span>
        </label>
        <Switch id={`${id}-undecided`} label="Still undecided" checked={undecided} onChange={onUndecidedChange} describedBy={`${id}-hint`} />
      </div>
      <p id={`${id}-hint`} className={styles.hint} aria-live="polite">
        {hint}
      </p>
    </div>
  );
}
