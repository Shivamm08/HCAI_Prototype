import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import styles from './RouteError.module.css';

/**
 * Last-resort screen when a page crashes while rendering. It does not rely on any
 * provider, because the providers may be what failed.
 */
export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Unknown error';

  useEffect(() => {
    console.error('[web] A screen failed to render:', error);
  }, [error]);

  return (
    <div className={styles.page} role="alert">
      <div className={styles.card}>
        <h1 className={styles.title}>Something went wrong</h1>
        <p className={styles.text}>This screen could not be shown. Your trips are safe on the server.</p>
        <p className={styles.detail}>{message}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => window.location.reload()}>
            Reload
          </button>
          <a className={styles.secondary} href="/trips">
            Go to trips
          </a>
        </div>
      </div>
    </div>
  );
}
