import { RouterProvider } from 'react-router-dom';
import { router } from './routes';
import { PersonaProvider } from './state/persona';

/** Persona state around the router; everything else is set up by the root route (shell/RootLayout). */
export function App() {
  return (
    <PersonaProvider>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
    </PersonaProvider>
  );
}
