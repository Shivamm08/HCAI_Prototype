// The chat composer: auto-growing message field and send button.
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp } from 'lucide-react';
import { IconButton } from '../../design/components';
import styles from './Composer.module.css';

export const MAX_MESSAGE_LENGTH = 4000;
const MAX_FIELD_HEIGHT = 132;

export interface ComposerHandle {
  focus: () => void;
  /** Puts text back into the field (after a failed send). */
  restore: (text: string) => void;
}

export interface ComposerProps {
  /** Called with the trimmed text; the field is cleared right away (use restore() if sending fails). */
  onSend: (text: string) => void;
  sending?: boolean;
}

export const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer({ onSend, sending = false }, ref) {
  const [text, setText] = useState('');
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => ({
    focus: () => fieldRef.current?.focus(),
    restore: (value: string) => setText((current) => (current.trim() ? current : value)),
  }));

  // Grow with the text, up to about five lines.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, MAX_FIELD_HEIGHT)}px`;
  }, [text]);

  const value = text.trim();
  const canSend = value !== '' && value.length <= MAX_MESSAGE_LENGTH;

  function send() {
    if (!canSend) return;
    onSend(value);
    setText('');
    fieldRef.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter starts a new line (not while an input method is composing).
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }

  return (
    <form className={styles.composer} onSubmit={submit} aria-label="Write a message">
      <div className={styles.row}>
        <div className={styles.field}>
          <label htmlFor="chat-composer" className="fv-sr-only">
            Message
          </label>
          <textarea
            id="chat-composer"
            ref={fieldRef}
            className={styles.input}
            placeholder="Message"
            rows={1}
            autoComplete="off"
            maxLength={MAX_MESSAGE_LENGTH}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        <IconButton type="submit" label="Send" icon={<ArrowUp />} variant="primary" disabled={!canSend || sending} />
      </div>
    </form>
  );
});
