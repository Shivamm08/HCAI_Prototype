// See SPEC 3.3. New trip: name, destinations (or undecided), dates, members, and three ways to start:
// a blank chat, a WhatsApp export (.txt) or pasted messages. Imports show what was found, who is who,
// then "Import & organize" with progress and the result.
import { useRef, useState, type FormEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { CreateTripInput, ImportInput, ImportResult, MemberId } from '@fairvoyage/shared';
import { api, apiPaths, useAIInfo, useMutation, useProfile } from '../../api/hooks';
import { Button, PageHeader, TextField, TopBar, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { usePersona } from '../../state/persona';
import { DateTiles } from './DateTiles';
import { DestinationInput } from './DestinationInput';
import { ImportDone, ImportDoneActions, ImportProgress } from './ImportProgress';
import { ImportPanel } from './ImportPanel';
import { MemberPicker } from './MemberPicker';
import { dateWindowError, deviceTimeZone, keepsSomeone, keptMessageCount, toImportMapping, type MappingChoice, type ParsedImport, type StartMode } from './newTripModel';
import { StartModePicker } from './StartModePicker';
import styles from './NewTripPage.module.css';

const FORM_ID = 'new-trip-form';
/** Long enough to read the steps; the server usually answers faster. */
const MIN_PROGRESS_MS = 1200;

type Phase = { kind: 'form' } | { kind: 'importing'; messages: number; people: number; tripName: string } | { kind: 'done'; result: ImportResult };

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export function NewTripPage() {
  useDocumentTitle('New trip');
  const navigate = useNavigate();
  const toast = useToast();
  const { members, persona, personaId, memberById } = usePersona();
  const { data: ai } = useAIInfo();
  const { data: profile } = useProfile();

  const [name, setName] = useState('');
  const [nameFromChat, setNameFromChat] = useState(false);
  const [destinations, setDestinations] = useState<string[]>([]);
  const [undecided, setUndecided] = useState(false);
  const [dates, setDates] = useState({ from: '', to: '' });
  const [mode, setMode] = useState<StartMode>('blank');
  const [invited, setInvited] = useState<MemberId[]>([]);
  const [newNames, setNewNames] = useState<string[]>([]);
  const [parsedByMode, setParsedByMode] = useState<{ import?: ParsedImport; paste?: ParsedImport }>({});
  const [pasteText, setPasteText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'form' });
  const nameRef = useRef<HTMLInputElement>(null);

  const parsed = mode === 'blank' ? undefined : parsedByMode[mode];
  const contacts = members.filter((member) => member.id !== personaId);

  const create = useMutation((input: CreateTripInput) => api.createTrip(input), {
    refetch: [apiPaths.trips, apiPaths.members],
    onSuccess: (trip) => navigate(paths.chat(trip.id)),
    onError: (error) => toast.error(error.message),
  });
  const importTrip = useMutation((input: ImportInput) => api.importTrip(input), { refetch: [apiPaths.trips, apiPaths.members] });

  function setParsed(next: ParsedImport | undefined) {
    if (mode === 'blank') return;
    setParsedByMode((current) => ({ ...current, [mode]: next }));
    // The export names its group: a good trip name when none was typed yet.
    if (next?.result.groupName && !name.trim()) {
      setName(next.result.groupName);
      setNameFromChat(true);
    }
  }

  function setChoices(choices: Record<string, MappingChoice>) {
    if (mode === 'blank') return;
    setParsedByMode((current) => {
      const existing = current[mode];
      return existing ? { ...current, [mode]: { ...existing, choices } } : current;
    });
  }

  function onPasteTextChange(text: string) {
    setPasteText(text);
    // Changed text needs to be read again.
    setParsedByMode((current) => (current.paste ? { ...current, paste: undefined } : current));
  }

  async function runImport(current: ParsedImport, input: ImportInput) {
    setPhase({ kind: 'importing', messages: keptMessageCount(current.result, current.choices), people: current.result.authors.length, tripName: input.name });
    const started = Date.now();
    try {
      const result = await importTrip.mutateAsync(input);
      await wait(MIN_PROGRESS_MS - (Date.now() - started));
      setPhase({ kind: 'done', result });
    } catch (error) {
      setPhase({ kind: 'form' });
      toast.error(error instanceof Error ? error.message : "Couldn't import the chat.");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    const tripName = name.trim();
    if (!tripName) {
      nameRef.current?.focus();
      return;
    }
    if (dateWindowError(dates.from, dates.to)) return;
    const dateWindow = dates.from && dates.to ? { from: dates.from, to: dates.to } : undefined;
    const basics = { name: tripName, destinations, destinationUndecided: undecided, ...(dateWindow ? { dateWindow } : {}) };

    if (mode === 'blank') {
      const memberNames = [
        ...invited.filter((id) => id !== personaId).flatMap((id) => {
          const member = memberById(id);
          return member ? [member.name] : [];
        }),
        ...newNames,
      ];
      void create.mutate({ ...basics, memberNames, start: 'blank' });
      return;
    }

    if (!parsed || !keepsSomeone(parsed.result, parsed.choices)) return;
    const timeZone = deviceTimeZone();
    void runImport(parsed, {
      ...basics,
      mapping: toImportMapping(parsed.result.authors, parsed.choices),
      source: mode === 'paste' ? 'paste' : 'whatsapp-import',
      ...(timeZone ? { timeZone } : {}),
      ...(parsed.source.kind === 'sample' ? { sample: true } : { text: parsed.source.text }),
    });
  }

  if (phase.kind === 'done') {
    return (
      <Screen header={<TopBar back={paths.trips} backLabel="Trips" backAriaLabel="Back to trips" />} footer={<ImportDoneActions tripId={phase.result.trip.id} />}>
        <ImportDone result={phase.result} aiOff={ai?.mode === 'off'} myAIOff={profile ? !profile.permissions.aiProcessing || !profile.permissions.chat : false} />
      </Screen>
    );
  }

  if (phase.kind === 'importing') {
    return (
      <Screen header={<TopBar />}>
        <PageHeader title="New trip" />
        <ImportProgress messages={phase.messages} people={phase.people} tripName={phase.tripName} />
      </Screen>
    );
  }

  const nameError = submitted && !name.trim() ? 'Give the trip a name.' : undefined;
  const blockedReason =
    mode === 'blank'
      ? undefined
      : !parsed
        ? mode === 'import'
          ? 'Choose a chat export or the sample first.'
          : 'Paste messages and tap "Read messages" first.'
        : !keepsSomeone(parsed.result, parsed.choices)
          ? 'Choose at least one person whose messages to import.'
          : undefined;

  return (
    <Screen
      header={<TopBar back={paths.trips} backLabel="Cancel" backAriaLabel="Cancel and go back to trips" />}
      footer={
        mode === 'blank' ? (
          <Button size="lg" block type="submit" form={FORM_ID} loading={create.pending}>
            Create trip &amp; open chat
          </Button>
        ) : (
          <>
            {blockedReason ? (
              <p className={styles.footerReason} id="new-trip-blocked">
                {blockedReason}
              </p>
            ) : null}
            <Button
              size="lg"
              block
              type="submit"
              form={FORM_ID}
              icon={<Sparkles />}
              disabled={blockedReason !== undefined}
              aria-describedby={blockedReason ? 'new-trip-blocked' : undefined}
            >
              Import &amp; organize
            </Button>
          </>
        )
      }
    >
      <PageHeader title="New trip" />
      <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
        <TextField
          ref={nameRef}
          label="Group name"
          placeholder="e.g. Summer in Greece"
          value={name}
          maxLength={80}
          autoComplete="off"
          error={nameError}
          hint={nameFromChat ? 'Taken from the WhatsApp group. Change it if you like.' : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setNameFromChat(false);
          }}
        />
        <DestinationInput destinations={destinations} onChange={setDestinations} undecided={undecided} onUndecidedChange={setUndecided} />
        <DateTiles
          from={dates.from}
          to={dates.to}
          onChange={setDates}
          showError={submitted}
          hint={mode === 'blank' ? 'Leave them empty if you are not sure yet.' : undefined}
        />
        <StartModePicker value={mode} onChange={setMode} />

        {mode === 'blank' ? (
          <MemberPicker me={persona} contacts={contacts} invited={invited} newNames={newNames} onInvitedChange={setInvited} onNewNamesChange={setNewNames} />
        ) : (
          <ImportPanel
            key={mode}
            mode={mode}
            parsed={parsed}
            onParsed={setParsed}
            onChoicesChange={setChoices}
            pasteText={pasteText}
            onPasteTextChange={onPasteTextChange}
            dates={dates}
            onUseDates={setDates}
            members={members}
            personaId={personaId}
          />
        )}
      </form>
    </Screen>
  );
}
