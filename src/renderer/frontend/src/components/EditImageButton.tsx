import React, { useEffect, useRef, useState } from 'react';
import { App, Button, Flex, Typography } from 'antd';
import { EditOutlined } from '@/components/common/EditorIcons';
import { useI18n } from '@/i18n/I18n';
import { requestImage } from './resourceEditors/image/ImageContext';
import type { ImageOrigin } from './resourceEditors/image/ImageSession';

export default function EditImageButton({ source, origin }: { source: string; origin?: ImageOrigin }) {
  const { t } = useI18n();
  const { message, modal } = App.useApp();
  const [opening, setOpening] = useState(false);
  const [external, setExternal] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let live = true;
    let version = 0;
    const refresh = async () => {
      const current = ++version;
      const preferences = await window.electronAPI.loadPreferences?.();
      if (live && current === version) setExternal(!!preferences?.imageEditorPath);
    };
    void refresh();
    const cleanup = window.electronAPI.subscribe?.('preferences-updated', refresh);
    return () => { live = false; if (typeof cleanup === 'function') cleanup(); };
  }, []);
  const edit = async (internal = false) => {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    try {
      const result = await window.electronAPI.editImage(source, internal);
      if (result?.success) {
        if (result.mode === 'internal') requestImage({ id: result.id, source, origin, session: result.session });
      } else if (result?.error === 'invalidExecutable' || result?.error === 'launchFailed') {
        const dialog = modal.confirm({
          title: t('imageEditor.' + result.error),
          okText: t('pixelImage.openInternal'), cancelText: t('common.cancel'),
          content: <Button type="link" onClick={() => {
            dialog.destroy();
            window.dispatchEvent(new Event('gba-studio:preferences'));
          }}>{t('pixelImage.preferences')}</Button>,
          onOk: () => edit(true),
        });
      } else message.error(t('imageEditor.' + (result?.error ?? 'launchFailed')));
    } catch { message.error(t('imageEditor.launchFailed')); }
    finally { pending.current = false; setOpening(false); }
  };
  return <Flex vertical gap={4} style={{ width: '100%' }}>
    <Button block aria-label={t('imageEditor.edit')} icon={<EditOutlined />} loading={opening} onClick={() => void edit()}>{t('imageEditor.edit')}</Button>
    {external && <Button block size="small" type="link" disabled={opening} onClick={() => void edit(true)}>{t('pixelImage.internal')}</Button>}
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t('imageEditor.hint')}</Typography.Text>
  </Flex>;
}
