// Which engine picked something up: the demo rules, a live model, or the
// demo rules standing in for a live model ("Basic mode used", SPEC 7.1).
import { Sparkles } from 'lucide-react';
import type { SourceRef } from '@fairvoyage/shared';
import { useAIInfo } from '../../api/hooks';
import { AIBadge, Notice } from '../../design/components';
import styles from './ChatSheet.module.css';

export interface EngineNoteProps {
  engine: SourceRef['engine'];
  /** What the person should do about it ("its owner confirms it", "check before booking"). */
  hint?: string;
}

export function EngineNote({ engine, hint = 'It can be wrong, so its owner confirms it.' }: EngineNoteProps) {
  const { data: info } = useAIInfo();
  const live = info?.mode === 'anthropic' || info?.mode === 'openai-compatible';

  if (live && engine !== 'ai') {
    return (
      <Notice tone="neutral" title="Basic mode used">
        FairVoyage's built-in rules read this message, not Live AI. That happens when Live AI is slow or not available, or when the message came in before it was switched on. {hint}
      </Notice>
    );
  }
  const by = engine === 'ai' ? `Live AI${info?.model ? ` (${info.model})` : ''}` : "FairVoyage's demo rules";
  return (
    <p className={styles.engine}>
      <Sparkles aria-hidden />
      <span>
        Picked up by {by}. {hint}
      </span>
      <AIBadge />
    </p>
  );
}
