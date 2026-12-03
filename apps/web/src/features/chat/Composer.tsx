// The chat composer: message field, mic (Web Speech API) and send (SPEC 3.4).
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, Mic, Square } from 'lucide-react';
import { IconButton, cx, useToast } from '../../design/components';
import { useSpeechInput } from './useSpeechInput';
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
  /** Opens the "Voice input isn't supported" sheet. */
  onVoiceUnsupported: () => void;
  sending?: boolean;
}

/** Text field, mic and send. Voice only ever fills the field; people send it themselves. */
export const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer({ onSend, onVoiceUnsupported, sending = false }, ref) {
  const toast = useToast();
  const [text, setText] = useState('');
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const speech = useSpeechInput({ onText: setText, onError: (message) => toast.show({ message }) });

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
    if (speech.listening) speech.stop();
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

  function toggleVoice() {
    if (!speech.supported) {
      onVoiceUnsupported();
      return;
    }
    if (speech.listening) speech.stop();
    else speech.start(text);
  }

  return (
    <form className={styles.composer} onSubmit={submit} aria-label="Write a message">
      {speech.listening ? (
        <p className={styles.listening} role="status">
          <span className={styles.pulse} aria-hidden />
          Listening… your words appear in the message. Nothing is sent until you tap Send.
        </p>
      ) : null}
      <div className={styles.row}>
        <div className={cx(styles.field, speech.listening && styles.fieldListening)}>
          <label htmlFor="chat-composer" className="fv-sr-only">
            Message
          </label>
          <textarea
            id="chat-composer"
            ref={fieldRef}
            className={styles.input}
            placeholder={speech.listening ? 'Listening…' : 'Message'}
            rows={1}
            autoComplete="off"
            maxLength={MAX_MESSAGE_LENGTH}
            value={text}
            onChange={(event) => {
              // Typing takes over from the microphone, so voice never overwrites an edit.
              if (speech.listening) speech.stop();
              setText(event.target.value);
            }}
            onKeyDown={onKeyDown}
          />
          <IconButton
            className={styles.mic}
            label={
              !speech.supported
                ? "Voice input (isn't supported in this browser)"
                : speech.listening
                  ? 'Stop voice input'
                  : 'Voice input: speak, then edit before sending'
            }
            icon={speech.listening ? <Square /> : <Mic />}
            variant={speech.listening ? 'tint' : 'plain'}
            size="sm"
            aria-pressed={speech.supported ? speech.listening : undefined}
            onClick={toggleVoice}
          />
        </div>
        <IconButton type="submit" label="Send" icon={<ArrowUp />} variant="primary" disabled={!canSend || sending} />
      </div>
    </form>
  );
});
