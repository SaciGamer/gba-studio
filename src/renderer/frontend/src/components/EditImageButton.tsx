import React, { useState } from 'react';
import { App, Button, Flex, Typography } from 'antd';
import { EditOutlined } from '@/components/common/EditorIcons';
import { useI18n } from '@/i18n/I18n';

export default function EditImageButton({ source }: { source: string }) {
  const { t } = useI18n();
  const { message } = App.useApp();
  const [opening, setOpening] = useState(false);
  const edit = async () => {
    setOpening(true);
    try {
      const result = await window.electronAPI.editImage(source);
      if (!result?.success) message.error(t(`imageEditor.${result?.error ?? 'launchFailed'}`));
    } catch { message.error(t('imageEditor.launchFailed')); }
    finally { setOpening(false); }
  };
  return <Flex vertical gap={4} style={{ width: '100%' }}>
    <Button block aria-label={t('imageEditor.edit')} icon={<EditOutlined />} loading={opening} onClick={() => void edit()}>{t('imageEditor.edit')}</Button>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t('imageEditor.hint')}</Typography.Text>
  </Flex>;
}
