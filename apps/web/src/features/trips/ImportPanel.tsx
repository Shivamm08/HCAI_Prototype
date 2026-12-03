// See SPEC 3.3 import flow. Choose a WhatsApp export (or the sample, or pasted lines), see what was found,
// take the dates the chat mentions, and say who is who. The parent creates the trip with "Import & organize".
import { useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { CalendarCheck, CalendarDays, Check, ChevronDown, FileText, FileUp, MessagesSquare, RotateCcw } from 'lucide-react';
import { formatDateRange, plural, type ImportParseResult, type Member, type MemberId } from '@fairvoyage/shared';
import { api, useMutation } from '../../api/hooks';
import { Avatar, Button, Card, Chip, Notice, SectionHeader, Shimmer, TextArea, TextField, cx } from '../../design/components';
import {
  MAX_IMPORT_BYTES,
  MAX_NEW_NAME_LENGTH,
  choiceFromValue,
  choiceValue,
  deviceTimeZone,
  exportDetails,
  fileSize,
  foundLine,
  initialChoices,
  keepsSomeone,
  keptMessageCount,
  mappingMembers,
  type ImportSource,
  type MappingChoice,
  type ParsedImport,
} from './newTripModel';
import styles from './NewTripPage.module.css';

export interface ImportPanelProps {
  mode: 'import' | 'paste';
  parsed: ParsedImport | undefined;
  onParsed: (parsed: ParsedImport | undefined) => void;
  onChoicesChange: (choices: Record<string, MappingChoice>) => void;
  pasteText: string;
  onPasteTextChange: (text: string) => void;
  dates: { from: string; to: string };
  onUseDates: (window: { from: string; to: string }) => void;
  members: Member[];
  personaId: MemberId;
}

const PASTE_PLACEHOLDER = 'Sarah: Found our Kyoto stay!\nAlex: Love it, but my max is $150 a night.';

/** Why a chosen file can't be imported, or undefined when it looks like a chat export. */
function fileProblem(file: File): string | undefined {
  const name = file.name.toLowerCase();
  if (name.endsWith('.zip') || file.type === 'application/zip') {
    return 'This is a .zip file. Unzip it first, then choose the .txt file inside (often "_chat.txt").';
  }
  if (file.size > MAX_IMPORT_BYTES) return 'This file is larger than 2 MB. Export the chat "Without media", or paste part of it instead.';
  if (!name.endsWith('.txt') && file.type !== '' && !file.type.startsWith('text/')) return 'Choose the .txt file from WhatsApp\'s "Export chat".';
  return undefined;
}

export function ImportPanel(props: ImportPanelProps) {
  const { mode, parsed, onParsed, pasteText, onPasteTextChange } = props;
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | undefined>();
  const [dragging, setDragging] = useState(false);

  const read = useMutation(async (source: ImportSource) => {
    const timeZone = deviceTimeZone();
    const result = await api.parseImport(source.kind === 'sample' ? { sample: true, timeZone } : { text: source.text, timeZone });
    return { source, result };
  });

  async function parseSource(source: ImportSource) {
    setProblem(undefined);
    try {
      const { result } = await read.mutateAsync(source);
      if (result.messageCount === 0) {
        setProblem(
          source.kind === 'paste'
            ? 'No messages found. Put each message on its own line as "Name: message".'
            : 'No messages found in this file. Is it a WhatsApp "Export chat" file?',
        );
        onParsed(undefined);
        return;
      }
      onParsed({ source, result, choices: initialChoices(result) });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Couldn't read the chat.");
      onParsed(undefined);
    }
  }

  async function takeFile(file: File | undefined) {
    if (!file) return;
    const issue = fileProblem(file);
    if (issue) {
      setProblem(issue);
      return;
    }
    const text = await file.text();
    if (text.includes('\u0000')) {
      setProblem('This file is not plain text. Choose the .txt file from WhatsApp\'s "Export chat".');
      return;
    }
    await parseSource({ kind: 'file', fileName: file.name, size: file.size, text });
  }

  function onFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so that choosing the same file again still fires a change.
    event.target.value = '';
    void takeFile(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void takeFile(event.dataTransfer.files[0]);
  }

  const notice = problem ? (
    <Notice tone="warning" role="alert" title="Couldn't import that">
      {problem}
    </Notice>
  ) : null;

  if (read.pending) {
    return (
      <Card className={styles.reading} role="status">
        <Shimmer>Reading the chat…</Shimmer>
      </Card>
    );
  }

  if (!parsed) {
    if (mode === 'paste') {
      return (
        <div className={styles.panel}>
          <TextArea
            label="Messages"
            rows={7}
            placeholder={PASTE_PLACEHOLDER}
            value={pasteText}
            hint='One message per line as "Name: message". Copied WhatsApp messages with times work too.'
            onChange={(event) => {
              onPasteTextChange(event.target.value);
              setProblem(undefined);
            }}
          />
          {notice}
          <Button variant="secondary" icon={<MessagesSquare />} disabled={!pasteText.trim()} onClick={() => void parseSource({ kind: 'paste', text: pasteText })}>
            {pasteText.trim() ? 'Read messages' : 'Paste messages to read them'}
          </Button>
        </div>
      );
    }
    return (
      <div className={styles.panel}>
        <div
          className={cx(styles.dropzone, dragging && styles.dropzoneActive)}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className={styles.dropIcon} aria-hidden>
            <FileUp />
          </span>
          <p className={styles.dropTitle}>Choose your exported chat</p>
          <p id={`${id}-how`} className={styles.dropHow}>
            In WhatsApp, open the group, tap its name, then <strong>Export chat › Without media</strong>. Choose the .txt file (unzip it first if you got a .zip).
          </p>
          <input ref={fileRef} type="file" accept=".txt,text/plain" className="fv-sr-only" tabIndex={-1} aria-hidden onChange={onFileInput} />
          <div className={styles.dropActions}>
            <Button icon={<FileText />} aria-describedby={`${id}-how`} onClick={() => fileRef.current?.click()}>
              Choose .txt file
            </Button>
            <Button variant="secondary" onClick={() => void parseSource({ kind: 'sample' })}>
              Use sample export
            </Button>
          </div>
        </div>
        {notice}
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <SourceRow source={parsed.source} onChange={() => onParsed(undefined)} />
      <PreviewCard result={parsed.result} />
      {parsed.result.suggestedDates ? <SuggestedDates suggestion={parsed.result.suggestedDates} dates={props.dates} onUse={props.onUseDates} /> : null}
      <AuthorMapping parsed={parsed} members={props.members} personaId={props.personaId} onChoicesChange={props.onChoicesChange} />
    </div>
  );
}

function SourceRow({ source, onChange }: { source: ImportSource; onChange: () => void }) {
  const label =
    source.kind === 'sample' ? 'Sample export (Iceland Road Trip)' : source.kind === 'file' ? `${source.fileName} · ${fileSize(source.size)}` : 'Pasted messages';
  return (
    <div className={styles.sourceRow}>
      <span className={styles.sourceIcon} aria-hidden>
        {source.kind === 'paste' ? <MessagesSquare /> : <FileText />}
      </span>
      <span className={styles.sourceName}>{label}</span>
      <Button variant="ghost" size="sm" icon={<RotateCcw />} onClick={onChange}>
        {source.kind === 'paste' ? 'Edit' : 'Change'}
      </Button>
    </div>
  );
}

/** "We found 38 messages from 4 people", the export's details and its first lines. */
function PreviewCard({ result }: { result: ImportParseResult }) {
  const id = useId();
  const details = exportDetails(result);
  return (
    <Card as="section" className={styles.preview} aria-labelledby={`${id}-found`}>
      <h3 id={`${id}-found`} className={styles.found} aria-live="polite">
        {foundLine(result)}
      </h3>
      {result.groupName ? <p className={styles.previewMeta}>Group “{result.groupName}”</p> : null}
      {details ? <p className={styles.previewMeta}>{details}</p> : null}
      {result.preview.length > 0 ? (
        <ol className={styles.previewLines} aria-label="First messages">
          {result.preview.slice(0, 4).map((line, index) => (
            <li key={`${line.at}-${index}`} className={styles.previewLine}>
              <span className={styles.previewAuthor}>{line.author}</span>
              <span className={styles.previewText}>{line.text}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </Card>
  );
}

/** The date range the chat mentions most, offered (not applied) as the trip dates. */
function SuggestedDates({
  suggestion,
  dates,
  onUse,
}: {
  suggestion: NonNullable<ImportParseResult['suggestedDates']>;
  dates: { from: string; to: string };
  onUse: (window: { from: string; to: string }) => void;
}) {
  const applied = dates.from === suggestion.from && dates.to === suggestion.to;
  const range = formatDateRange(suggestion.from, suggestion.to);
  return (
    <Card className={styles.suggestion} tone={applied ? 'green' : 'default'}>
      <span className={cx(styles.suggestionIcon, applied && styles.suggestionIconApplied)} aria-hidden>
        {applied ? <CalendarCheck /> : <CalendarDays />}
      </span>
      <div className={styles.suggestionText}>
        <Chip size="sm" variant={applied ? 'green' : 'primary'} ai className={styles.suggestionChip}>
          {applied ? 'From the chat' : 'Suggested from chat'}
        </Chip>
        <p className={styles.suggestionTitle}>{applied ? `Dates set to ${range}` : `The chat mentions ${range}`}</p>
        <p className={styles.suggestionQuote}>
          {suggestion.author}: “{suggestion.quote.trim()}”{suggestion.mentions > 1 ? ` · mentioned ${suggestion.mentions} times` : ''}
        </p>
        {applied ? null : (
          <Button variant="secondary" size="sm" icon={<Check />} onClick={() => onUse({ from: suggestion.from, to: suggestion.to })} className={styles.suggestionButton}>
            Use these dates
          </Button>
        )}
      </div>
    </Card>
  );
}

const AUTHOR_COLORS = ['rose', 'green', 'sand', 'teal', 'violet', 'indigo'] as const;

/** A name matched to a member shows that member's colour; other names get one from the cycle. */
function avatarFor(author: string, index: number, choice: MappingChoice, members: readonly Member[]) {
  const member = choice.kind === 'member' ? members.find((item) => item.id === choice.memberId) : undefined;
  if (member) return { name: author, color: member.color, shade: member.shade };
  return { name: author, color: AUTHOR_COLORS[index % AUTHOR_COLORS.length] };
}

/** "Who is who": each export name becomes you, a member, a new member, or is left out. */
function AuthorMapping({
  parsed,
  members,
  personaId,
  onChoicesChange,
}: {
  parsed: ParsedImport;
  members: Member[];
  personaId: MemberId;
  onChoicesChange: (choices: Record<string, MappingChoice>) => void;
}) {
  const id = useId();
  const { result, choices } = parsed;
  const options = mappingMembers(members, personaId);
  const kept = keptMessageCount(result, choices);
  const nobody = !keepsSomeone(result, choices);

  // Names typed for new members, kept when someone is switched to "Leave out" and back.
  const typedNames = useRef<Record<string, string>>({});
  const setChoice = (author: string, choice: MappingChoice) => {
    if (choice.kind === 'new') typedNames.current[author] = choice.name;
    onChoicesChange({ ...choices, [author]: choice });
  };

  return (
    <section className={styles.mapping} aria-labelledby={`${id}-title`}>
      <SectionHeader id={`${id}-title`} title="Who is who" sub="Match each name in the chat to a member. New names join the trip." />
      <Card as="ul" padding="none">
        {result.authors.map((author, index) => {
          const choice = choices[author] ?? { kind: 'new', name: author };
          const count = result.messagesByAuthor?.[author] ?? 0;
          const selectId = `${id}-map-${index}`;
          return (
            <li key={author} className={cx(styles.mapRow, choice.kind === 'skip' && styles.mapRowSkipped)}>
              <div className={styles.mapLine}>
                <Avatar member={avatarFor(author, index, choice, members)} size={40} decorative />
                <span className={styles.mapAuthor}>
                  <span className={styles.mapName}>{author}</span>
                  <span className={styles.mapCount}>{plural(count, 'message')}</span>
                </span>
                <label htmlFor={selectId} className="fv-sr-only">
                  {`Who is ${author} in FairVoyage?`}
                </label>
                <span className={styles.mapSelectWrap}>
                  <select id={selectId} className={styles.mapSelect} value={choiceValue(choice)} onChange={(event) => setChoice(author, choiceFromValue(event.target.value, author, choice, typedNames.current[author]))}>
                  {options.map((member) => (
                    <option key={member.id} value={`member:${member.id}`}>
                      {member.id === personaId ? `You (${member.name})` : member.name}
                    </option>
                  ))}
                  <option value="new">New member</option>
                  <option value="skip">Leave out</option>
                  </select>
                  <ChevronDown className={styles.mapSelectIcon} aria-hidden />
                </span>
              </div>
              {choice.kind === 'new' ? (
                <TextField
                  className={styles.mapNewName}
                  label={`Name for ${author} in FairVoyage`}
                  hideLabel
                  leading={<span className={styles.mapNewTag}>New</span>}
                  value={choice.name}
                  maxLength={MAX_NEW_NAME_LENGTH}
                  autoComplete="off"
                  onChange={(event) => setChoice(author, { kind: 'new', name: event.target.value })}
                />
              ) : null}
            </li>
          );
        })}
      </Card>
      <p className={cx(styles.hint, nobody && styles.hintWarning)} aria-live="polite">
        {nobody
          ? 'Everyone is left out. Choose at least one person whose messages to import.'
          : kept === result.messageCount
            ? `All ${plural(kept, 'message')} will be imported.`
            : `${kept} of ${plural(result.messageCount, 'message')} will be imported.`}
      </p>
    </section>
  );
}
