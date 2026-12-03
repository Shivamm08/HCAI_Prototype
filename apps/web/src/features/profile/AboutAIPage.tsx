// See SPEC 3.8. "How FairVoyage's AI works". The shared content lives in shell/AboutAI.tsx, so this page and
// the sheet that opens from every AI badge say the same thing; the page adds the persona's own AI switch.
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useProfile } from '../../api/hooks';
import { Card, ListRow, PageHeader, TopBar, cx } from '../../design/components';
import { paths } from '../../paths';
import { AboutAIContent } from '../../shell/AboutAI';
import { Screen } from '../../shell/Screen';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import styles from './Profile.module.css';

export function AboutAIPage() {
  useDocumentTitle("How FairVoyage's AI works");
  const navigate = useNavigate();
  const { data: profile } = useProfile();
  // Back returns to wherever the page was opened from; a direct visit goes to Profile.
  const goBack = () => {
    const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (index > 0) navigate(-1);
    else navigate(paths.profile);
  };
  const on = profile ? profile.permissions.aiProcessing && profile.permissions.chat : undefined;

  return (
    <Screen header={<TopBar back={goBack} backLabel="Back" backAriaLabel="Go back" />}>
      <PageHeader title="How FairVoyage's AI works" sub="It suggests; you and your group decide." />
      {on === undefined ? null : (
        <Card as="ul" padding="none">
          <ListRow
            as="li"
            to={paths.permissions}
            leading={<span className={cx(styles.tile, on ? styles['tile-green'] : styles['tile-sand'])}>{on ? <ShieldCheck aria-hidden /> : <ShieldOff aria-hidden />}</span>}
            title={on ? 'AI processing is on for you' : 'AI processing is off for you'}
            align="top"
          >
            <span className={styles.rowText}>
              {on ? 'FairVoyage reads your trip chats. Change it in Data permissions.' : 'Your messages are not read. Turn it on in Data permissions.'}
            </span>
          </ListRow>
        </Card>
      )}
      <AboutAIContent />
    </Screen>
  );
}
