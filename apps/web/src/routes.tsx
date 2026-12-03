import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { ChatPage } from './features/chat/ChatPage';
import { ConflictPage } from './features/decide/ConflictPage';
import { DecidePage } from './features/decide/DecidePage';
import { PollPage } from './features/decide/PollPage';
import { IdeasPage } from './features/ideas/IdeasPage';
import { WelcomePage } from './features/onboarding/WelcomePage';
import { ComparePage } from './features/plan/ComparePage';
import { PlanPage } from './features/plan/PlanPage';
import { PlanVersionPage } from './features/plan/PlanVersionPage';
import { AboutAIPage } from './features/profile/AboutAIPage';
import { PermissionsPage } from './features/profile/PermissionsPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { NewTripPage } from './features/trips/NewTripPage';
import { TripsPage } from './features/trips/TripsPage';
import { AppLayout } from './shell/AppLayout';
import { NotFoundPage } from './shell/NotFoundPage';
import { RootLayout } from './shell/RootLayout';
import { RouteError } from './shell/RouteError';
import { TripLayout } from './shell/TripLayout';
import { TripRoot } from './shell/TripRoot';

// All routes of SPEC section 2.
//
// RootLayout          phone frame, demo toolbar, toasts, About AI sheet, first-run redirect
// ├─ AppLayout        bottom navigation (Trips · Profile)
// ├─ TripRoot         loads /api/trips/:tripId and provides useTripContext()
// │  ├─ TripLayout    trip top bar, Chat · Ideas · Decide · Plan tabs, stage line, banner slot
// │  └─ detail pages  focused screens with their own top bar (no tabs)
// └─ other pages      welcome, new trip, permissions, About AI (no bottom navigation)

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to="/trips" replace /> },
      { path: 'welcome', element: <WelcomePage /> },
      {
        element: <AppLayout />,
        children: [
          { path: 'trips', element: <TripsPage /> },
          { path: 'profile', element: <ProfilePage /> },
        ],
      },
      { path: 'trips/new', element: <NewTripPage /> },
      {
        path: 'trips/:tripId',
        element: <TripRoot />,
        children: [
          { index: true, element: <Navigate to="chat" replace /> },
          {
            element: <TripLayout />,
            children: [
              { path: 'chat', element: <ChatPage /> },
              { path: 'ideas', element: <IdeasPage /> },
              { path: 'decide', element: <DecidePage /> },
              { path: 'plan', element: <PlanPage /> },
            ],
          },
          { path: 'decide/conflicts/:conflictId', element: <ConflictPage /> },
          { path: 'decide/polls/:pollId', element: <PollPage /> },
          { path: 'plan/v/:version', element: <PlanVersionPage /> },
          { path: 'plan/compare/:from/:to', element: <ComparePage /> },
        ],
      },
      { path: 'profile/permissions', element: <PermissionsPage /> },
      { path: 'about-ai', element: <AboutAIPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes, {
  future: {
    v7_relativeSplatPath: true,
    v7_fetcherPersist: true,
    v7_normalizeFormMethod: true,
    v7_partialHydration: true,
    v7_skipActionErrorRevalidation: true,
  },
});
