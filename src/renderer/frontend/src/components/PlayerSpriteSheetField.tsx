import { useEffect, useState } from 'react';
import { Form, Select, Typography } from 'antd';
import useAppContexts from '@/providers/contexts/AppContexts';
import { useI18n } from '@/i18n/I18n';
import { loadProjectAssetFiles, type ProjectAssetFile } from '@/utils/projectAssetCache';
import { WarningField } from './WarningIndicator';
import { hasAssetReferenceWarning } from '../../../../shared/events/sceneReferenceCleanup';
import type { ISceneSettings } from '@/providers/contexts/interfaces/ISceneElement';

export default function PlayerSpriteSheetField({ scene }: { scene?: ISceneSettings }) {
  const { settings, setSettings, spriteResources, settingUtils, setScenes, setElementSelected } = useAppContexts();
  const { t } = useI18n();
  const [files, setFiles] = useState<ProjectAssetFile[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => { void loadProjectAssetFiles('sprites', settingUtils.projectPathFile ?? '').then(value => { if(active) setFiles(value); }).catch(() => { if(active) setFiles([]); }); };
    load();
    window.addEventListener('gba-studio:assets-reloaded', load);
    window.addEventListener('gba-studio:image-renamed', load);
    return () => { active = false; window.removeEventListener('gba-studio:assets-reloaded', load); window.removeEventListener('gba-studio:image-renamed', load); };
  }, [settingUtils.projectPathFile, spriteResources]);
  const sprites = (spriteResources ?? []).filter(sprite => !sprite._deleted);
  const globalSprite = sprites.find(sprite => sprite.id === settings.playerSpriteId);
  const value = scene ? scene.playerSpriteId : settings.playerSpriteId;
  const warning = hasAssetReferenceWarning(scene ?? settings, 'playerSpriteId');
  const optionLabel = (sprite: typeof sprites[number]) => {
    const path = files.find(file => file.name === sprite.filename)?.path;
    return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      {path && <span aria-hidden="true" style={{ width: 16, height: 16, flex: '0 0 16px', overflow: 'hidden' }}><img src={path} alt="" style={{ display: 'block', imageRendering: 'pixelated' }} /></span>}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{sprite.name || sprite.id}</span>
    </span>;
  };
  return <Form.Item layout="vertical" colon={false} label={t('world.properties.playerSpriteSheet')} style={{ marginBottom: 12 }}>
    <WarningField warning={warning} message={t('events.missingReference')}>
      <Select aria-label={t('world.properties.playerSpriteSheet')} title={t('world.properties.selectPlayerSpriteSheet')} showSearch allowClear optionFilterProp="searchName"
        value={value || undefined} status={warning ? 'warning' : undefined}
        placeholder={scene && globalSprite ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>{optionLabel(globalSprite)}<Typography.Text type="secondary">{t('world.playerSprite.global')}</Typography.Text></span> : t('world.properties.selectPlayerSprite')}
        options={sprites.map(sprite => ({ value: sprite.id, searchName: sprite.name || sprite.id, label: optionLabel(sprite) }))}
        onChange={playerSpriteId => {
          if (!scene) setSettings(previous => ({ ...previous, playerSpriteId: playerSpriteId ?? null, _saved: false }));
          else {
            const updated = { ...scene, playerSpriteId: playerSpriteId ?? undefined, _saved: false };
            setElementSelected(updated);
            setScenes(previous => previous.map(item => item.id === scene.id ? updated : item));
          }
        }} style={{ width: '100%' }} />
    </WarningField>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t(scene ? 'world.playerSprite.sceneHelp' : 'world.playerSprite.globalHelp')}</Typography.Text>
  </Form.Item>;
}
