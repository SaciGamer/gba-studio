import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Dropdown, Empty, Input, Tooltip, Typography } from 'antd';
import { ChevronDown, ChevronRight, ImagePlus, Layers, Plus, Upload, X } from 'lucide-react';
import PanelSearchButton, { usePanelActionTooltip } from '@/components/common/PanelSearchButton';
import { useI18n } from '@/i18n/I18n';
import { fetchCachedProjectImages, projectImageUrl } from '@/utils/projectAssetCache';
import {
  imageAssetFilename, imageAssetStem, type ImageAssetFolder, type ImageAssetIdentity,
} from '../../../../../../shared/imageAssetIdentity';
import { ImageContext, requestImage, useImageController, useImageSession } from './ImageContext';
import { isDirty } from './ImageSession';
import { IconButton, usePixelText } from './controls';
import { imageFolders, imageLibraryFolders } from './presets';

export function ImageLibraryActions({ folder = 'backgrounds' }: { folder?: ImageAssetFolder }) {
  const p = usePixelText();
  const headerActionTooltip = usePanelActionTooltip();
  return <>
    <Tooltip {...headerActionTooltip} title={p('new')}>
      <Button type="text" size="small" aria-label={p('new')} icon={<Plus size="1em" aria-hidden />} onClick={() => requestImage({ create: folder })} />
    </Tooltip>
    <Dropdown trigger={['click']} menu={{ items: [
      { key: 'raster', label: p('importRaster') },
      { key: 'gbaimage', label: p('layered') + ' (.gbaimage)' },
    ], onClick: ({ key }) => requestImage({ create: folder, import: key as 'raster' | 'gbaimage' }) }}>
      <Tooltip {...headerActionTooltip} title={p('import')}>
        <Button type="text" size="small" aria-label={p('import')} aria-haspopup="menu" icon={<Upload aria-hidden size="1em" />} />
      </Tooltip>
    </Dropdown>
  </>;
}

type Entry = ImageAssetIdentity & { url: string };

function ImageRow({ id, entry }: { id: string; entry?: Entry }) {
  const session = useImageController();
  const p = usePixelText();
  const item = session.items.get(id);
  const image = item?.current;
  const filename = image?.filename ?? (entry && imageAssetFilename(entry));
  if (!filename) return null;
  const source = (image && session.thumbnails.get(id)) ?? entry?.url;
  const layered = (image?.storage ?? entry?.sourceKind) === 'gbaimage';
  return <button type="button" className="pixel-library-row" aria-current={session.active && session.focus === id}
    onClick={() => requestImage({ id })}>
    {source ? <img className="pixel-checker" src={source} alt="" loading={entry ? 'lazy' : undefined} /> : <ImagePlus size={20} />}
    <span>{imageAssetStem(filename)}</span>
    {layered && <Layers size={14} aria-label={p('layered')} />}
    {item && isDirty(item) && <strong aria-label={p('pending')}>●</strong>}
  </button>;
}

function PendingRows({ permanent }: { permanent: ReadonlySet<string> }) {
  const session = useImageSession(), p = usePixelText();
  const items = [...session.items.values()].filter(item => item.current && isDirty(item) && !permanent.has(item.id));
  if (!items.length) return null;
  return <div className="pixel-open">
    <Typography.Text type="secondary">{p('editing')}</Typography.Text>
    {items.map(item => <ImageRow key={item.id} id={item.id} />)}
  </div>;
}

export function PendingImages({ permanent }: { permanent: ReadonlySet<string> }) {
  return useContext(ImageContext) ? <PendingRows permanent={permanent} /> : null;
}

function ImageIndicator({ id }: { id: string }) {
  const session = useImageSession(), p = usePixelText();
  const item = session.items.get(id);
  return item && isDirty(item) ? <strong className="pixel-list-dirty" aria-label={p('pending')}> ●</strong> : null;
}

export function ImageDirtyMark({ id }: { id: string }) {
  return useContext(ImageContext) ? <ImageIndicator id={id} /> : null;
}

export function ImageLibrary() {
  const session = useImageSession(), p = usePixelText(), { t } = useI18n();
  const [entries, setEntries] = useState<Entry[]>([]);
  const scroll = useRef<HTMLDivElement>(null);
  const { browsing } = session;
  const [search, setSearch] = useState(browsing.search);
  const [searchOpen, setSearchOpen] = useState(!!browsing.search);
  const filter = (value: string) => {
    browsing.search = value;
    setSearch(value);
  };
  const [collapsed, setCollapsed] = useState(browsing.collapsed);
  const restore = useRef(true);
  const toggle = (id: string) => {
    browsing.collapsed = collapsed.includes(id) ? collapsed.filter(name => name !== id) : [...collapsed, id];
    setCollapsed(browsing.collapsed);
  };

  useEffect(() => {
    let generation = 0;
    const load = async () => {
      const number = ++generation;
      const scope = session.info?.session ?? '';
      const result = await Promise.all(imageFolders.map(async folder => {
        const response = await fetchCachedProjectImages(folder, scope);
        if (response.status !== 'success' || !response.assets) return [] as Entry[];
        return (response.assets as ImageAssetIdentity[]).map(asset => ({
          ...asset, url: projectImageUrl(response, imageAssetFilename(asset)),
        }));
      }));
      if (generation !== number) return;
      const assets = result.flat();
      session.catalog = assets;
      setEntries(assets.filter(asset => imageLibraryFolders.includes(asset.folder)));
      session.update();
    };
    const reload = () => void load().catch(session.error);
    reload(); window.addEventListener('gba-studio:assets-reloaded', reload);
    return () => { generation++; window.removeEventListener('gba-studio:assets-reloaded', reload); };
  }, [session]);
  useLayoutEffect(() => {
    if (!restore.current || !entries.length || !scroll.current) return;
    scroll.current.scrollTop = browsing.scroll;
    restore.current = false;
  }, [entries, browsing]);
  const matches = (value: string) => value.toLowerCase().includes(search.trim().toLowerCase());
  const temporary = [...session.items.values()].filter(item => item.current && !session.hiddenEntries.has(item.id) &&
    !entries.some(row => row.id === item.id) && matches(item.current.filename));
  const groups = imageLibraryFolders.map(folder => ({
    folder, rows: entries.filter(entry => entry.folder === folder && matches(imageAssetFilename(entry))),
  })).filter(group => group.rows.length);
  const header = (id: string, title: string, count: number) => {
    const Icon = collapsed.includes(id) ? ChevronRight : ChevronDown;
    return <button type="button" className="pixel-group" onClick={() => toggle(id)} aria-expanded={!collapsed.includes(id)}>
      <Icon size={14} /><span>{title}</span><small>{count}</small>
    </button>;
  };
  return <div className="pixel-library">
    <header className="pixel-library-actions">
      <Typography.Text strong ellipsis>{t('imageEditor.title').toUpperCase()}</Typography.Text>
      <ImageLibraryActions folder={session.focused?.current?.folder} />
      <PanelSearchButton label={p('search')} open={searchOpen} onToggle={() => {
        if (searchOpen) filter('');
        setSearchOpen(!searchOpen);
      }} />
    </header>
    {searchOpen && <div className="pixel-library-search">
      <Input autoFocus allowClear size="small" aria-label={p('search')} placeholder={p('search')} value={search}
        onChange={event => filter(event.target.value)} />
    </div>}
    <div ref={scroll} className="pixel-scroll" onScroll={e => { browsing.scroll = e.currentTarget.scrollTop; }}>
      {!!temporary.length && <>
        {header('editing', p('editing'), temporary.length)}
        {!collapsed.includes('editing') && temporary.map(item => <div className="pixel-temporary" key={item.id}>
          <ImageRow id={item.id} />
          <IconButton size="small" icon={X} label={p('removeTemporary')}
            onClick={() => { session.hiddenEntries.add(item.id); session.update(); }} />
        </div>)}
      </>}
      {groups.map(({ folder, rows }) => <section key={folder}>
        {header(folder, p('folder.' + folder), rows.length)}
        {!collapsed.includes(folder) && rows.map(entry => <ImageRow key={entry.id} id={entry.id} entry={entry} />)}
      </section>)}
      {!temporary.length && !groups.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={p('noResults')} />}
    </div>
  </div>;
}
