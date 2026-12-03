import { useEffect, useRef } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { onApiError } from '../api/hooks';
import { OverlayProvider, ToastProvider, useToast } from '../design/components';
import { paths } from '../paths';
import { useOnboarded } from '../state/onboarding';
import { AboutAIProvider } from './AboutAI';
import { DemoToolbar } from './DemoToolbar';
import { PhoneFrame } from './PhoneFrame';

/**
 * Root route element: overlay host, toasts and the About AI sheet, the phone frame with
 * the demo toolbar, and the first-run redirect to /welcome (localStorage fv.onboarded).
 */
export function RootLayout() {
  return (
    <OverlayProvider>
      <ToastProvider>
        <AboutAIProvider>
          <PhoneFrame toolbar={<DemoToolbar />}>
            <ApiErrorHandler />
            <OnboardingGate />
          </PhoneFrame>
        </AboutAIProvider>
      </ToastProvider>
    </OverlayProvider>
  );
}

/** Sends first-time visitors to the welcome steps; everyone else sees the page. */
function OnboardingGate() {
  const onboarded = useOnboarded();
  const location = useLocation();
  if (!onboarded && location.pathname !== paths.welcome) {
    return <Navigate to={paths.welcome} replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}

/**
 * Reacts to API errors that concern the whole app:
 * - 403 not_member: the persona is not in this trip, so go back to the trips list;
 * - 400 unknown_member: the remembered persona no longer exists; the client already switched to Alex.
 */
function ApiErrorHandler() {
  const navigate = useNavigate();
  const toast = useToast();
  const lastMessage = useRef<{ text: string; at: number } | null>(null);

  useEffect(
    () =>
      onApiError(({ error }) => {
        const say = (text: string) => {
          // Several requests can fail for the same reason at once; show it once.
          const now = Date.now();
          if (lastMessage.current && lastMessage.current.text === text && now - lastMessage.current.at < 2000) return;
          lastMessage.current = { text, at: now };
          toast.error(text);
        };
        if (error.code === 'not_member') {
          say(error.message);
          navigate(paths.trips, { replace: true });
        } else if (error.code === 'unknown_member') {
          say('That person is no longer in the demo, so you are viewing as Alex.');
        }
      }),
    [navigate, toast],
  );
  return null;
}
