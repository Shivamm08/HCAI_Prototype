// See SPEC 3.3. "Members": you, the seeded contacts to tap in or out, and "Add name" for anyone new.
import { useId, useRef, useState, type FormEvent } from 'react';
import { Check, Plus } from 'lucide-react';
import { initialOf, type Member, type MemberId } from '@fairvoyage/shared';
import { Avatar, Button, Sheet, TextField, cx } from '../../design/components';
import { MAX_NEW_NAME_LENGTH } from './newTripModel';
import styles from './NewTripPage.module.css';

export interface MemberPickerProps {
  me: Member | undefined;
  contacts: Member[];
  invited: MemberId[];
  newNames: string[];
  onInvitedChange: (invited: MemberId[]) => void;
  onNewNamesChange: (names: string[]) => void;
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export function MemberPicker({ me, contacts, invited, newNames, onInvitedChange, onNewNamesChange }: MemberPickerProps) {
  const id = useId();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | undefined>();
  const inputRef = useRef<HTMLInputElement>(null);
  const count = 1 + invited.length + newNames.length;

  function toggle(memberId: MemberId) {
    onInvitedChange(invited.includes(memberId) ? invited.filter((item) => item !== memberId) : [...invited, memberId]);
  }

  function closeSheet() {
    setAdding(false);
    setDraft('');
    setError(undefined);
  }

  function addName(event: FormEvent) {
    event.preventDefault();
    // The sheet is portalled, but React still bubbles its submit to the trip form around this picker.
    event.stopPropagation();
    const name = draft.trim().replace(/\s+/g, ' ');
    if (!name) {
      setError('Type a name first.');
      inputRef.current?.focus();
      return;
    }
    if (me && sameName(me.name, name)) {
      setError(`${me.name} is you, and you are already in.`);
      return;
    }
    // A contact with that name is selected instead of creating a second one.
    const contact = contacts.find((member) => sameName(member.name, name));
    if (contact) {
      if (!invited.includes(contact.id)) onInvitedChange([...invited, contact.id]);
    } else if (!newNames.some((existing) => sameName(existing, name))) {
      onNewNamesChange([...newNames, name]);
    }
    closeSheet();
  }

  return (
    <div className={styles.field} role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-count`}>
      <span id={`${id}-label`} className={styles.label}>
        Members
      </span>
      <div className={styles.memberBox}>
        {me ? (
          <span className={styles.person}>
            <span className={styles.personAvatar}>
              <Avatar member={me} size={40} decorative />
            </span>
            <span className={styles.personName}>You</span>
          </span>
        ) : null}
        {contacts.map((member) => {
          const on = invited.includes(member.id);
          return (
            <button key={member.id} type="button" className={cx(styles.person, styles.personToggle, !on && styles.personOff)} aria-pressed={on} onClick={() => toggle(member.id)}>
              <span className={styles.personAvatar}>
                <Avatar member={member} size={40} decorative />
                <span className={cx(styles.personBadge, on && styles.personBadgeOn)} aria-hidden>
                  {on ? <Check /> : <Plus />}
                </span>
              </span>
              <span className={styles.personName}>{member.name}</span>
            </button>
          );
        })}
        {newNames.map((name, index) => (
          <button
            key={name}
            type="button"
            className={cx(styles.person, styles.personToggle)}
            aria-pressed
            aria-label={`${name} (new member). Tap to remove.`}
            onClick={() => onNewNamesChange(newNames.filter((item) => item !== name))}
          >
            <span className={styles.personAvatar}>
              <Avatar member={{ name, initial: initialOf(name), color: index % 2 === 0 ? 'teal' : 'violet' }} size={40} decorative />
              <span className={cx(styles.personBadge, styles.personBadgeOn)} aria-hidden>
                <Check />
              </span>
            </span>
            <span className={styles.personName}>{name}</span>
          </button>
        ))}
        <button type="button" className={cx(styles.person, styles.personToggle)} onClick={() => setAdding(true)}>
          <span className={styles.addCircle} aria-hidden>
            <Plus />
          </span>
          <span className={styles.personName}>Add name</span>
        </button>
      </div>
      <p id={`${id}-count`} className={styles.hint}>
        {count === 1 ? 'Just you so far. Tap people to add them.' : `${count} people in this trip, you included.`}
      </p>

      <Sheet
        open={adding}
        onClose={closeSheet}
        title="Add someone"
        description="They join the trip as a new member. They can be matched to their FairVoyage profile later."
        initialFocusRef={inputRef}
        footer={
          <Button size="lg" block type="submit" form={`${id}-add`}>
            Add to trip
          </Button>
        }
      >
        <form id={`${id}-add`} onSubmit={addName} noValidate>
          <TextField
            ref={inputRef}
            className={styles.sheetField}
            label="Name"
            placeholder="e.g. Priya"
            value={draft}
            maxLength={MAX_NEW_NAME_LENGTH}
            autoComplete="off"
            error={error}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(undefined);
            }}
          />
        </form>
      </Sheet>
    </div>
  );
}
