// See SPEC 3.8, design screen 15. The persona's travel profile: who they are (name and home airport only),
// their travel style, and what FairVoyage remembers across trips. Every change saves at once.
import { useId, useState } from 'react';
import { ChevronDown, Pencil, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import type { Profile, ProfilePatch } from '@fairvoyage/shared';
import { api, apiPaths, optimistic, useMutation, useProfile } from '../../api/hooks';
import {
  Avatar,
  Button,
  Card,
  Chip,
  ListRow,
  Notice,
  PageHeader,
  SectionHeader,
  SegmentedControl,
  SkeletonText,
  Switch,
  TopBar,
  useToast,
} from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { usePersona } from '../../state/persona';
import { BudgetSheet, HomeAirportSheet, InterestSheet } from './ProfileSheets';
import { DIET_OPTIONS, PACE_OPTIONS, STAY_OPTIONS, budgetLine, openSuggestions, withInterest, withoutInterest, type Diet } from './profileOptions';
import { applyProfilePatch } from './profilePatch';
import styles from './Profile.module.css';

type OpenSheet = 'airport' | 'budget' | 'interest' | null;

export function ProfilePage() {
  useDocumentTitle('Profile');
  const { persona } = usePersona();
  const { data: profile, loading, error, refetch } = useProfile();
  const toast = useToast();
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const save = useMutation((patch: ProfilePatch) => api.updateProfile(patch), {
    optimistic: (patch) => optimistic<Profile>(apiPaths.profile, (current) => applyProfilePatch(current, patch)),
    refetch: [apiPaths.profile],
    onError: (failure) => toast.error(failure.message),
  });
  const update = (patch: ProfilePatch) => void save.mutate(patch);
  const close = () => setSheet(null);

  return (
    <Screen header={<TopBar />}>
      <PageHeader title="Profile" />

      <Card className={styles.who}>
        <Avatar member={persona} size={56} decorative />
        <div className={styles.whoText}>
          <p className={styles.name}>{persona?.name ?? '…'}</p>
          <p className={styles.whoMeta}>{profile?.homeAirport ? `Home airport ${profile.homeAirport}` : 'No home airport yet'}</p>
        </div>
        <Button variant="ghost" size="sm" icon={<Pencil />} disabled={!profile} onClick={() => setSheet('airport')} aria-label="Edit home airport">
          Edit
        </Button>
      </Card>

      {loading ? (
        <Card>
          <SkeletonText lines={5} />
        </Card>
      ) : error && !profile ? (
        <Notice tone="danger" title="Couldn't load your profile" action={<Button size="sm" variant="secondary" onClick={() => refetch()}>Try again</Button>}>
          {error.message}
        </Notice>
      ) : profile ? (
        <>
          <TravelStyle profile={profile} onChange={update} onAddInterest={() => setSheet('interest')} />

          <section className={styles.section} aria-labelledby="profile-remembers">
            <SectionHeader id="profile-remembers" title="What FairVoyage remembers" />
            <Card as="ul" padding="none">
              <ListRow as="li" title="Budget" trailing={<span className={styles.value}>{budgetLine(profile.typicalBudget)}</span>} onClick={() => setSheet('budget')} aria-label={`Budget: ${budgetLine(profile.typicalBudget)}. Edit`} />
              <ListRow
                as="li"
                title="Learned from"
                trailing={<span className={styles.value}>{profile.learnedFromTrips > 0 ? `Profile + ${profile.learnedFromTrips} ${profile.learnedFromTrips === 1 ? 'trip' : 'trips'}` : 'Profile only'}</span>}
              />
              <ListRow
                as="li"
                title="Use in every trip organizer"
                trailing={
                  <Switch
                    label="Use in every trip organizer"
                    describedBy="profile-remembers-note"
                    checked={profile.useInEveryTrip}
                    onChange={(useInEveryTrip) => update({ useInEveryTrip })}
                  />
                }
              />
            </Card>
            <p id="profile-remembers-note" className={styles.note}>
              {profile.useInEveryTrip
                ? 'New trips start with your stay style, budget, pace and diet as remembered wishes. You still confirm them in each trip.'
                : 'New trips start without your profile. Your wishes come only from what you say in each chat.'}
            </p>
          </section>
        </>
      ) : null}

      <Card as="ul" padding="none">
        <ListRow
          as="li"
          to={paths.permissions}
          leading={
            <span className={`${styles.tile} ${styles['tile-green']}`}>
              <ShieldCheck aria-hidden />
            </span>
          }
          title="Data permissions"
          sub={profile && !profile.permissions.aiProcessing ? 'AI processing is off' : 'Chat, calendar, links and AI'}
        />
        <ListRow
          as="li"
          to={paths.aboutAI}
          leading={
            <span className={`${styles.tile} ${styles['tile-primary']}`}>
              <Sparkles aria-hidden />
            </span>
          }
          title="How FairVoyage's AI works"
          sub="What it does, what it never does"
        />
      </Card>

      <HomeAirportSheet open={sheet === 'airport'} onClose={close} current={profile?.homeAirport} onSave={(homeAirport) => update({ homeAirport })} />
      <BudgetSheet open={sheet === 'budget'} onClose={close} current={profile?.typicalBudget} onSave={(typicalBudget) => update({ typicalBudget })} />
      <InterestSheet
        open={sheet === 'interest'}
        onClose={close}
        onAdd={(interest) => {
          if (profile) update({ interests: withInterest(profile.interests, interest) });
        }}
      />
    </Screen>
  );
}

/** "Travel style": where I like to stay, pace, interests and diet (design screen 15). */
function TravelStyle({ profile, onChange, onAddInterest }: { profile: Profile; onChange: (patch: ProfilePatch) => void; onAddInterest: () => void }) {
  const id = useId();
  const suggestions = openSuggestions(profile.interests);

  return (
    <section className={styles.section} aria-labelledby={`${id}-title`}>
      <SectionHeader id={`${id}-title`} title="Travel style" />
      <Card className={styles.style}>
        <div className={styles.group} role="group" aria-labelledby={`${id}-stays`}>
          <p className={styles.fieldLabel} id={`${id}-stays`}>
            Where I like to stay
          </p>
          <div className={styles.chips}>
            {STAY_OPTIONS.map((option) => {
              const on = profile.stayStyles.includes(option);
              return (
                <Chip
                  key={option}
                  size="lg"
                  pressed={on}
                  onClick={() => onChange({ stayStyles: on ? profile.stayStyles.filter((style) => style !== option) : [...profile.stayStyles, option] })}
                >
                  {option}
                </Chip>
              );
            })}
          </div>
        </div>

        <div className={styles.group}>
          <p className={styles.fieldLabel} id={`${id}-pace`} aria-hidden>
            Pace
          </p>
          <SegmentedControl label="Pace" options={PACE_OPTIONS} value={profile.pace} onChange={(pace) => onChange({ pace })} />
        </div>

        <div className={styles.group} role="group" aria-labelledby={`${id}-interests`}>
          <p className={styles.fieldLabel} id={`${id}-interests`}>
            Interests
          </p>
          <div className={styles.chips}>
            {profile.interests.map((interest) => (
              <Chip key={interest} size="md" pressed onClick={() => onChange({ interests: withoutInterest(profile.interests, interest) })} aria-label={`${interest}, selected. Tap to remove`}>
                {interest}
              </Chip>
            ))}
            {suggestions.map((interest) => (
              <Chip key={interest} size="md" pressed={false} onClick={() => onChange({ interests: withInterest(profile.interests, interest) })}>
                {interest}
              </Chip>
            ))}
            <Chip size="md" variant="dashed" icon={<Plus />} onClick={onAddInterest}>
              Add your own
            </Chip>
          </div>
        </div>

        <div className={styles.inlineField}>
          <label className={styles.inlineLabel} htmlFor={`${id}-diet`}>
            Diet
          </label>
          <span className={styles.inlineSelectWrap}>
            <select id={`${id}-diet`} className={styles.inlineSelect} value={profile.diet} onChange={(event) => onChange({ diet: event.target.value as Diet })}>
              {DIET_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown className={styles.inlineSelectIcon} aria-hidden />
          </span>
        </div>
      </Card>
    </section>
  );
}
