import { Compass } from 'lucide-react';
import { ButtonLink, EmptyState } from '../design/components';
import { paths } from '../paths';
import { Screen } from './Screen';
import { useDocumentTitle } from './useDocumentTitle';

/** Unknown client routes. */
export function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <Screen>
      <EmptyState
        icon={<Compass />}
        tone="neutral"
        title="This page doesn't exist"
        action={
          <ButtonLink to={paths.trips} variant="primary">
            Go to trips
          </ButtonLink>
        }
      >
        The link may be old, or the trip was removed when the demo was reset.
      </EmptyState>
    </Screen>
  );
}
