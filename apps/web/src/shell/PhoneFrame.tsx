import type { ReactNode } from 'react';
import { BatteryFull, Signal, Wifi } from 'lucide-react';
import { useOverlayTargets } from '../design/components';
import styles from './PhoneFrame.module.css';

export interface PhoneFrameProps {
  /** Shown above the phone on desktop only (the demo toolbar). */
  toolbar?: ReactNode;
  children: ReactNode;
}

/**
 * On desktop (500px and wider) the app sits in a 390×844 phone frame, centred, with the demo
 * toolbar above it. On narrow screens it fills the viewport and the toolbar is hidden.
 * Sheets and toasts render into the overlay layer inside the frame.
 */
export function PhoneFrame({ toolbar, children }: PhoneFrameProps) {
  const { hostRef, appRootRef } = useOverlayTargets();
  return (
    <div className={styles.page}>
      {toolbar ? <div className={styles.toolbar}>{toolbar}</div> : null}
      <div className={styles.device}>
        <div className={styles.screen}>
          <div className={styles.statusBar} aria-hidden>
            <span className={styles.clock}>9:41</span>
            <span className={styles.statusIcons}>
              <Signal />
              <Wifi />
              <BatteryFull />
            </span>
          </div>
          <div ref={appRootRef} className={styles.app}>
            {children}
          </div>
          <div ref={hostRef} className={styles.overlays} />
        </div>
      </div>
    </div>
  );
}
