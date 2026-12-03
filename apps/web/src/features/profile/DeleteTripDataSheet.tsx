// See SPEC 3.8. "Delete my data from this trip": says exactly what goes, asks first, then removes the persona's wishes.
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { plural, type TripSummary } from '@fairvoyage/shared';
import { api, apiPaths, useMutation, useTrip } from '../../api/hooks';
import { Button, Sheet, Skeleton, useToast } from '../../design/components';
import { usePersona } from '../../state/persona';
import styles from './Profile.module.css';

export interface DeleteTripDataSheetProps {
  open: boolean;
  onClose: () => void;
  /** The trip to delete from; kept while the sheet closes so its text does not jump. */
  summary: TripSummary | undefined;
}

export function DeleteTripDataSheet({ open, onClose, summary }: DeleteTripDataSheetProps) {
  const toast = useToast();
  const { personaId } = usePersona();
  const tripId = summary?.trip.id;
  // Only load the trip while asking (the persona is a member, so this never hits 403).
  const { data: bundle } = useTrip(open ? tripId : null);
  const [shown, setShown] = useState(summary);

  useEffect(() => {
    if (open && summary) setShown(summary);
  }, [open, summary]);

  const remove = useMutation((id: string) => api.deleteTripData(id), {
    refetch: (id) => [apiPaths.trip(id), apiPaths.trips],
    onSuccess: (result) => {
      const name = shown?.trip.name ?? 'the trip';
      toast.success(result.removed > 0 ? `Removed ${plural(result.removed, 'wish', 'wishes')} from ${name}.` : `You had no wishes in ${name}. Nothing to remove.`);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const mine = bundle && bundle.trip.id === shown?.trip.id ? bundle.wishes.filter((wish) => wish.memberId === personaId) : undefined;
  const confirmed = mine?.filter((wish) => wish.status === 'confirmed').length ?? 0;
  const name = shown?.trip.name ?? 'this trip';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Delete your data from ${name}?`}
      icon={<Trash2 />}
      iconTone="rose"
      footer={
        <>
          <Button variant="danger" size="lg" block icon={<Trash2 />} loading={remove.pending} disabled={!shown || mine?.length === 0} onClick={() => shown && void remove.mutate(shown.trip.id)}>
            Delete my wishes
          </Button>
          <Button variant="ghost" block onClick={onClose}>
            Keep them
          </Button>
        </>
      }
    >
      <div className={styles.confirmBody}>
        {mine === undefined ? (
          <Skeleton width="80%" height={18} />
        ) : (
          <p className={styles.confirmLead}>
            {mine.length === 0
              ? `You have no wishes in ${name} right now.`
              : `This removes your ${plural(mine.length, 'wish', 'wishes')} from ${name}${confirmed > 0 ? ` (${confirmed} confirmed)` : ''}.`}
          </p>
        )}
        <ul className={styles.confirmList}>
          <li>Conflicts that depended on them are checked again.</li>
          <li>Your chat messages stay in the chat, and other members keep their data.</li>
          <li>This can&apos;t be undone, but you can add wishes again later.</li>
        </ul>
      </div>
    </Sheet>
  );
}
