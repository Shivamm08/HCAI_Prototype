// "Add idea (+)": paste a link or type a name. The server runs the same extraction as
// for chat messages, so the idea gets a category, a reason and honest details.
import { useRef, useState, type FormEvent } from 'react';
import { Lightbulb } from 'lucide-react';
import { Button, Sheet, TextField } from '../../design/components';
import type { IdeaActions } from './useIdeaActions';
import styles from './IdeasPage.module.css';

const FORM_ID = 'fv-add-idea';

export interface AddIdeaSheetProps {
  open: boolean;
  onClose: () => void;
  /** Called with the new (or already existing) idea's id. */
  onAdded: (ideaId: string) => void;
  actions: IdeaActions;
}

export function AddIdeaSheet({ open, onClose, onAdded, actions }: AddIdeaSheetProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value) {
      setError('Paste a link or type a name.');
      return;
    }
    const result = await actions.add(value);
    if (!result) return;
    setText('');
    onAdded(result.idea.id);
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add an idea"
      description="Paste a link or type a name. FairVoyage sorts it the same way as links shared in the chat."
      icon={<Lightbulb aria-hidden />}
      initialFocusRef={inputRef}
      footer={
        <Button type="submit" form={FORM_ID} block loading={actions.adding}>
          Add idea
        </Button>
      }
    >
      <form id={FORM_ID} className={styles.addForm} onSubmit={(event) => void submit(event)} noValidate>
        <TextField
          ref={inputRef}
          label="Link or name"
          placeholder="https://… or Kiyomizu-dera"
          autoComplete="off"
          enterKeyHint="go"
          maxLength={2000}
          value={text}
          error={error}
          onChange={(event) => {
            setText(event.target.value);
            setError(undefined);
          }}
        />
        <p className={styles.addHint}>The group sees it in the chat too. Nothing is booked, and nothing is filled in that the link or name doesn't say.</p>
      </form>
    </Sheet>
  );
}
