import { registerImageSources } from '@/utils/localAssetUrl';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Flex, Modal, Radio, Typography } from 'antd';
import { useI18n } from '@/i18n/I18n';
import useAppContexts from '@/providers/contexts/AppContexts';
import { defaultPalettes } from '../paletteLibrary';
import type { ImageCatalogResponse, ImageRevision } from '../../../../../../shared/pixelImage/contracts';
import { imageProblem } from '../../../../../../shared/pixelImage/requirements';
import { useImageSession } from './ImageContext';
import { type Drawing, type ImageOpenOptions } from './ImageSession';
import ImageWorkspace from './ImageWorkspace';
import { buildRemaps, layoutRemap } from './imageUses';
import { GbaImageNotice, NewImageDialog } from './NewImageDialog';
import { ImagePreview } from './Preview';
import { usePixelText } from './controls';
import './image.css';

type Review = { images: ImageRevision[]; done: (value: boolean) => void };

function SaveReview({ review }: { review: Review }) {
  const { t } = useI18n(), p = usePixelText();
  const session = useImageSession();
  const [choices, choose] = useState<Record<string, 'gbaimage' | 'bmp'>>({});
  const [ready, setReady] = useState<ReadonlySet<string>>(() => new Set());
  const onReady = useCallback((revision: string) => {
    setReady(previous => previous.has(revision) ? previous : new Set(previous).add(revision));
  }, []);
  const waiting = review.images.some(image => !ready.has(image.revision));
  const approve = () => {
    if (waiting) return;
    const targets = review.images.map(image => session.items.get(image.document.assetId));
    if (targets.some((item, i) => item?.current !== review.images[i])) {
      session.error(new Error('pixelImage.conflict')); review.done(false); return;
    }
    try {
      session.convertMany(targets.map(item => ({ item: item!, storage: choices[item!.id] ?? 'gbaimage' })));
      review.done(true);
    } catch (error) { session.error(error); }
  };
  return <Modal open width={650} title={p('review')} cancelText={t('common.cancel')} okText={p('saveProject')}
    okButtonProps={{ disabled: waiting, loading: waiting }} onOk={approve} onCancel={() => review.done(false)} maskClosable={false} className="pixel-modal">
    <div className="pixel-form">
      <Alert type="warning" showIcon message={p('loss')} />
      {review.images.map(image => {
        const id = image.document.assetId;
        return <div key={id} className="pixel-review">
          <ImagePreview image={image} label={p('flatPreview')} onReady={onReady} />
          <section>
            <Typography.Text strong>{image.filename}</Typography.Text>
            <Radio.Group value={choices[id] ?? 'gbaimage'} onChange={e => choose({ ...choices, [id]: e.target.value })}>
              <Radio value="gbaimage">{p('layered')} (.gbaimage)</Radio>
              <Radio value="bmp">{p('toBmp')}</Radio>
            </Radio.Group>
          </section>
        </div>;
      })}
      {review.images.some(image => choices[image.document.assetId] !== 'bmp') && <GbaImageNotice />}
    </div>
  </Modal>;
}

function Recovery() {
  const session = useImageSession();
  const p = usePixelText();
  const [loading, setLoading] = useState('');
  const [later, setLater] = useState(false);
  const pending = session.info?.recoveries ?? [];
  if (later || !pending.length || session.create) return null;
  return <Modal open width={640} title={p('recovery')} footer={<Button onClick={() => setLater(true)}>{p('later')}</Button>}
    onCancel={() => setLater(true)} maskClosable={false} className="pixel-modal">
    {pending.map(entry => {
      const { id, name, conflict } = entry;
      const handle = async (discard: boolean) => {
        setLoading(id);
        try {
          if (discard) {
            await session.request('discard', { id, revision: entry.revision });
            session.removeRecovery(id);
          } else {
            await session.recover(id, conflict);
            if (!conflict) await session.open({ id, origin: { view: 'images' } });
          }
        } catch (e) { session.error(e); } finally { setLoading(''); }
      };
      return <div key={id} className="pixel-review">
        {entry.preview ? <img className="pixel-fitted pixel-checker" alt={name} src={entry.preview} /> : <span />}
        <section>
          <strong>{name}</strong>
          <Typography.Text type="secondary">{p('folder.' + entry.folder)} · {new Date(entry.timestamp).toLocaleString()}</Typography.Text>
          {conflict && <Typography.Text type="warning">{p('conflict')}</Typography.Text>}
          <Flex wrap gap={4}>
            <Button type="primary" disabled={!!loading} loading={loading === id} onClick={() => void handle(false)}>
              {p(conflict ? 'recoverCopy' : 'recover')}
            </Button>
            <Button danger disabled={!!loading} onClick={() => void handle(true)}>{p('discard')}</Button>
          </Flex>
        </section>
      </div>;
    })}
  </Modal>;
}

export default function ImageHost({ view }: { view: number }) {
  const session = useImageSession();
  const app = useAppContexts();
  const { palettes, setSettingUtils } = app;
  const consumers = useRef(app);
  consumers.current = app;
  const { message, modal } = App.useApp();
  const { t } = useI18n(), p = usePixelText();
  const [review, setReview] = useState<Review>();
  const reviewing = useRef<Review>();
  const project = session.info?.session;
  const current = useRef({ t, p, message, modal, view });
  current.current = { t, p, message, modal, view };
  const library = palettes.palettes.length ? palettes.palettes : defaultPalettes;

  useEffect(() => {
    if (!window.electronAPI.imageEditor) return;
    const generations = new Map<string, number>();
    session.report = ({ message: key, image, detail }) => {
      const { t, message } = current.current;
      const localized = key.startsWith('pixelImage.') ? t(key) : t('pixelImage.operationFailed');
      void message.error({ key: key + image, duration: 6,
        content: [image, localized, detail].filter(Boolean).join(' · ') });
    };
    session.buildRemaps = () => buildRemaps(session, consumers.current);
    session.remap = (before, after) => {
      const data = consumers.current;
      const next = layoutRemap(session, before, after, data);
      if (next.spriteResources !== data.spriteResources) data.setSpriteResources(next.spriteResources);
      if (next.backgrounds !== data.backgrounds) data.setBackgrounds(next.backgrounds);
      if (next.settings !== data.settings) data.setSettings(next.settings);
      if (next.scenes !== data.scenes) {
        data.setScenes(next.scenes);
        const selected = next.scenes.find(scene => scene.id === data.elementSelected?.id);
        if (selected) data.setElementSelected(selected);
      }
    };
    session.validate = (item: Drawing) => {
      const image = item.current;
      if (!image) return true;
      try {
        const problem = imageProblem(image.folder, image.document);
        if (problem) throw new Error('pixelImage.' + problem);
        return true;
      } catch (error) { session.error(error, item); return false; }
    };
    session.review = items => new Promise<boolean>(resolve => {
      if (reviewing.current) { resolve(false); return; }
      window.electronAPI.reviewingImageSave?.(true);
      const done = (ok: boolean) => {
        reviewing.current = undefined; setReview(undefined);
        window.electronAPI.reviewingImageSave?.(false);
        resolve(ok);
      };
      reviewing.current = { images: items.map(item => item.current!), done };
      setReview(reviewing.current);
    });
    session.notify = ({ folder, session: project }) => {
      window.dispatchEvent(new Event('gba-studio:image-revision'));
      if (folder !== 'backgrounds' && folder !== 'backgrounds-hd') return;
      const generation = (generations.get(folder) ?? 0) + 1;
      generations.set(folder, generation);
      void window.electronAPI.fetchImages(folder).then((response: ImageCatalogResponse) => {
        if (project && project !== session.info?.session || generations.get(folder) !== generation) return;
        const { fileImages, localPath } = response;
        if (response.status !== 'success' || !fileImages || !localPath) return;
        registerImageSources(response);
        setSettingUtils(previous => folder === 'backgrounds'
          ? { ...previous, images: fileImages, localImagePath: localPath }
          : { ...previous, imagesHD: fileImages, localImagePathHD: localPath });
      }).catch(session.error);
    };
    const onRequest = (event: Event) => {
      const { t, p, modal, view } = current.current;
      const options = { ...(event as CustomEvent<ImageOpenOptions>).detail };
      if (!session.active) options.origin ??= { view: view === 4 ? 'images' : 'other' };
      void session.open(options).catch(error => {
        if (options.create || error.message === 'pixelImage.stale') { session.error(error); return; }
        modal.confirm({ title: p('openFailed'), content: <Flex vertical gap={8}>
          {t(error.message)}
          <Button onClick={() => void session.request('reveal', { id: options.id, source: options.source }).catch(session.error)}>
            {p('reveal')}
          </Button>
        </Flex>, okText: p('backup'), cancelText: t('common.cancel'),
        onOk: () => session.restoreBackup(options).catch(session.error) });
      });
    };
    window.addEventListener('gba-studio:open-image', onRequest);
    const disconnect = session.connect(window.electronAPI.imageEditor);
    return () => {
      window.removeEventListener('gba-studio:open-image', onRequest);
      disconnect();
      session.buildRemaps = session.remap = undefined;
      generations.clear();
      reviewing.current?.done(false);
    };
  }, [session, setSettingUtils]);

  useEffect(() => {
    if (!project) return;
    session.setPalettes(library);
    void session.request('palettes', library).then(changed => {
      if (changed && session.info?.session === project) window.dispatchEvent(new Event('gba-studio:image-revision'));
    }).catch(session.error);
  }, [library, session, project]);

  return <>
    {session.active && session.focused?.current && !session.createdFromOutside &&
      <ImageWorkspace inline={view === 4 && session.origin?.view === 'images'} />}
    {session.create && <NewImageDialog key={session.create} folder={session.create} />}
    {review && <SaveReview review={review} />}
    <Recovery key={project} />
  </>;
}
