// Who approved, plus the hard-limit banner with "I accept this" (SPEC 3.7, 7.4; design screen 13).
import { CircleCheck, Clock3, Handshake, MessageSquareDiff, ShieldAlert } from 'lucide-react';
import type { ApprovalResponse, Member, MemberId, PlanVersion, Wish } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Avatar, Button, Card, Notice, cx, useToast } from '../../design/components';
import { acceptHardLimits } from './planApi';
import { APPROVAL_LABELS, brokenLimits } from './planModel';
import styles from './Plan.module.css';

const RESPONSE_ICON: Record<ApprovalResponse, typeof CircleCheck> = {
  approved: CircleCheck,
  canLiveWith: Handshake,
  changeRequested: MessageSquareDiff,
  pending: Clock3,
};

interface ApprovalListProps {
  plan: PlanVersion;
  members: Member[];
  personaId: MemberId;
}

/** Member rows: Approved / Can live with it / Requested a change / Waiting (icon and text, never colour alone). */
export function ApprovalList({ plan, members, personaId }: ApprovalListProps) {
  // The persona comes last, as "You" (design screen 13).
  const ordered = [...members.filter((member) => member.id !== personaId), ...members.filter((member) => member.id === personaId)];
  return (
    <Card as="ul" padding="none" aria-label={`Responses to v${plan.version}`}>
      {ordered.map((member) => {
        const response = plan.approvals[member.id] ?? 'pending';
        const Icon = RESPONSE_ICON[response];
        return (
          <li key={member.id} className={styles.approvalRow}>
            <Avatar member={member} size={40} decorative />
            <span className={styles.memberName}>{member.id === personaId ? 'You' : member.name}</span>
            <span className={cx(styles.response, styles[`response-${response}`])}>
              <span className={styles.responseIcon} aria-hidden>
                <Icon />
              </span>
              {APPROVAL_LABELS[response]}
            </span>
          </li>
        );
      })}
    </Card>
  );
}

interface HardLimitBannerProps {
  tripId: string;
  plan: PlanVersion;
  members: Member[];
  personaId: MemberId;
  wishes: Wish[];
  onRequestChange?: () => void;
}

/** A broken hard limit is never hidden: the affected person must accept it before the plan can be approved. */
export function HardLimitBanner({ tripId, plan, members, personaId, wishes, onRequestChange }: HardLimitBannerProps) {
  const toast = useToast();
  const limits = brokenLimits(plan, { wishes });
  // The version travels with each call: if this banner shows another version by the time
  // someone taps Undo, the Undo still applies to the version they accepted.
  const accept = useMutation(({ version, accepted }: { version: number; accepted: boolean }) => acceptHardLimits(tripId, version, accepted), {
    refetch: [apiPaths.trip(tripId)],
    onSuccess: (_, { version, accepted }) => {
      if (accepted) toast.undo(`You accepted the broken limit in v${version}`, () => void accept.mutate({ version, accepted: false }));
    },
    onError: (error) => toast.error(error.message),
  });
  if (limits.length === 0) return null;
  const nameOf = (id: MemberId) => (id === personaId ? 'You' : members.find((member) => member.id === id)?.name ?? id);
  const mine = limits.filter((limit) => limit.memberId === personaId);
  const mineOpen = mine.filter((limit) => !limit.acceptedAt);
  const open = plan.status === 'voting' || plan.status === 'draft';

  return (
    <Notice
      tone="danger"
      icon={<ShieldAlert aria-hidden />}
      title={limits.length === 1 ? 'This plan breaks a hard limit' : `This plan breaks ${limits.length} hard limits`}
    >
      <ul className={styles.limitList}>
        {limits.map((limit) => (
          <li key={`${limit.memberId}-${limit.wishId}`}>
            <strong>{nameOf(limit.memberId)}:</strong> {limit.label}
            {' · '}
            {limit.acceptedAt ? (limit.memberId === personaId ? 'you accepted this' : 'accepted') : limit.memberId === personaId ? 'needs your OK' : `waiting for ${nameOf(limit.memberId)}`}
          </li>
        ))}
      </ul>
      {mine.length > 0 && open ? (
        <div className={styles.limitActions}>
          {mineOpen.length > 0 ? (
            <>
              <Button size="sm" variant="danger" loading={accept.pending} onClick={() => void accept.mutate({ version: plan.version, accepted: true })}>
                I accept this
              </Button>
              {onRequestChange ? (
                <Button size="sm" variant="ghost" onClick={onRequestChange}>
                  Request a change
                </Button>
              ) : null}
            </>
          ) : (
            <Button size="sm" variant="ghost" loading={accept.pending} onClick={() => void accept.mutate({ version: plan.version, accepted: false })}>
              Take it back
            </Button>
          )}
        </div>
      ) : null}
      {mine.length === 0 ? <p className={styles.limitHint}>The plan can only be approved once they accept it or the plan changes.</p> : null}
    </Notice>
  );
}

const RESPONSE_TOAST: Record<Exclude<ApprovalResponse, 'pending'>, string> = {
  approved: 'You approved',
  canLiveWith: 'You can live with',
  changeRequested: 'You asked for a change to',
};

interface VotingFooterProps {
  tripId: string;
  plan: PlanVersion;
  personaId: MemberId;
  wishes: Wish[];
  onRequestChange: () => void;
}

/**
 * Approve vN / I can live with it / Request a change, or "Your response" with Undo (design screen 13).
 * Approving waits until the persona has accepted any hard limit of theirs the plan breaks.
 */
export function VotingFooter({ tripId, plan, personaId, wishes, onRequestChange }: VotingFooterProps) {
  const toast = useToast();
  const refetch = [apiPaths.trip(tripId)];
  // Undo names the version it undoes: by the time someone taps Undo in the toast, this
  // footer may already show a newer version.
  const undoResponse = useMutation((version: number) => api.respondToPlan(tripId, version, 'pending'), { refetch, onError: (error) => toast.error(error.message) });
  const respond = useMutation((response: Exclude<ApprovalResponse, 'pending'>) => api.respondToPlan(tripId, plan.version, response), {
    refetch,
    onSuccess: (updated, response) => {
      const message = updated.status === 'approved' ? `Everyone agreed on v${updated.version} 🎉` : `${RESPONSE_TOAST[response]} v${updated.version}`;
      toast.undo(message, () => void undoResponse.mutate(updated.version));
    },
    onError: (error) => toast.error(error.message),
  });
  const myResponse = plan.approvals[personaId] ?? 'pending';
  const myOpenLimit = brokenLimits(plan, { wishes }).some((limit) => limit.memberId === personaId && !limit.acceptedAt);

  if (myResponse !== 'pending') {
    return (
      <>
        <p className={styles.footerNote}>
          Your response: <strong>{APPROVAL_LABELS[myResponse]}</strong>
        </p>
        <div className={styles.footerRow}>
          <Button variant="secondary" block loading={undoResponse.pending} onClick={() => void undoResponse.mutate(plan.version)}>
            Undo my response
          </Button>
          <Button variant="ghost" block onClick={onRequestChange}>
            Request a change
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      {myOpenLimit ? <p className={styles.footerNote}>Accept the broken hard limit above first, or request a change.</p> : null}
      <Button size="lg" block disabled={myOpenLimit || respond.pending} loading={respond.pending} onClick={() => void respond.mutate('approved')}>
        Approve v{plan.version}
      </Button>
      <div className={styles.footerRow}>
        <Button variant="secondary" block disabled={myOpenLimit || respond.pending} onClick={() => void respond.mutate('canLiveWith')}>
          I can live with it
        </Button>
        <Button variant="secondary" block onClick={onRequestChange}>
          Request a change
        </Button>
      </div>
    </>
  );
}
