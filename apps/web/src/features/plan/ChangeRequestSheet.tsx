// "Request a change": a text field; FairVoyage drafts the next version and opens the diff (SPEC 3.7, 7.6).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquareDiff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Button, Notice, Sheet, TextArea } from '../../design/components';
import { paths } from '../../paths';
import { useTripContext } from '../../shell/TripRoot';
import { changeExamples } from './planModel';

interface ChangeRequestSheetProps {
  open: boolean;
  onClose: () => void;
  tripId: string;
  /** The version the change applies to. */
  version: number;
  /** "Edit again" brings back the earlier request text. */
  initialText?: string;
}

export function ChangeRequestSheet({ open, onClose, tripId, version, initialText = '' }: ChangeRequestSheetProps) {
  const navigate = useNavigate();
  const { bundle } = useTripContext();
  const examples = changeExamples(bundle.plans.find((plan) => plan.version === version));
  const [text, setText] = useState(initialText);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const change = useMutation((value: string) => api.requestChange(tripId, version, value), {
    refetch: [apiPaths.trip(tripId)],
    onSuccess: (next) => {
      onClose();
      navigate(paths.compare(tripId, version, next.version));
    },
  });

  // A fresh sheet starts from the given text (empty, or the earlier request for "Edit again").
  useEffect(() => {
    if (open) {
      setText(initialText);
      change.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialText]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) void change.mutate(text.trim());
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Request a change"
      description="FairVoyage drafts a new version from your request. Nothing changes until the group approves it."
      icon={<MessageSquareDiff />}
      initialFocusRef={fieldRef}
      footer={
        <Button size="lg" block type="submit" form="change-request-form" loading={change.pending} disabled={!text.trim()}>
          Draft the new version
        </Button>
      }
    >
      <form id="change-request-form" onSubmit={submit}>
        <TextArea
          ref={fieldRef}
          label="What should change?"
          hint={`Name a day or a place in v${version}, for example: ${examples.map((example) => `“${example}”`).join(' or ')}.`}
          value={text}
          rows={3}
          maxLength={1000}
          onChange={(event) => setText(event.target.value)}
        />
      </form>
      {change.error ? (
        <Notice tone="warning" role="alert" title="FairVoyage couldn't draft this change">
          {change.error.message}
        </Notice>
      ) : null}
    </Sheet>
  );
}
