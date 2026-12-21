import React, { useEffect, useState } from 'react';
import { Alert, App, Flex, Input, Modal, Radio, Select, Tabs, Typography } from 'antd';
import { Copy, Pencil, Trash2 } from 'lucide-react';
import { useI18n } from '@/i18n/I18n';
import useAppContexts from '@/providers/contexts/AppContexts';
import { defaultPalettes } from '../paletteLibrary';
import { useImageSession } from './ImageContext';
import { IconButton, NumberField, usePixelText } from './controls';
import { imageFolders, presetFor, presets } from './presets';
import { type ImageAssetFolder, imageAssetStem } from '../../../../../../shared/imageAssetIdentity';
import { copyDocument, createDocument, defaultColors, MODES, newId, type ImageRecipe, type PixelDocument } from '../../../../../../shared/pixelImage/model';
import { availableName, profilesFor, proposeName, validDimensions } from '../../../../../../shared/pixelImage/requirements';
import { storageBytes, withAlpha } from '../../../../../../shared/pixelImage/surface';
import { hexColor, parseColor, setPaletteBlock, switchMode } from '../../../../../../shared/pixelImage/palette';
import { resizeDocument } from '../../../../../../shared/pixelImage/layers';
import type { Storage } from '../../../../../../shared/pixelImage/contracts';

export function GbaImageNotice() {
  const p = usePixelText();
  return <Alert showIcon type="info" message={p('nativeInfo')} />;
}

export function NewImageDialog({ folder }: { folder: ImageAssetFolder }) {
  const session = useImageSession();
  const { palettes } = useAppContexts();
  const { t } = useI18n(), p = usePixelText();
  const { modal } = App.useApp();
  const source = session.pendingCopy;
  const projectPalettes = palettes.palettes.length ? palettes.palettes : defaultPalettes;
  const [recipe, setRecipe] = useState<ImageRecipe>(() => {
    const preset = presetFor(folder, session.origin?.frame);
    return source ? { ...preset, width: source.document.width, height: source.document.height,
      outputProfile: profilesFor(folder).includes(source.document.outputProfile) ? source.document.outputProfile : preset.outputProfile, mode: source.document.mode, palette: source.document.palette,
      grid: source.document.grid ?? preset.grid, fontProfile: source.document.fontProfile } : preset;
  });
  const [storage, setStorage] = useState<Storage>(source?.storage === 'bmp' ? 'bmp' : 'gbaimage');
  const [name, setName] = useState('');
  const [tab, setTab] = useState('blank');
  const [paletteId, setPaletteId] = useState('');
  const [link, setLink] = useState(false);
  const [fill, setFill] = useState(0);
  const [template, setTemplate] = useState<PixelDocument | undefined>(source?.document);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const { width, height, grid, mode, outputProfile } = recipe;
  const currentFolder = recipe.folder;
  const importing = session.copyMode === 'import';
  const contextual = !!source && !importing || session.contextual;
  const table = [...session.catalog, ...[...session.items.values()].flatMap(item => item.current
    ? [{ id: item.id, filename: item.current.filename, folder: item.current.folder }] : [])];
  const warning = validDimensions(currentFolder, width, height, recipe.fontProfile);
  const nameOk = availableName(currentFolder, name.trim() + '.bmp', table);
  const selectedPalette = projectPalettes.find(item => item.id === paletteId);
  const colors = selectedPalette?.colors.map(parseColor) ?? recipe.palette ?? defaultColors;
  const bytes = storageBytes(width, height, mode === 'rgba' ? 4 : 1);
  const suggest = (target: ImageAssetFolder, initial: string) => proposeName(target, initial, table);
  const set = (changes: Partial<ImageRecipe>) => setRecipe(prev => ({ ...prev, ...changes }));
  const suggested = (folder: ImageAssetFolder) => p('folder.' + folder);
  const close = () => {
    session.create = undefined;
    session.pendingCopy = session.copyMode = undefined;
    if (!session.focused?.current || session.createdFromOutside) session.back();
    else session.update();
  };

  useEffect(() => {
    let live = true;
    void window.electronAPI.getImageAssetCatalog().then((catalog: typeof session.catalog) => {
      if (!live) return;
      session.catalog = catalog;
      const local = [...session.items.values()].flatMap(item => item.current
        ? [{ id: item.id, filename: item.current.filename, folder: item.current.folder }] : []);
      const base = source ? imageAssetStem(source.filename).split('/').at(-1)! : suggested(folder);
      setName(proposeName(folder, base, [...catalog, ...local]));
      setLoaded(true);
    }).catch(session.error);
    return () => { live = false; };
  }, [folder, session, source]);

  const choosePreset = (next: ImageRecipe) => {
    setRecipe(next); setTemplate(undefined); setError('');
    setName(suggest(next.folder, suggested(next.folder)));
    setPaletteId(''); setLink(false); setFill(0);
  };

  const chooseTemplate = async (id: string) => {
    const model = await session.request('loadTemplate', { id });
    const { document: doc, folder: target } = model;
    const preset = presetFor(target);
    setTemplate(doc); setStorage(model.storage); setName(suggest(target, model.name));
    setRecipe({ ...preset, width: doc.width, height: doc.height, mode: doc.mode, outputProfile: doc.outputProfile,
      fontProfile: doc.fontProfile, grid: doc.grid ?? preset.grid, palette: doc.palette });
    setPaletteId(''); setLink(false);
  };

  const manage = (id: string, title: string, action: 'rename' | 'duplicate' | 'delete') => {
    let value = action === 'duplicate' ? title + ' 2' : title;
    modal.confirm({ title: p(action), okText: p(action), cancelText: t('common.cancel'),
      okButtonProps: { danger: action === 'delete' },
      content: action === 'delete' ? title : <Input defaultValue={value} maxLength={120} onChange={event => { value = event.target.value; }} />,
      onOk: async () => {
        if (action === 'delete') await session.request('deleteTemplate', { id });
        else {
          const model = await session.request('loadTemplate', { id });
          await session.request('saveTemplate', { ...model, id: action === 'duplicate' ? newId() : id, name: value.trim() });
        }
        await session.initialize();
      },
    });
  };

  const create = async () => {
    if (!nameOk || busy || warning) return;
    setBusy(true); setError('');
    try {
      let doc: PixelDocument;
      if (template) {
        doc = copyDocument(template);
        if (doc.width !== width || doc.height !== height) doc = resizeDocument(doc, width, height, false);
        if (doc.mode !== mode) doc = switchMode(doc, mode);
        doc = { ...doc, grid, outputProfile, fontProfile: recipe.fontProfile };
      } else {
        doc = createDocument({ ...recipe, palette: colors, fill: !fill ? 0 :
          mode === 'rgba' ? withAlpha(colors[fill]) : fill }, p('layer') + ' 1');
      }
      if (selectedPalette) doc = setPaletteBlock(doc, 0, colors, link ? selectedPalette.id : undefined);
      await session.createImage({ revision: newId(), filename: name.trim() + '.bmp', storage, folder: currentFolder, document: doc,
        treatment: source?.treatment }, session.copyMode === 'exclusive');
    } catch (e) { setError(e instanceof Error ? t(e.message) : p('operationFailed')); setBusy(false); }
  };

  const gallery = <div className="pixel-presets">
    {presets.filter(item => !contextual || item.folder === folder).map(item =>
      <button type="button" key={item.name} aria-pressed={recipe.name === item.name && !template} onClick={() => choosePreset(item)}>
        <span className="pixel-preset-thumbnail" style={{ aspectRatio: String(Math.min(3, Math.max(.33, item.width / item.height))) }} />
        <span>{item.fontProfile ? p('font.' + item.fontProfile) : item.folder === 'ui' ? p(item.name) : suggested(item.folder)}</span>
        <small dir="ltr">{item.width} × {item.height} · {p(item.mode)}</small>
      </button>)}
  </div>;
  const personal = session.info?.templates.filter(item => !contextual || item.folder === folder) ?? [];
  const templates = <div className="pixel-presets">
    {personal.length === 0 && <Typography.Text type="secondary">{p('emptyTemplates')}</Typography.Text>}
    {personal.map(model => <div key={model.id}>
      <button type="button" onClick={() => void chooseTemplate(model.id).catch(session.error)}>
        <img alt="" src={model.preview} />
        <span>{model.name}</span>
        <small>{suggested(model.folder)}</small>
        <small dir="ltr">{model.width} × {model.height} · {p(model.mode)}</small>
      </button>
      <Flex justify="center">
        <IconButton size="small" icon={Pencil} label={p('rename')} onClick={() => manage(model.id, model.name, 'rename')} />
        <IconButton size="small" icon={Copy} label={p('duplicate')} onClick={() => manage(model.id, model.name, 'duplicate')} />
        <IconButton size="small" icon={Trash2} label={p('delete')} onClick={() => manage(model.id, model.name, 'delete')} />
      </Flex>
    </div>)}
  </div>;


  const cells = ['sprites', 'tilesets', 'auto-tiles'].includes(currentFolder);
  const disabled = !loaded || !nameOk || !!warning || busy;
  const setGrid = (key: 'width' | 'height', value: number) => {
    const next = { ...grid, [key]: value };
    const total = value * Math.ceil(recipe[key] / grid[key]);
    set({ grid: next, ...(cells ? { [key]: total } : {}) });
  };
  return <Modal open title={p(importing ? 'import' : source ? 'saveCopy' : 'new')} width={680} onCancel={close} onOk={create}
    okText={p('create')} cancelText={t('common.cancel')} confirmLoading={busy} okButtonProps={{ disabled }}
    className="pixel-modal" maskClosable={false} keyboard={!busy} closable={!busy}>
    <div className="pixel-form">
      {!source && <Tabs activeKey={tab} onChange={key => {
        setTab(key);
        if (key === 'blank') choosePreset(presetFor(contextual ? folder : currentFolder, session.origin?.frame));
      }} items={[
        { key: 'blank', label: p('blank') }, { key: 'presets', label: p('presets'), children: gallery },
        { key: 'templates', label: p('templates'), children: templates },
      ]} />}
      <div className="pixel-grid-fields">
        <label className="pixel-field">
          <span>{p('name')}</span>
          <Input value={name} aria-label={p('name')} maxLength={200} autoFocus status={loaded && !nameOk ? 'error' : undefined}
            suffix={storage === 'gbaimage' ? '.gbaimage' : '.bmp'} onChange={e => setName(e.target.value)}
            onPressEnter={() => { if (!disabled) void create(); }} />
        </label>
        <label className="pixel-field">
          <span>{p('category')}</span>
          <Select aria-label={p('category')} disabled={contextual} value={currentFolder}
            options={imageFolders.map(value => ({ value, label: suggested(value) }))}
            onChange={value => {
              const preset = presetFor(value, session.origin?.frame);
              if (importing) set({ folder: value, fontProfile: preset.fontProfile, outputProfile: preset.outputProfile, grid: preset.grid });
              else choosePreset(preset);
            }} />
        </label>
      </div>
      {loaded && !nameOk && <Typography.Text type="danger">{p('nameConflict')}</Typography.Text>}
      <div className="pixel-grid-fields">
        <NumberField label={p('width')} value={width} onChange={width => set({ width })} />
        <NumberField label={p('height')} value={height} onChange={height => set({ height })} />
        {cells && <>
          <NumberField label={p('columns')} max={Math.floor(32767 / grid.width)} value={Math.ceil(width / grid.width)}
            onChange={n => set({ width: n * grid.width })} />
          <NumberField label={p('rows')} max={Math.floor(32767 / grid.height)} value={Math.ceil(height / grid.height)}
            onChange={n => set({ height: n * grid.height })} />
        </>}
        <NumberField label={p('cellWidth')} value={grid.width} onChange={n => setGrid('width', n)} />
        <NumberField label={p('cellHeight')} value={grid.height} onChange={n => setGrid('height', n)} />
      </div>
      {warning ? <Alert type="error" showIcon message={p(warning)} /> :
        <Typography.Text type="secondary">{p('memory', {
          pixels: (width * height).toLocaleString(), size: (bytes / 1048576).toFixed(2),
        })}</Typography.Text>}
      <div className="pixel-grid-fields">
        <label className="pixel-field">
          <span>{p('mode')}</span>
          <Select aria-label={p('mode')} value={mode} onChange={mode => set({ mode })}
            options={MODES.map(value => ({ value, label: p(value) }))} />
        </label>
        <label className="pixel-field">
          <span>{p('profile')}</span>
          <Select aria-label={p('profile')} value={outputProfile} onChange={outputProfile => set({ outputProfile })}
            options={profilesFor(currentFolder).map(value => ({ value, label: p(value) }))} />
        </label>
        {currentFolder === 'fonts' && !source && <label className="pixel-field">
          <span>{p('fontProfile')}</span>
          <Select aria-label={p('fontProfile')} value={recipe.fontProfile}
            onChange={value => choosePreset(presets.find(item => item.fontProfile === value)!)}
            options={presets.filter(item => item.fontProfile).map(item => ({ value: item.fontProfile, label: p('font.' + item.fontProfile) }))} />
        </label>}
        <label className="pixel-field">
          <span>{p('palette')}</span>
          <Select aria-label={p('palette')} value={paletteId} onChange={value => { setPaletteId(value); setFill(0); }}
            options={[{ value: '', label: p(template ? 'original' : 'defaultPalette') },
              ...projectPalettes.map(item => ({ value: item.id, label: item.name }))]} />
        </label>
        {selectedPalette && <Radio.Group value={link} onChange={e => setLink(e.target.value)}>
          <Radio value={false}>{p('copy')}</Radio>
          <Radio value={true}>{p('link')}</Radio>
        </Radio.Group>}
        {!template && <label className="pixel-field">
          <span>{p('fill')}</span>
          <Select aria-label={p('fill')} value={fill} onChange={setFill} options={colors.map((color, value) => ({
            value, label: value ? <Flex gap={6} align="center"><i className="pixel-chip" style={{ backgroundColor: hexColor(color) }} />
              <bdi>{value} · {hexColor(color)}</bdi></Flex> : p('transparent'),
          }))} />
        </label>}
      </div>
      <Radio.Group value={storage} onChange={e => setStorage(e.target.value)}>
        <Radio value="gbaimage">{p('layered')} (.gbaimage)</Radio>
        <Radio value="bmp">BMP (.bmp)</Radio>
      </Radio.Group>
      {storage === 'gbaimage' ? <GbaImageNotice /> : <Alert showIcon type="info" message={p('flatInfo')} />}
      {error && <Alert type="error" showIcon message={error} />}
    </div>
  </Modal>;
}
