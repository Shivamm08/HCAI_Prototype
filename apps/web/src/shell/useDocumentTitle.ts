import { useEffect } from 'react';
import { FAIRVOYAGE_NAME } from '@fairvoyage/shared';

/** Sets the browser tab title: "Chat · Japan Trip · FairVoyage". */
export function useDocumentTitle(...parts: (string | undefined | false)[]): void {
  const title = [...parts.filter(Boolean), FAIRVOYAGE_NAME].join(' · ');
  useEffect(() => {
    document.title = title;
  }, [title]);
}
