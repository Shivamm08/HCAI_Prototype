// See SPEC 3.8, design screen 16. What FairVoyage may use (chat, calendar, booking & maps, AI processing),
// "Download my data" and "Delete my data from a trip". Switches save at once and apply to all trips.
import { useState } from 'react';
import { CalendarDays, Download, FileJson, MapPin, MessageCircle, ShieldOff, Sparkles, Trash2, type LucideIcon } from 'lucide-react';
import type { Profile, ProfilePatch, TripSummary } from '@fairvoyage/shared';
import { api, apiPaths, optimistic, useAIInfo, useMutation, useProfile, useTrips } from '../../api/hooks';
import { Avatar, Button, ButtonLink, Card, ListRow, Notice, PageHeader, SectionHeader, SkeletonText, Switch, TopBar, cx, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { tripColor } from '../trips/tripDisplay';
import { DeleteTripDataSheet } from './DeleteTripDataSheet';
import { aiProcessingLine } from './profileOptions';
import { applyProfilePatch } from './profilePatch';
import styles from './Profile.module.css';

type PermissionKey = keyof Profile['permissions'];

interface PermissionRow {
  key: PermissionKey;
  title: string;
  sub: string;
  icon: LucideIcon;
  tone: 'primary' | 'green' | 'rose' | 'sand';
}

export function PermissionsPage() {
  useDocumentTitle('Data permissions');
  const { data: profile, loading } = useProfile();
  const { data: ai } = useAIInfo();
  const { data: trips } = useTrips();
  const toast = useToast();
  const [deleting, setDeleting] = useState<TripSummary | undefined>();
  const [sheetOpen, setSheetOpen] = useState(false);

  const save = useMutation((patch: ProfilePatch) => api.updateProfile(patch), {
    optimistic: (patch) => optimistic<Profile>(apiPaths.profile, (current) => applyProfilePatch(current, patch)),
    refetch: [apiPaths.profile],
    onError: (error) => toast.error(error.message),
  });
  const download = useMutation(() => api.downloadProfileExport(), {
    onSuccess: () => toast.success('Your data was downloaded as a JSON file.'),
    onError: (error) => toast.error(error.message),
  });

  const rows: PermissionRow[] = [
    { key: 'chat', title: 'Group chat', sub: 'Messages & shared links', icon: MessageCircle, tone: 'primary' },
    { key: 'calendar', title: 'Calendar', sub: 'Your free dates only', icon: CalendarDays, tone: 'green' },
    { key: 'bookingMaps', title: 'Booking & Maps', sub: 'Open links you share', icon: MapPin, tone: 'rose' },
    { key: 'aiProcessing', title: 'AI processing', sub: aiProcessingLine(ai), icon: Sparkles, tone: 'sand' },
  ];
  const aiOff = profile ? !profile.permissions.aiProcessing : false;
  const chatOff = profile ? !profile.permissions.chat : false;

  async function setPermission(key: PermissionKey, on: boolean) {
    const saved = await save.mutate({ permissions: { [key]: on } });
    if (saved && key === 'aiProcessing') {
      toast.success(on ? 'AI processing is on. Your new messages get organized again.' : 'AI processing is off. FairVoyage stops reading your messages.');
    }
  }

  function confirmDelete(summary: TripSummary) {
    setDeleting(summary);
    setSheetOpen(true);
  }

  return (
    <Screen
      header={<TopBar back={paths.profile} backLabel="Profile" backAriaLabel="Back to profile" />}
      footer={
        <ButtonLink to={paths.profile} size="lg" block>
          Done
        </ButtonLink>
      }
    >
      <PageHeader title="Data permissions" sub="Choose what FairVoyage can use to plan your trips." />
      {loading || !profile ? (
        <Card>
          <SkeletonText lines={4} />
        </Card>
      ) : (
        <Card as="ul" padding="none" aria-label="Permissions">
          {rows.map(({ key, title, sub, icon: Icon, tone }) => (
            <ListRow
              as="li"
              key={key}
              leading={
                <span className={cx(styles.tile, styles[`tile-${tone}`])}>
                  <Icon aria-hidden />
                </span>
              }
              title={title}
              align="top"
              trailing={<Switch label={title} describedBy={`permission-${key}`} checked={profile.permissions[key]} onChange={(on) => void setPermission(key, on)} />}
            >
              {/* Wraps instead of truncating: the AI line says where chat text goes (SPEC 3.8). */}
              <span id={`permission-${key}`} className={styles.rowText}>
                {sub}
              </span>
            </ListRow>
          ))}
        </Card>
      )}
      <p className={styles.note}>Changes apply to all your trips.</p>

      {aiOff || chatOff ? (
        <Notice tone="neutral" icon={<ShieldOff aria-hidden />} title={aiOff ? 'AI is off for you' : 'Group chat access is off'} role="status">
          FairVoyage no longer reads your messages or links: no new chips, ideas or suggestions come from them, and the chat says so. Wishes you already
          confirmed stay until you change them. Other members are not affected.
        </Notice>
      ) : null}

      <section className={styles.section} aria-labelledby="permissions-data">
        <SectionHeader id="permissions-data" title="Your data" />
        <Card as="ul" padding="none">
          <ListRow
            as="li"
            align="top"
            onClick={() => {
              if (!download.pending) void download.mutate();
            }}
            chevron={false}
            leading={
              <span className={cx(styles.tile, styles['tile-primary'])}>
                <FileJson aria-hidden />
              </span>
            }
            title="Download my data"
            trailing={<Download className={styles.rowIcon} aria-hidden />}
          >
            <span className={styles.rowText}>{download.pending ? 'Preparing your file…' : 'Your profile, wishes, messages and votes as a JSON file.'}</span>
          </ListRow>
        </Card>
      </section>

      <section className={styles.section} aria-labelledby="permissions-delete">
        <SectionHeader id="permissions-delete" title="Delete my data from a trip" sub="Removes your wishes from that trip. FairVoyage asks first." />
        {!trips ? (
          <Card>
            <SkeletonText lines={2} />
          </Card>
        ) : trips.length === 0 ? (
          <p className={styles.note}>You are not in any trip yet.</p>
        ) : (
          <Card as="ul" padding="none">
            {trips.map((summary) => (
              <ListRow
                as="li"
                key={summary.trip.id}
                leading={<Avatar member={{ name: summary.trip.name, color: tripColor(summary.trip.id) }} shape="rounded" size={40} decorative />}
                title={summary.trip.name}
                sub={`${summary.members.length} members`}
                trailing={
                  <Button variant="ghost" size="sm" icon={<Trash2 />} className={styles.deleteButton} onClick={() => confirmDelete(summary)} aria-label={`Delete my data from ${summary.trip.name}`}>
                    Delete
                  </Button>
                }
              />
            ))}
          </Card>
        )}
      </section>

      <DeleteTripDataSheet open={sheetOpen} onClose={() => setSheetOpen(false)} summary={deleting} />
    </Screen>
  );
}
