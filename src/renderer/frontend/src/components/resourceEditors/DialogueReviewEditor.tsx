import { LinkOutlined, SearchOutlined } from '@/components/common/EditorIcons';
import { App, Button, Empty, Flex, Input, Layout, Table, Tag, theme, Typography } from 'antd';
import React, { useMemo, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useI18n } from '@/i18n/I18n';
import useAppContexts from '@/providers/contexts/AppContexts';
import { IScriptsElement } from '@/providers/contexts/interfaces/ISceneElement';
import ResourceDropSurface from './ResourceDropSurface';
import { truncateUtf8 } from '@/utils/dialogueText';
import { sanitizeMappedFontText } from '../../../../../shared/mappedFontGlyphs';

type DialogueSceneScriptKey = 'script' | 'playerHit1Script' | 'playerHit2Script' | 'playerHit3Script';
type DialoguePathSegment = number | 'then' | 'else';
type DialogueArgPathSegment = string | number;
type DialogueActorScriptKey = 'onInteractScript' | 'onInitScript' | 'onUpdateScript';
type DialogueTriggerScriptKey = 'script' | 'onEnterScript' | 'onLeaveScript' | 'onInteractScript' | 'onInitScript' | 'onUpdateScript';
type DialogueTarget =
  | { type: 'scene'; scriptKey: DialogueSceneScriptKey }
  | { type: 'actor'; objectId: string; scriptKey: DialogueActorScriptKey }
  | { type: 'trigger'; objectId: string; scriptKey: DialogueTriggerScriptKey };

interface DialogueRow {
  id: string;
  sceneId: string;
  scene: string;
  owner: string;
  text: string;
  command: string;
  target: DialogueTarget;
  path: DialoguePathSegment[];
  textPath: DialogueArgPathSegment[];
  children?: DialogueRow[];
  isSubdialogue?: boolean;
}

function DialogueEditorShell({ title, search, actions, children }: { title: string; search?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  const { token } = theme.useToken();
  return (
    <Layout style={{ height: '100%', minHeight: 0, background: token.colorBgLayout }}>
      <Flex vertical style={{ height: '100%', minHeight: 0 }}>
        <Flex align="center" justify="space-between" gap={8} style={{ height: 40, flex: '0 0 40px', paddingInline: 12, background: token.colorBorder }}>
          <Typography.Text strong ellipsis style={{ color: '#fff', minWidth: 0 }}>{title.toUpperCase()}</Typography.Text>
          <Flex align="center" gap={8}>{search}{actions}</Flex>
        </Flex>
        <main style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 16 }}>{children}</main>
      </Flex>
    </Layout>
  );
}


const dialogueTextCommands = new Set(['EVENT_DISPLAY_DIALOGUE', 'EVENT_DIALOGUE_SHOW', 'EVENT_DIALOGUE', 'EVENT_TEXT', 'EVENT_SHOW_TEXT']);
const dialogueChoiceCommands = new Set(['EVENT_DIALOGUE_CHOICE', 'EVENT_MENU_OPEN', 'EVENT_CHOICE']);

function dialogueTextPaths(event: IScriptsElement): DialogueArgPathSegment[][] {
  const args = event.args as Record<string, unknown> | undefined;
  if (!args) return [];
  if (dialogueTextCommands.has(event.command)) {
    const field = Object.prototype.hasOwnProperty.call(args, 'text') ? 'text' : 'message';
    return Object.prototype.hasOwnProperty.call(args, field) ? [[field]] : [];
  }
  if (!dialogueChoiceCommands.has(event.command)) return [];
  const fields: DialogueArgPathSegment[][] = [['prompt']];
  if (event.command === 'EVENT_MENU_OPEN' && Array.isArray(args.options) && args.options.length) {
    args.options.forEach((_, index) => fields.push(['options', index]));
  } else {
    fields.push(['optionA'], ['optionB']);
  }
  return fields.filter(path => Object.prototype.hasOwnProperty.call(args, String(path[0])));
}

function collectRows(items: IScriptsElement[] | undefined, sceneId: string, scene: string, owner: string, target: DialogueTarget, rows: DialogueRow[], t: (key: string, params?: Record<string, string | number>) => string, parentPath: DialoguePathSegment[] = []) {
  (items ?? []).forEach((event, index) => {
    const path = [...parentPath, index];
    const args = event.args as Record<string, unknown> | undefined;
    const textPaths = dialogueTextPaths(event);
    const isChoiceGroup = dialogueChoiceCommands.has(event.command) && textPaths.length > 1;
    const eventRows = textPaths.map((textPath, textIndex) => {
      const text = String(textPath.reduce<unknown>((value, key) => (value as any)?.[key], args) ?? '');
      const fieldName = textPath[0] === 'prompt' ? t('dialogue.fields.prompt') : textPath[0] === 'options' ? t('dialogue.fields.option', { index: Number(textPath[1]) + 1 }) : textPath[0] === 'optionA' ? t('events.menu.optionA') : textPath[0] === 'optionB' ? t('events.menu.optionB') : String(textPath[0]);
      return { id: event.id, sceneId, scene, owner: isChoiceGroup && textIndex > 0 ? fieldName : owner, command: event.command, target, path, textPath, text };
    });
    if (isChoiceGroup) {
      const [group, ...options] = eventRows;
      rows.push({ ...group, children: options.map(option => ({ ...option, isSubdialogue: true })) });
    } else {
      rows.push(...eventRows);
    }
    collectRows(event.children?.then, sceneId, scene, owner, target, rows, t, [...path, 'then']);
    collectRows(event.children?.else, sceneId, scene, owner, target, rows, t, [...path, 'else']);
  });
}

function updateNestedValue(value: unknown, path: DialogueArgPathSegment[], text: string): unknown {
  if (!path.length) return text;
  const [segment, ...rest] = path;
  if (typeof segment === 'number') {
    if (!Array.isArray(value)) return value;
    return value.map((item, index) => index === segment ? updateNestedValue(item, rest, text) : item);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  return { ...record, [segment]: updateNestedValue(record[segment], rest, text) };
}

function updateEventAtPath(events: IScriptsElement[] | undefined, path: DialoguePathSegment[], textPath: DialogueArgPathSegment[], text: string): IScriptsElement[] {
  if (!events || path.length === 0) return events ?? [];
  const [segment, ...rest] = path;
  if (typeof segment !== 'number') return events;

  return events.map((event, index) => {
    if (index !== segment) return event;
    if (rest.length === 0) {
      const [field, ...fieldPath] = textPath;
      return { ...event, args: { ...(event.args ?? {}), [field]: updateNestedValue(event.args?.[field], fieldPath, text) } };
    }

    const branch = rest[0];
    if ((branch !== 'then' && branch !== 'else') || !event.children?.[branch]) return event;
    return {
      ...event,
      children: {
        ...event.children,
        [branch]: updateEventAtPath(event.children[branch], rest.slice(1), textPath, text),
      },
    };
  });
}

export default function DialogueReviewEditor({ onOpenScene }: { onOpenScene?: (sceneId: string) => void }) {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const { scenes, setScenes } = useAppContexts();
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const baseSurfaceRgb = token.colorBgContainer.match(/[\da-f]{2}/gi)?.slice(-3).map(value => parseInt(value, 16));
  const subdialogueBackground = baseSurfaceRgb
    ? `rgb(${baseSurfaceRgb.map(channel => Math.round(channel * 0.55)).join(', ')})`
    : '#303030';
  const subdialogueCell = (row: DialogueRow) => ({
    style: row.isSubdialogue ? { background: subdialogueBackground } : undefined,
  });
  const rows = useMemo(() => {
    const result: DialogueRow[] = [];
    scenes.filter(scene => !scene._deleted).forEach(scene => {
      const sceneTarget = (scriptKey: DialogueSceneScriptKey): DialogueTarget => ({ type: 'scene', scriptKey });
      collectRows(scene.script, scene.id, scene.name, t('events.attentionLocation.init'), sceneTarget('script'), result, t);
      collectRows(scene.playerHit1Script, scene.id, scene.name, t('events.attentionLocation.hitGroup', { group: 1 }), sceneTarget('playerHit1Script'), result, t);
      collectRows(scene.playerHit2Script, scene.id, scene.name, t('events.attentionLocation.hitGroup', { group: 2 }), sceneTarget('playerHit2Script'), result, t);
      collectRows(scene.playerHit3Script, scene.id, scene.name, t('events.attentionLocation.hitGroup', { group: 3 }), sceneTarget('playerHit3Script'), result, t);
      (scene.actors ?? []).forEach(actor => {
        const objectId = actor.id;
        if (!objectId) return;
        const actorTarget = (scriptKey: DialogueActorScriptKey): DialogueTarget => ({ type: 'actor', objectId, scriptKey });
        collectRows(actor.onInteractScript, scene.id, scene.name, `${actor.name || t('values.actor')} / ${t('events.attentionLocation.interact')}`, actorTarget('onInteractScript'), result, t);
        collectRows(actor.onInitScript, scene.id, scene.name, `${actor.name || t('values.actor')} / ${t('events.attentionLocation.init')}`, actorTarget('onInitScript'), result, t);
        collectRows(actor.onUpdateScript, scene.id, scene.name, `${actor.name || t('values.actor')} / ${t('events.attentionLocation.update')}`, actorTarget('onUpdateScript'), result, t);
      });
      (scene.triggers ?? []).forEach(trigger => {
        const triggerTarget = (scriptKey: DialogueTriggerScriptKey): DialogueTarget => ({ type: 'trigger', objectId: trigger.id, scriptKey });
        collectRows(trigger.script, scene.id, scene.name, `${trigger.name || t('values.triggerName')} / ${t('events.attentionLocation.script')}`, triggerTarget('script'), result, t);
        collectRows(trigger.onEnterScript, scene.id, scene.name, `${trigger.name || t('values.triggerName')} / ${t('events.attentionLocation.enter')}`, triggerTarget('onEnterScript'), result, t);
        collectRows(trigger.onLeaveScript, scene.id, scene.name, `${trigger.name || t('values.triggerName')} / ${t('events.attentionLocation.leave')}`, triggerTarget('onLeaveScript'), result, t);
        collectRows(trigger.onInteractScript, scene.id, scene.name, `${trigger.name || t('values.triggerName')} / ${t('events.attentionLocation.interact')}`, triggerTarget('onInteractScript'), result, t);
        collectRows(trigger.onInitScript, scene.id, scene.name, `${trigger.name || t('values.triggerName')} / ${t('events.attentionLocation.init')}`, triggerTarget('onInitScript'), result, t);
        collectRows(trigger.onUpdateScript, scene.id, scene.name, `${trigger.name || t('values.triggerName')} / ${t('events.attentionLocation.update')}`, triggerTarget('onUpdateScript'), result, t);
      });
    });
    const matches = (row: DialogueRow) => `${row.scene} ${row.owner} ${row.text} ${row.command}`.toLowerCase().includes(search.toLowerCase());
    const filterGroups = (items: DialogueRow[]): DialogueRow[] => items.flatMap(row => {
      const children = row.children ? filterGroups(row.children) : undefined;
      if (!matches(row) && !children?.length) return [];
      return [{ ...row, ...(row.children ? { children: children ?? [] } : {}) }];
    });
    return filterGroups(result);
  }, [scenes, search, t]);

  const updateDialogueText = (row: DialogueRow, text: string) => {
    const { target } = row;
    setScenes(previous => previous.map(scene => {
      if (scene._deleted || scene.id !== row.sceneId) return scene;
      if (target.type === 'actor') {
        if (!scene.actors?.some(actor => actor.id === target.objectId && actor[target.scriptKey])) return scene;
        return { ...scene, actors: (scene.actors ?? []).map(actor => actor.id === target.objectId
          ? { ...actor, [target.scriptKey]: updateEventAtPath(actor[target.scriptKey], row.path, row.textPath, text) }
          : actor), _saved: false };
      }
      if (target.type === 'trigger') {
        if (!scene.triggers?.some(trigger => trigger.id === target.objectId && trigger[target.scriptKey])) return scene;
        return { ...scene, triggers: (scene.triggers ?? []).map(trigger => trigger.id === target.objectId
          ? { ...trigger, [target.scriptKey]: updateEventAtPath(trigger[target.scriptKey], row.path, row.textPath, text) }
          : trigger), _saved: false };
      }
      if (!scene[target.scriptKey]) return scene;
      return {
        ...scene,
        [target.scriptKey]: updateEventAtPath(scene[target.scriptKey], row.path, row.textPath, text),
        _saved: false,
      };
    }));
  };

  const getRowKey = (row: DialogueRow) => `${row.sceneId}:${row.target.type}:${row.target.type === 'scene' ? row.target.scriptKey : `${row.target.objectId}:${row.target.scriptKey}`}:${row.path.join('.')}:${row.textPath.join('.')}`;

  const createDialogueFromText = (text: string) => {
    const target = scenes.find(scene => !scene._deleted);
    if (!target) {
      message.error(t("dialogue.interface.createASceneBeforeDroppingDialogueText"));
      return;
    }
    const dialogue = { id: uuidv4(), command: 'EVENT_DISPLAY_DIALOGUE', args: { text: truncateUtf8(sanitizeMappedFontText(text)), horizontalAlign: 'left', verticalAlign: 'bottom', animate: true } };
    setScenes(previous => previous.map(scene => scene.id === target.id ? { ...scene, script: [...(scene.script ?? []), dialogue], _saved: false } : scene));
    message.success(t("dialogue.interface.dialogueAddedTo", { value0: String(target.name) }));
  };

  return (
    <DialogueEditorShell
      title={t('editor.dialogues')}
      search={searchOpen && <Input allowClear prefix={<SearchOutlined />} value={search} placeholder={t('common.search')} onChange={event => setSearch(event.target.value)} />}
      actions={<SearchOutlined style={{ padding: 4, borderRadius: token.borderRadius, backgroundColor: searchOpen ? token.colorPrimary : 'transparent', cursor: 'pointer' }} onClick={() => { setSearchOpen(previous => !previous); if (searchOpen) setSearch(''); }} />}
    >
      <ResourceDropSurface onFiles={() => undefined} onText={createDialogueFromText} acceptFiles={false} hint={t('common.dropTextDialogue')}>
      {rows.length === 0 ? <Empty description={t('common.noItems')} /> : (
        <Table rowKey={getRowKey} dataSource={rows} expandable={{ defaultExpandAllRows: true }} pagination={{ pageSize: 20 }} columns={[
          { title: t("dialogue.interface.ref"), key: 'ref', width: 56, onCell: subdialogueCell, render: (_value, row: DialogueRow) => <Button type="text" size="small" aria-label={t("dialogue.interface.openScene", { value0: String(row.scene) })} title={t("dialogue.interface.openScene", { value0: String(row.scene) })} icon={<LinkOutlined />} onClick={() => onOpenScene?.(row.sceneId)} /> },
          { title: t("dialogue.interface.scene"), dataIndex: 'scene', width: 180, onCell: subdialogueCell },
          { title: t("values.triggerName"), dataIndex: 'owner', width: 140, onCell: subdialogueCell },
          { title: t("dialogue.interface.command"), dataIndex: 'command', width: 180, onCell: subdialogueCell, render: value => <Tag>{value}</Tag> },
          { title: t("scripts.type.string"), dataIndex: 'text', onCell: subdialogueCell, render: (_value, row: DialogueRow) => <Input.TextArea variant={editingRowKey === getRowKey(row) ? 'outlined' : 'borderless'} value={row.text} autoSize={{ minRows: 1, maxRows: 4 }} onClick={event => event.stopPropagation()} onFocus={() => setEditingRowKey(getRowKey(row))} onBlur={() => setEditingRowKey(null)} onChange={event => updateDialogueText(row, truncateUtf8(sanitizeMappedFontText(event.target.value)))} style={{ paddingInline: editingRowKey === getRowKey(row) ? undefined : 0, background: 'transparent' }} /> },
        ]} />
      )}
      </ResourceDropSurface>
    </DialogueEditorShell>
  );
}
