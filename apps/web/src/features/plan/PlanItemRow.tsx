// One plan item: time, kind, title, sub-line, links, "solved by" chips and participants.
import { CircleCheck, Sparkles, TriangleAlert, Users } from 'lucide-react';
import { PLAN_ITEM_KIND_INFO, formatMoney, type Conflict, type Member, type PlanItem } from '@fairvoyage/shared';
import { Chip, ExternalLinkButton, StatusBadge, cx } from '../../design/components';
import { participantsLine } from './planModel';
import { KindTile } from './planParts';
import styles from './Plan.module.css';

interface PlanItemRowProps {
  item: PlanItem;
  members: Member[];
  conflicts: Conflict[];
}

export function PlanItemRow({ item, members, conflicts }: PlanItemRowProps) {
  const kind = PLAN_ITEM_KIND_INFO[item.kind];
  const who = participantsLine(item, members);
  const solved = (item.solvedBy ?? []).map((id) => conflicts.find((conflict) => conflict.id === id)).filter((conflict): conflict is Conflict => !!conflict);
  const showPrice = item.price?.value && item.kind !== 'stay';
  const pickedFor = item.pickedFor ? members.find((member) => member.id === item.pickedFor!.memberId) : undefined;

  return (
    <li className={styles.item}>
      <div className={styles.itemTime}>
        <span className="fv-num">{item.time ?? ''}</span>
        <KindTile kind={item.kind} />
      </div>
      <div className={styles.itemBody}>
        <span className={cx(styles.kindLabel, styles[`kindInk-${item.kind}`])}>{kind.label}</span>
        <p className={styles.itemTitle}>{item.title}</p>
        {item.sub ? <p className={styles.itemSub}>{item.sub}</p> : null}
        {showPrice ? (
          <p className={styles.itemPrice}>
            {item.price!.value!.amount === 0 ? 'Free' : `≈ ${formatMoney(item.price!.value!)}`}
            <StatusBadge status={item.price!.status} />
          </p>
        ) : null}
        {who ? (
          <p className={styles.itemWho}>
            <Users aria-hidden />
            Only {who}
          </p>
        ) : null}
        {item.note ? (
          <p className={styles.itemNote}>
            <TriangleAlert aria-hidden />
            {item.note}
          </p>
        ) : null}
        {item.source === 'template' || pickedFor ? (
          <p className={styles.itemSuggested}>
            <Sparkles aria-hidden />
            {item.source === 'template' ? 'Suggested by FairVoyage' : 'Added by FairVoyage'}
            {pickedFor ? ` · picked for ${pickedFor.name} (${item.pickedFor!.interest})` : ''}
          </p>
        ) : null}
        {item.links.length > 0 || solved.length > 0 ? (
          <div className={styles.itemChips}>
            {item.links.map((link) => (
              <ExternalLinkButton key={link.url} href={link.url} size="sm">
                {link.label}
              </ExternalLinkButton>
            ))}
            {solved.map((conflict) => (
              <Chip key={conflict.id} size="sm" variant="green" icon={<CircleCheck aria-hidden />} title="Solved by this item">
                {conflict.title}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>
    </li>
  );
}
