import { Content } from 'antd/es/layout/layout';
import { Image, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { PROJECT_OPEN_STAGE } from '../../../../../../shared/projectOpenProgress';

import imageGBA from '@/img/defaultImgIcon.png';
import { useI18n } from '@/i18n/I18n';

const SplashScreen = ({ loadingProject = false }: { loadingProject?: boolean }) => {
  const { t } = useI18n();
  const [progress, setProgress] = useState(0);
  const notifyStartupSplashReady = () => {
    if (loadingProject) return;
    // Give Chromium a frame to paint the splash before making the window visible.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => window.electronAPI?.send?.('startup-splash-ready', null));
    });
  };
  useEffect(() => {
    if (!loadingProject) return;
    const unsubscribe = window.electronAPI?.subscribe?.('project-loading-progress', (_event: unknown, stage: number) => setProgress(stage));
    window.electronAPI?.send?.('project-loading-mounted', null);
    return unsubscribe;
  }, [loadingProject]);
  return (
    <Content className="splash-screen" data-testid={loadingProject ? 'project-loading' : undefined} style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      flexDirection: 'column',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      backgroundColor: 'transparent',
      zIndex: 9999
    }}>
      <Image
        src={imageGBA}
        alt=""
        onLoad={notifyStartupSplashReady}
        onError={notifyStartupSplashReady}
        preview={false} style={{
          width: 'min(400px, 80vw)',
          height: 'auto',
        }} />
      {loadingProject ? (
        <progress aria-label={t('project.loading')} value={progress} max={PROJECT_OPEN_STAGE.editorReady} style={{ width: 'min(280px, 70vw)', marginTop: 10 }} />
      ) : <Typography style={{
        marginTop: '10px',
        fontSize: '20px',
        color: '#808080',
      }}>
        {t('launcher.welcome')}
      </Typography>}
    </Content>
  );
};

export default SplashScreen;
