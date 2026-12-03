// One detail of an idea in the sheet (price, hours, location): its value, certainty and
// the source sentence with the quoted words marked. "Add" for Not found, "Confirm" or
// "Edit" for Estimated, "Edit" otherwise; saving makes the detail Verified by the persona.
import { useId, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import type { Currency, Idea, IdeaPatch, Message, Money } from '@fairvoyage/shared';
import { Button, SelectField, StatusBadge, TextField } from '../../design/components';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { Highlighted } from './IdeaBits';
import { DETAIL_LABELS, detailStatus, detailText, placeText, sentenceAround, sourceTextFor, type DetailKey } from './ideaModel';
import styles from './IdeaSheet.module.css';

type Save = (patch: IdeaPatch, message: string) => Promise<Idea | undefined>;
/** The forms only need to know when saving is done. */
type FormSave = (patch: IdeaPatch, message: string) => Promise<unknown>;

const CURRENCIES: { value: Currency; label: string }[] = [
  { value: 'USD', label: 'USD ($)' },
  { value: 'EUR', label: 'EUR (€)' },
  { value: 'CHF', label: 'CHF' },
];

const PER_OPTIONS: { value: '' | NonNullable<Money['per']>; label: string }[] = [
  { value: 'night', label: 'per night' },
  { value: 'person', label: 'per person' },
  { value: 'one-way', label: 'one way' },
  { value: 'trip', label: 'per trip' },
  { value: '', label: 'in total' },
];

const PLACEHOLDERS: Record<Exclude<DetailKey, 'price'>, string> = {
  hours: 'e.g. 9:00–17:00, or Open 24h',
  location: 'Address or area, e.g. Gion, Kyoto',
};

export interface DetailEditorProps {
  idea: Idea;
  detailKey: DetailKey;
  sourceMessage: Message | undefined;
  onSave: Save;
  saving: boolean;
}

export function DetailEditor({ idea, detailKey, sourceMessage, onSave, saving }: DetailEditorProps) {
  const { nameOf } = useTripContext();
  const { personaId } = usePersona();
  const [editing, setEditing] = useState(false);
  const label = DETAIL_LABELS[detailKey];
  const lower = label.toLowerCase();
  const text = detailText(idea, detailKey);
  const status = detailStatus(idea, detailKey);
  const detail = idea[detailKey];
  const quote = detail.sourceQuote;
  const source = sourceTextFor(sourceMessage, quote);
  const headingId = useId();

  async function save(patch: IdeaPatch, message: string) {
    const saved = await onSave(patch, message);
    if (saved) setEditing(false);
  }

  function confirm() {
    const patch: IdeaPatch =
      detailKey === 'price' ? { price: idea.price.value ?? null } : detailKey === 'hours' ? { hours: idea.hours.value ?? null } : { location: idea.location.value ?? null };
    void save(patch, `${label} confirmed`);
  }

  return (
    <div className={styles.detail} role="group" aria-labelledby={headingId}>
      <div className={styles.detailHead}>
        <span id={headingId} className={styles.detailLabel}>
          {label}
        </span>
        <StatusBadge status={status} />
      </div>

      {editing ? (
        detailKey === 'price' ? (
          <PriceForm idea={idea} saving={saving} onCancel={() => setEditing(false)} onSave={save} />
        ) : (
          <TextDetailForm idea={idea} detailKey={detailKey} saving={saving} onCancel={() => setEditing(false)} onSave={save} />
        )
      ) : (
        <>
          {text ? <p className={styles.detailValue}>{text}</p> : <p className={styles.detailMissing}>Not in the source yet. FairVoyage leaves it empty instead of guessing.</p>}

          {status === 'verified' && detail.verifiedBy ? (
            <p className={styles.detailNote}>Verified by {detail.verifiedBy === personaId ? 'you' : nameOf(detail.verifiedBy)}</p>
          ) : null}
          {(status === 'extracted' || status === 'estimated') && source ? (
            <figure className={styles.sourceLine}>
              <figcaption className={styles.sourceLineLabel}>{source.label}</figcaption>
              <blockquote>
                <Highlighted text={sentenceAround(source.text, quote)} quote={quote} />
              </blockquote>
            </figure>
          ) : null}
          {(status === 'extracted' || status === 'estimated') && !source && quote ? (
            <figure className={styles.sourceLine}>
              <figcaption className={styles.sourceLineLabel}>From the source</figcaption>
              <blockquote>
                <mark className={styles.mark}>{quote}</mark>
              </blockquote>
            </figure>
          ) : null}
          {status === 'estimated' && !quote ? <p className={styles.detailNote}>FairVoyage's estimate. It isn't stated in the source, so check it.</p> : null}

          <div className={styles.detailActions}>
            {status === 'notFound' ? (
              <Button size="sm" variant="secondary" icon={<Plus aria-hidden />} aria-label={`Add ${lower}`} onClick={() => setEditing(true)}>
                Add
              </Button>
            ) : null}
            {status === 'estimated' ? (
              <Button size="sm" variant="secondary" icon={<Check aria-hidden />} aria-label={`Confirm ${lower}`} loading={saving} onClick={confirm}>
                Confirm
              </Button>
            ) : null}
            {status !== 'notFound' ? (
              <Button size="sm" variant="ghost" icon={<Pencil aria-hidden />} aria-label={`Edit ${lower}`} onClick={() => setEditing(true)}>
                Edit
              </Button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

function parseAmount(raw: string): number | undefined {
  const cleaned = raw.replace(/[$€\s]/g, '').replace(/CHF/i, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Number(cleaned);
}

function PriceForm({ idea, saving, onCancel, onSave }: { idea: Idea; saving: boolean; onCancel: () => void; onSave: FormSave }) {
  const { trip } = useTripContext();
  const current = idea.price.value;
  const [amount, setAmount] = useState(current ? String(current.amount) : '');
  const [currency, setCurrency] = useState<Currency>(current?.currency ?? trip.currency);
  const [per, setPer] = useState<'' | NonNullable<Money['per']>>(current ? current.per ?? '' : idea.category === 'stay' ? 'night' : 'person');
  const [error, setError] = useState<string>();

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = parseAmount(amount);
    if (value === undefined) {
      setError('Enter an amount in numbers, for example 120 (0 means free).');
      return;
    }
    const money: Money = { amount: value, currency, ...(per ? { per } : {}) };
    void onSave({ price: money }, current ? 'Price saved' : 'Price added');
  }

  return (
    <form className={styles.editForm} onSubmit={submit} noValidate>
      <div className={styles.priceRow}>
        <TextField
          label="Amount"
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          value={amount}
          error={error}
          onChange={(event) => {
            setAmount(event.target.value);
            setError(undefined);
          }}
          className={styles.amount}
        />
        <SelectField label="Currency" value={currency} options={CURRENCIES} onChange={(event) => setCurrency(event.target.value as Currency)} className={styles.currency} />
      </div>
      <SelectField
        label="Per"
        value={per}
        options={PER_OPTIONS}
        onChange={(event) => setPer(event.target.value as '' | NonNullable<Money['per']>)}
      />
      <FormButtons saving={saving} onCancel={onCancel} onRemove={current ? () => void onSave({ price: null }, 'Price removed') : undefined} />
    </form>
  );
}

function TextDetailForm({
  idea,
  detailKey,
  saving,
  onCancel,
  onSave,
}: {
  idea: Idea;
  detailKey: Exclude<DetailKey, 'price'>;
  saving: boolean;
  onCancel: () => void;
  onSave: FormSave;
}) {
  const label = DETAIL_LABELS[detailKey];
  const current = idea[detailKey].value;
  const [value, setValue] = useState(current ?? '');
  const [error, setError] = useState<string>();

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setError(`Write the ${label.toLowerCase()}, or cancel.`);
      return;
    }
    const patch: IdeaPatch = detailKey === 'hours' ? { hours: trimmed } : { location: trimmed };
    void onSave(patch, current ? `${label} saved` : `${label} added`);
  }

  const remove = (): void => {
    const patch: IdeaPatch = detailKey === 'hours' ? { hours: null } : { location: null };
    void onSave(patch, `${label} removed`);
  };

  return (
    <form className={styles.editForm} onSubmit={submit} noValidate>
      <TextField
        label={label}
        hideLabel
        autoFocus
        autoComplete="off"
        maxLength={detailKey === 'hours' ? 80 : 120}
        placeholder={PLACEHOLDERS[detailKey]}
        value={value}
        error={error}
        onChange={(event) => {
          setValue(event.target.value);
          setError(undefined);
        }}
      />
      <FormButtons saving={saving} onCancel={onCancel} onRemove={current ? remove : undefined} />
    </form>
  );
}

function FormButtons({ saving, onCancel, onRemove }: { saving: boolean; onCancel: () => void; onRemove?: () => void }) {
  return (
    <div className={styles.formButtons}>
      <Button type="submit" size="sm" loading={saving}>
        Save
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
        Cancel
      </Button>
      {onRemove ? (
        <Button size="sm" variant="ghost" className={styles.remove} onClick={onRemove} disabled={saving}>
          Clear
        </Button>
      ) : null}
    </div>
  );
}

/** Name, city and area: not certainty details, but people can still correct them. */
export function PlaceEditor({ idea, onSave, saving }: { idea: Idea; onSave: Save; saving: boolean }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(idea.title);
  const [city, setCity] = useState(idea.city ?? '');
  const [area, setArea] = useState(idea.area ?? '');
  const [error, setError] = useState<string>();
  const place = placeText(idea);

  function start() {
    setTitle(idea.title);
    setCity(idea.city ?? '');
    setArea(idea.area ?? '');
    setError(undefined);
    setEditing(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      setError('Give the idea a name.');
      return;
    }
    const patch: IdeaPatch = {};
    if (title.trim() !== idea.title) patch.title = title.trim();
    if (city.trim() !== (idea.city ?? '')) patch.city = city.trim();
    if (area.trim() !== (idea.area ?? '')) patch.area = area.trim();
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }
    const saved = await onSave(patch, 'Name and place saved');
    if (saved) setEditing(false);
  }

  if (!editing) {
    return (
      <div className={styles.placeRow}>
        <div className={styles.placeText}>
          <span className={styles.detailLabel}>Place</span>
          <p className={place ? styles.detailValue : styles.detailMissing}>{place || 'No city yet'}</p>
        </div>
        <Button size="sm" variant="ghost" icon={<Pencil aria-hidden />} aria-label="Edit name and place" onClick={start}>
          Edit
        </Button>
      </div>
    );
  }

  return (
    <form className={styles.editForm} onSubmit={(event) => void submit(event)} noValidate>
      <TextField
        label="Name"
        autoFocus
        maxLength={120}
        value={title}
        error={error}
        onChange={(event) => {
          setTitle(event.target.value);
          setError(undefined);
        }}
      />
      <div className={styles.priceRow}>
        <TextField label="City" maxLength={60} value={city} onChange={(event) => setCity(event.target.value)} />
        <TextField label="Area" maxLength={60} value={area} onChange={(event) => setArea(event.target.value)} />
      </div>
      <FormButtons saving={saving} onCancel={() => setEditing(false)} />
    </form>
  );
}
