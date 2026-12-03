// See SPEC 3.8. Bottom sheets that edit one part of the profile: home airport, typical budget, an interest.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Lightbulb, PiggyBank, PlaneTakeoff } from 'lucide-react';
import { CURRENCY_SYMBOLS, type Currency, type Money } from '@fairvoyage/shared';
import { Button, SegmentedControl, SelectField, Sheet, TextField } from '../../design/components';
import { BUDGET_PER_OPTIONS, CURRENCY_OPTIONS, MAX_INTEREST_LENGTH, airportError, parseAmount, type BudgetPer } from './profileOptions';
import styles from './Profile.module.css';

interface SheetBaseProps {
  open: boolean;
  onClose: () => void;
}

/** Home airport: three letters, or removed. No other personal details are asked for. */
export function HomeAirportSheet({ open, onClose, current, onSave }: SheetBaseProps & { current: string | undefined; onSave: (code: string) => void }) {
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    setDraft(current ?? '');
    setError(undefined);
  }, [open, current]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = airportError(draft);
    if (problem) {
      setError(problem);
      inputRef.current?.focus();
      return;
    }
    onSave(draft.trim().toUpperCase());
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Home airport"
      description="FairVoyage keeps only what helps plan a trip. There is no gender, age or address field."
      icon={<PlaneTakeoff />}
      initialFocusRef={inputRef}
      footer={
        <>
          <Button size="lg" block type="submit" form={formId}>
            Save
          </Button>
          {current ? (
            <Button
              variant="ghost"
              block
              onClick={() => {
                onSave('');
                onClose();
              }}
            >
              Remove home airport
            </Button>
          ) : null}
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate>
        <TextField
          ref={inputRef}
          className={styles.sheetField}
          label="Airport code"
          placeholder="ZRH"
          value={draft}
          maxLength={3}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputClassName={styles.airportInput}
          hint={error ? undefined : 'Three letters, like ZRH or SFO. It helps with travel days.'}
          error={error}
          onChange={(event) => {
            setDraft(event.target.value.toUpperCase());
            setError(undefined);
          }}
        />
      </form>
    </Sheet>
  );
}

/** Typical budget: amount, currency, per night or for the whole trip (SPEC 3.8). */
export function BudgetSheet({ open, onClose, current, onSave }: SheetBaseProps & { current: Money | undefined; onSave: (budget: Money | null) => void }) {
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [per, setPer] = useState<BudgetPer>('night');
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    setAmount(current ? String(current.amount) : '');
    setCurrency(current?.currency ?? 'USD');
    setPer(current?.per === 'trip' ? 'trip' : 'night');
    setError(undefined);
  }, [open, current]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = parseAmount(amount);
    if (value === undefined) {
      setError('Enter an amount above 0, like 150.');
      inputRef.current?.focus();
      return;
    }
    onSave({ amount: value, currency, per });
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Typical budget"
      description="Your usual limit. In each trip it starts as a remembered wish that you confirm."
      icon={<PiggyBank />}
      initialFocusRef={inputRef}
      footer={
        <>
          <Button size="lg" block type="submit" form={formId}>
            Save budget
          </Button>
          {current ? (
            <Button
              variant="ghost"
              block
              onClick={() => {
                onSave(null);
                onClose();
              }}
            >
              Remove budget
            </Button>
          ) : null}
        </>
      }
    >
      <form id={formId} className={styles.sheetForm} onSubmit={submit} noValidate>
        <div className={styles.budgetRow}>
          <TextField
            ref={inputRef}
            className={`${styles.sheetField} ${styles.budgetAmount}`}
            label="Up to"
            inputMode="decimal"
            placeholder="150"
            value={amount}
            maxLength={12}
            autoComplete="off"
            leading={<span className={styles.currencySymbol}>{CURRENCY_SYMBOLS[currency].trim()}</span>}
            error={error}
            onChange={(event) => {
              setAmount(event.target.value);
              setError(undefined);
            }}
          />
          <SelectField
            className={`${styles.sheetField} ${styles.budgetCurrency}`}
            label="Currency"
            value={currency}
            options={CURRENCY_OPTIONS}
            onChange={(event) => setCurrency(event.target.value as Currency)}
          />
        </div>
        <SegmentedControl label="Budget is" options={BUDGET_PER_OPTIONS} value={per} onChange={setPer} />
      </form>
    </Sheet>
  );
}

/** Adds one interest of the person's own ("Street food", "Jazz bars"). */
export function InterestSheet({ open, onClose, onAdd }: SheetBaseProps & { onAdd: (interest: string) => void }) {
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    setDraft('');
    setError(undefined);
  }, [open]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) {
      setError('Type an interest first.');
      inputRef.current?.focus();
      return;
    }
    onAdd(draft);
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add an interest"
      description="Interests help FairVoyage explain which ideas fit you."
      icon={<Lightbulb />}
      initialFocusRef={inputRef}
      footer={
        <Button size="lg" block type="submit" form={formId}>
          Add interest
        </Button>
      }
    >
      <form id={formId} onSubmit={submit} noValidate>
        <TextField
          ref={inputRef}
          className={styles.sheetField}
          label="Interest"
          placeholder="e.g. Street food"
          value={draft}
          maxLength={MAX_INTEREST_LENGTH}
          autoComplete="off"
          error={error}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(undefined);
          }}
        />
      </form>
    </Sheet>
  );
}
