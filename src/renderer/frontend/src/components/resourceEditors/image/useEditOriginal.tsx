import React from 'react';
import { App, Button, Flex, Typography } from 'antd';
import { useI18n } from '@/i18n/I18n';
import { rasterizeLayer } from '../../../../../../shared/pixelImage/layers';
import { walkLayers, type PaintLayer } from '../../../../../../shared/pixelImage/model';
import type { ImageRevision } from '../../../../../../shared/pixelImage/contracts';
import { useImageController } from './ImageContext';
import { usePixelText } from './controls';

export function useEditOriginal() {
  const { modal } = App.useApp();
  const session = useImageController();
  const { t } = useI18n(), p = usePixelText();
  return (image: ImageRevision, layer: PaintLayer) => {
    const { link } = layer;
    const open = async () => {
      if (link?.assetId) await session.open({ id: link.assetId });
      else if (link?.path) await session.request('editLinked', { path: link.path });
    };
    const uses = [...session.items.values()].flatMap(({ current }) =>
      link && current && [...walkLayers(current.document.layers)].some(entry => entry.kind === 'pixels' &&
        entry.link && (link.assetId ? entry.link.assetId === link.assetId : entry.link.path === link.path))
        ? [current.filename] : []);
    const prompt = modal.confirm({
      title: p(link ? 'linkedLayer' : 'textLayer'), okText: p(link ? 'embed' : 'rasterize'), cancelText: t('common.cancel'),
      content: link ? <Flex vertical gap={8}>
        <Typography.Text copyable>{link.path ?? link.name}</Typography.Text>
        <Typography.Text>{p('linkedUses', { names: uses.join(', ') })}</Typography.Text>
        <Button onClick={() => { prompt.destroy(); void open().catch(session.error); }}>{p('editOriginal')}</Button>
      </Flex> : layer.name,
      onOk: () => {
        if (session.focused?.current === image) {
          try { session.change(rasterizeLayer(image.document, layer.id)); }
          catch (error) { session.error(error); }
        }
      },
    });
  };
}
