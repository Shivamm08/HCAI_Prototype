// New trip: group name, destinations (or undecided blind vote), dates and members.
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CreateTripInput, MemberId } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Button, PageHeader, TextField, TopBar, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { usePersona } from '../../state/persona';
import { DateTiles } from './DateTiles';
import { DestinationInput } from './DestinationInput';
import { MemberPicker } from './MemberPicker';
import { dateWindowError } from './newTripModel';
import styles from './NewTripPage.module.css';

const FORM_ID = 'new-trip-form';

export function NewTripPage() {
  useDocumentTitle('New trip');
  const navigate = useNavigate();
  const toast = useToast();
  const { members, persona, personaId, memberById } = usePersona();

  const [name, setName] = useState('');
  const [destinations, setDestinations] = useState<string[]>([]);
  const [undecided, setUndecided] = useState(false);
  const [dates, setDates] = useState({ from: '', to: '' });
  const [invited, setInvited] = useState<MemberId[]>([]);
  const [newNames, setNewNames] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const contacts = members.filter((member) => member.id !== personaId);

  const create = useMutation((input: CreateTripInput) => api.createTrip(input), {
    refetch: [apiPaths.trips, apiPaths.members],
    onSuccess: (trip) => navigate(paths.chat(trip.id)),
    onError: (error) => toast.error(error.message),
  });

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
    const memberNames = [
      ...invited.filter((id) => id !== personaId).flatMap((id) => {
        const member = memberById(id);
        return member ? [member.name] : [];
      }),
      ...newNames,
    ];
    void create.mutate({
      name: tripName,
      destinations,
      destinationUndecided: undecided,
      ...(dateWindow ? { dateWindow } : {}),
      memberNames,
      start: 'blank',
    });
  }

  const nameError = submitted && !name.trim() ? 'Give the trip a name.' : undefined;

  return (
    <Screen
      header={<TopBar back={paths.trips} backLabel="Cancel" backAriaLabel="Cancel and go back to trips" />}
      footer={
        <Button size="lg" block type="submit" form={FORM_ID} loading={create.pending}>
          Create trip &amp; open chat
        </Button>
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
          onChange={(event) => setName(event.target.value)}
        />
        <DestinationInput destinations={destinations} onChange={setDestinations} undecided={undecided} onUndecidedChange={setUndecided} />
        <DateTiles
          from={dates.from}
          to={dates.to}
          onChange={setDates}
          showError={submitted}
          hint="Leave them empty if you are not sure yet."
        />
        <MemberPicker me={persona} contacts={contacts} invited={invited} newNames={newNames} onInvitedChange={setInvited} onNewNamesChange={setNewNames} />
      </form>
    </Screen>
  );
}
