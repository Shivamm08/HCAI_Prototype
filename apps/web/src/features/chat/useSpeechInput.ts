// Voice input for the chat composer with the browser's Web Speech API.
// Spoken words become editable text in the message field: nothing is sent
// automatically and no audio is kept by FairVoyage (SPEC 3.4).
import { useCallback, useEffect, useRef, useState } from 'react';

// Minimal typings: TypeScript's DOM library does not describe SpeechRecognition.
interface SpeechAlternative {
  transcript: string;
}
interface SpeechResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechAlternative;
}
interface SpeechResultEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: SpeechResult };
}
interface SpeechErrorEvent {
  readonly error: string;
}
interface SpeechRecognizer {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognizerConstructor = new () => SpeechRecognizer;

function recognizerConstructor(): SpeechRecognizerConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  const scope = window as unknown as { SpeechRecognition?: SpeechRecognizerConstructor; webkitSpeechRecognition?: SpeechRecognizerConstructor };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

/** True when this browser offers speech recognition (Chrome, Edge, Safari). */
export function isSpeechInputSupported(): boolean {
  return recognizerConstructor() !== undefined;
}

/** Plain-language messages for the recognizer's error codes. */
function errorMessage(code: string): string | undefined {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access is blocked. Allow it in the browser to use voice input, or type instead.';
    case 'no-speech':
      return "Didn't catch that. Tap the mic and try again.";
    case 'audio-capture':
      return 'No microphone was found. Type instead.';
    case 'network':
      return "Voice input needs the browser's speech service, which isn't reachable right now. Type instead.";
    case 'aborted':
      return undefined;
    default:
      return "Voice input stopped. Type instead, or try again.";
  }
}

/** Joins the text that was already in the field with what was said. */
function joinText(before: string, spoken: string): string {
  // Recognizers put their own spaces between pieces; keep single spaces only.
  const said = spoken.replace(/\s+/g, ' ').trim();
  if (!said) return before;
  if (!before.trim()) return said.charAt(0).toUpperCase() + said.slice(1);
  return `${before.replace(/\s+$/, '')} ${said}`;
}

export interface SpeechInputOptions {
  /** Receives the field's full text while the person speaks (interim words included). */
  onText: (text: string) => void;
  /** Problems the person should hear about (blocked microphone, nothing heard). */
  onError?: (message: string) => void;
  lang?: string;
}

export interface SpeechInput {
  supported: boolean;
  listening: boolean;
  /** Starts listening; spoken words are appended to `currentText`. */
  start: (currentText: string) => void;
  /** Stops listening and keeps the words heard so far. */
  stop: () => void;
}

export function useSpeechInput({ onText, onError, lang }: SpeechInputOptions): SpeechInput {
  const [supported] = useState(isSpeechInputSupported);
  const [listening, setListening] = useState(false);
  const recognizerRef = useRef<SpeechRecognizer | null>(null);
  const callbacks = useRef({ onText, onError });

  useEffect(() => {
    callbacks.current = { onText, onError };
  });

  const stop = useCallback(() => {
    recognizerRef.current?.stop();
  }, []);

  const start = useCallback(
    (currentText: string) => {
      const Recognizer = recognizerConstructor();
      if (!Recognizer || recognizerRef.current) return;
      const recognizer = new Recognizer();
      recognizer.lang = lang ?? (navigator.language || 'en-US');
      recognizer.interimResults = true;
      recognizer.continuous = true;
      recognizer.maxAlternatives = 1;

      let finalText = '';
      recognizer.onresult = (event) => {
        let interim = '';
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const transcript = result?.[0]?.transcript ?? '';
          if (result?.isFinal) finalText += ` ${transcript}`;
          else interim += ` ${transcript}`;
        }
        callbacks.current.onText(joinText(currentText, `${finalText} ${interim}`));
      };
      recognizer.onerror = (event) => {
        const message = errorMessage(event.error);
        if (message) callbacks.current.onError?.(message);
      };
      recognizer.onend = () => {
        recognizerRef.current = null;
        setListening(false);
      };

      try {
        recognizer.start();
        recognizerRef.current = recognizer;
        setListening(true);
      } catch {
        callbacks.current.onError?.("Voice input couldn't start. Type instead, or try again.");
      }
    },
    [lang],
  );

  // Never keep the microphone open after leaving the chat.
  useEffect(
    () => () => {
      const recognizer = recognizerRef.current;
      if (!recognizer) return;
      recognizer.onresult = null;
      recognizer.onerror = null;
      recognizer.onend = null;
      recognizer.abort();
      recognizerRef.current = null;
    },
    [],
  );

  return { supported, listening, start, stop };
}
