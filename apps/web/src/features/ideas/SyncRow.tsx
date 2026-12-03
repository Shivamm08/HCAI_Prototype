// "Up to date · checked 10:12 · organizes new messages automatically" with Sync now
// (SPEC 3.5). It answers the peer feedback that the organizer was a one-time operation.
import { CircleCheck, CloudOff, FileText, LoaderCircle, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatClock } from '@fairvoyage/shared';
import { useAIInfo, useProfile } from '../../api/hooks';
import { Button, Card, cx } from '../../design/components';
import { paths } from '../../paths';
import { useTripContext } from '../../shell/TripRoot';
import styles from './IdeasPage.module.css';

export function SyncRow({ onSync, syncing }: { onSync: () => void; syncing: boolean }) {
  const { bundle, trip } = useTripContext();
  const aiInfo = useAIInfo().data;
  const profile = useProfile().data;
  const aiOff = aiInfo?.mode === 'off';
  const myAIOff = profile !== undefined && !profile.permissions.aiProcessing;
  const reading = bundle.messages.some((message) => message.organizer === 'reading');
  const busy = syncing || reading;
  const checked = bundle.lastSyncAt ? formatClock(bundle.lastSyncAt) : undefined;

  const title = syncing ? 'Checking every message…' : reading ? 'Reading new messages…' : aiOff ? 'AI is off' : 'Up to date';
  const imported = trip.source === 'whatsapp-import' ? 'Imported from WhatsApp export' : trip.source === 'paste' ? 'Imported from pasted messages' : undefined;

  return (
    <Card padding="none" className={styles.sync}>
      <span className={cx(styles.syncIcon, aiOff && styles.syncIconOff)} aria-hidden>
        {busy ? <LoaderCircle className={styles.spin} /> : aiOff ? <CloudOff /> : <CircleCheck />}
      </span>
      <p className={styles.syncTitle} role="status">
        {title}
      </p>
      <Button
        size="sm"
        variant="secondary"
        icon={<RefreshCw aria-hidden />}
        loading={syncing}
        disabled={aiOff}
        title={aiOff ? 'AI is off, so there is nothing to sync' : 'Read every message again and add anything new'}
        onClick={onSync}
        className={styles.syncButton}
      >
        Sync now
      </Button>
      <div className={styles.syncSubs}>
        <p className={styles.syncSub}>
          {aiOff
            ? 'Links and screenshots are not sorted automatically.'
            : `${checked ? `Checked ${checked} · organizes` : 'Organizes'} new messages automatically`}
        </p>
        {imported ? (
          <p className={styles.syncSub}>
            <FileText aria-hidden className={styles.syncSubIcon} />
            {imported}
          </p>
        ) : null}
        {myAIOff && !aiOff ? (
          <p className={styles.syncSub}>
            Your AI processing is off, so your messages are skipped. <Link to={paths.permissions}>Change</Link>
          </p>
        ) : null}
      </div>
    </Card>
  );
}
