import React, { useEffect, useState } from 'react';
import { Modal, Input, Button, Space, message, Form, Divider, Switch, Typography, Radio, Row, Col, Checkbox } from 'antd';
import StepInputNumber, { InputNumber } from './StepInputNumber';
import { FolderOutlined, CheckCircleOutlined, ExclamationCircleOutlined, CloudDownloadOutlined } from '@/components/common/EditorIcons';
import { useI18n } from '@/i18n/I18n';

const PreferencesModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { t } = useI18n();
  const [modal, modalContext] = Modal.useModal();
  const [tempBuildPath, setTempBuildPath] = useState('');
  const [tempProjectBackupLimit, setTempProjectBackupLimit] = useState<number | ''>(5);
  const [historyLimit, setHistoryLimit] = useState<number | ''>(50);
  const [imageEditorPath, setImageEditorPath] = useState('');
  const originalEditor = React.useRef('');
  const [parallelBuild, setParallelBuild] = useState(false);
  const [buildThreads, setBuildThreads] = useState(1);
  const [cpuCount, setCpuCount] = useState(1);
  const [emulatorPauseWhenHidden, setEmulatorPauseWhenHidden] = useState(true);
  const [gameWorldPanInertia, setGameWorldPanInertia] = useState(true);
  const [gameWorldMovementMode, setGameWorldMovementMode] = useState<'free' | 'grid'>('grid');
  const [sceneObjectSnapSize, setSceneObjectSnapSize] = useState<8 | 16>(8);
  const [gameWorldRecenterEnabled, setGameWorldRecenterEnabled] = useState(true);
  const [gameWorldRecenterScenes, setGameWorldRecenterScenes] = useState(true);
  const [gameWorldRecenterActors, setGameWorldRecenterActors] = useState(true);
  const [gameWorldRecenterTriggers, setGameWorldRecenterTriggers] = useState(true);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const tb = await window.electronAPI.getTempBuildPath();
        const [backupLimit, savedHistoryLimit, buildConfig, availableCpuCount, preferences] = await Promise.all([
          window.electronAPI.getTempProjectBackupLimit(),
          window.electronAPI.getHistoryLimit(),
          window.electronAPI.getBuildConfig(),
          window.electronAPI.getCpuCount(),
          window.electronAPI.loadPreferences(),
        ]);
        setTempBuildPath(tb || '');
        setTempProjectBackupLimit(backupLimit ?? 5);
        setHistoryLimit(savedHistoryLimit ?? 50);
        originalEditor.current = preferences?.imageEditorPath ?? '';
        setImageEditorPath(originalEditor.current);
        const availableThreads = Math.max(1, Number(availableCpuCount) || 1);
        const configuredThreads = Number(buildConfig?.parallel) || 1;
        setCpuCount(availableThreads);
        setParallelBuild(configuredThreads > 1);
        setBuildThreads(Math.min(availableThreads, Math.max(1, configuredThreads)));
        setEmulatorPauseWhenHidden(preferences?.emulatorPauseWhenHidden !== false);
        setGameWorldPanInertia(preferences?.gameWorldPanInertia !== false);
        setGameWorldMovementMode(preferences?.gameWorldMovementMode === 'free' ? 'free' : 'grid');
        setSceneObjectSnapSize(preferences?.sceneObjectSnapSize === 16 ? 16 : 8);
        setGameWorldRecenterEnabled(preferences?.gameWorldRecenterEnabled !== false);
        setGameWorldRecenterScenes(preferences?.gameWorldRecenterScenes !== false);
        setGameWorldRecenterActors(preferences?.gameWorldRecenterActors !== false);
        setGameWorldRecenterTriggers(preferences?.gameWorldRecenterTriggers !== false);
      } catch (err) {
        console.error(err);
      }
    })();
  }, [open]);

  const selectTempBuildPath = async () => {
    try {
      const res = await window.electronAPI.selectFolder();
      if (res && res.filePath) {
        setTempBuildPath(res.filePath);
      }
    } catch (err) {
      console.error(err);
      message.error('Failed to select temp build path');
    }
  };

  const save = async () => {
    try {
      // An editor may have been removed since the last launch. Leave an
      // unchanged preference intact when the user edits unrelated settings.
      const editor = imageEditorPath.trim();
      if (editor !== originalEditor.current) {
        try {
          await window.electronAPI.setImageEditorPath(editor);
          originalEditor.current = editor;
        } catch {
          message.error(t('imageEditor.invalidExecutable'));
          return;
        }
      }
      await window.electronAPI.setTempBuildPath(tempBuildPath);
      await window.electronAPI.setTempProjectBackupLimit(Number(tempProjectBackupLimit || 0));
      const safeHistoryLimit = Math.max(1, Math.min(500, Math.floor(Number(historyLimit) || 50)));
      await window.electronAPI.setHistoryLimit(safeHistoryLimit);
      window.dispatchEvent(new CustomEvent('gba-studio:history-limit', { detail: safeHistoryLimit }));
      await window.electronAPI.setBuildConfig({
        parallel: parallelBuild ? Math.min(cpuCount, Math.max(2, buildThreads)) : 1,
        optimizationLevel: 'O2',
        verbose: false,
      });
      await window.electronAPI.setEmulatorPreferences({ emulatorPauseWhenHidden });
      await window.electronAPI.setGameWorldPreferences({
        panInertia: gameWorldPanInertia,
        movementMode: gameWorldMovementMode,
        sceneObjectSnapSize,
        recenterEnabled: gameWorldRecenterEnabled,
        recenterScenes: gameWorldRecenterScenes,
        recenterActors: gameWorldRecenterActors,
        recenterTriggers: gameWorldRecenterTriggers,
      });
      window.dispatchEvent(new CustomEvent('gba-studio:game-world-preferences', {
        detail: { gameWorldPanInertia, gameWorldMovementMode, sceneObjectSnapSize, gameWorldRecenterEnabled, gameWorldRecenterScenes, gameWorldRecenterActors, gameWorldRecenterTriggers },
      }));
      message.success('Preferences saved');
      onClose();
    } catch (err) {
      message.error(t('dialogs.preferencesSaveFailed'));
    }
  };

  const clearTemporaryData = async () => {
    const confirmed = await new Promise<boolean>(resolve => modal.confirm({
      title: t('dialogs.clearTempTitle'), content: t('dialogs.clearTempDetail'),
      okText: t('dialogs.clearTempAction'), cancelText: t('dialogs.cancel'),
      okButtonProps: { danger: true }, onOk: () => resolve(true), onCancel: () => resolve(false),
    }));
    if (!confirmed) {
      return;
    }

    try {
      await window.electronAPI.clearTempProjectData();
      message.success(t('dialogs.tempCleared'));
    } catch (err) {
      console.error(err);
      message.error(t('dialogs.tempClearFailed'));
    }
  };

  return (
    <>{modalContext}<Modal open={open} title={t('preferences.title')} onCancel={() => { void save(); }} maskClosable footer={null} width={960}>
      <Form layout="vertical">
        <Space direction="vertical" size={0} style={{ marginBottom: 24, display: 'flex' }}>
          <Typography.Text strong>{t('preferences.heading')}</Typography.Text>
          <Typography.Text type="secondary">{t('preferences.configurationDescription')}</Typography.Text>
        </Space>

        <Row gutter={[24, 16]}>
        <Col xs={24} md={12} data-testid="preferences-history-column">
        <Divider>{t('preferences.history')}</Divider>
        <Form.Item
          label={t('preferences.historyLimit')}
          extra={t('preferences.historyHelp')}
        >
          <InputNumber
            min={1}
            max={500}
            step={1}
            value={historyLimit}
            onChange={(value) => setHistoryLimit(value === null ? '' : Number(value))}
            style={{ width: 180 }}
          />
        </Form.Item>
        </Col>
        <Col xs={24} md={12} data-testid="preferences-image-editor-column">
          <Divider>{t('imageEditor.title')}</Divider>
          <Form.Item label={t('imageEditor.executable')} extra={t('imageEditor.preferenceHelp')}>
            <Space.Compact style={{ width: '100%' }}>
              <Input aria-label={t('imageEditor.executable')} value={imageEditorPath} allowClear onChange={event => setImageEditorPath(event.target.value)} />
              <Button aria-label={t('preferences.browse')} icon={<FolderOutlined />} onClick={async () => {
                try { const selected = await window.electronAPI.selectImageEditor(); if (selected) setImageEditorPath(selected); }
                catch { message.error(t('imageEditor.invalidExecutable')); }
              }}>{t('preferences.browse')}</Button>
            </Space.Compact>
          </Form.Item>
        </Col>
        </Row>
        <Divider>{t('preferences.canvas')}</Divider>
        <Row gutter={[24, 16]}>
        <Col xs={24} sm={12}>
        <Form.Item label={t('preferences.panInertia')} extra={t('preferences.panInertiaDescription')}>
          <Switch
            data-testid="preferences-game-world-pan-inertia"
            aria-label={t('preferences.panInertia')}
            checked={gameWorldPanInertia}
            onChange={setGameWorldPanInertia}
          />
        </Form.Item>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>
        <Form.Item label={t('preferences.sceneMovement')}>
          <Radio.Group
            data-testid="preferences-game-world-movement-mode"
            aria-label={t('preferences.sceneMovement')}
            optionType="button"
            buttonStyle="solid"
            value={gameWorldMovementMode}
            onChange={event => setGameWorldMovementMode(event.target.value)}
            options={[
              { value: 'free', label: t('preferences.freeMovement') },
              { value: 'grid', label: t('preferences.gridMovement') },
            ]}
          />
        </Form.Item>
        <Form.Item label={t('preferences.sceneObjectSnap')}>
          <Radio.Group
            data-testid="preferences-scene-object-snap-size"
            aria-label={t('preferences.sceneObjectSnap')}
            optionType="button"
            buttonStyle="solid"
            value={sceneObjectSnapSize}
            onChange={event => setSceneObjectSnapSize(event.target.value)}
            options={[{ value: 8, label: '8×8 px' }, { value: 16, label: '16×16 px' }]}
          />
        </Form.Item>
        </div>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item label={t('preferences.recenter')} extra={t('preferences.recenterDescription')}>
            <Switch aria-label={t('preferences.recenter')} checked={gameWorldRecenterEnabled} onChange={setGameWorldRecenterEnabled} />
          </Form.Item>
          <Space direction="vertical">
            <Checkbox disabled={!gameWorldRecenterEnabled} checked={gameWorldRecenterScenes} onChange={event => setGameWorldRecenterScenes(event.target.checked)}>{t('preferences.recenterScenes')}</Checkbox>
            <Checkbox disabled={!gameWorldRecenterEnabled} checked={gameWorldRecenterActors} onChange={event => setGameWorldRecenterActors(event.target.checked)}>{t('preferences.recenterActors')}</Checkbox>
            <Checkbox disabled={!gameWorldRecenterEnabled} checked={gameWorldRecenterTriggers} onChange={event => setGameWorldRecenterTriggers(event.target.checked)}>{t('preferences.recenterTriggers')}</Checkbox>
          </Space>
        </Col>
        </Row>

        <Row gutter={[24, 16]}>
        <Col xs={24} md={12} data-testid="preferences-build-column">
        <Divider>{t('preferences.build')}</Divider>
        {/* Temporary Build Path */}
        <Form.Item 
          label={t('preferences.tempPath')}
          required
        >
          <Space.Compact style={{ width: '100%' }}>
            <Input 
              dir="ltr" value={tempBuildPath}
              onChange={(e) => setTempBuildPath(e.target.value)} 
              placeholder={t('preferences.tempPathHelp')}
              readOnly
            />
            <Button icon={<FolderOutlined />} onClick={selectTempBuildPath}>{t('preferences.browse')}</Button>
          </Space.Compact>
        </Form.Item>

        <Form.Item label={t('preferences.backupLimit')}>
          <Input
            type="number"
            min={0}
            max={50}
            step={1}
            value={tempProjectBackupLimit}
            onChange={(e) => setTempProjectBackupLimit(e.target.value === '' ? '' : Number(e.target.value))}
            placeholder={t('preferences.backupLimitHelp')}
          />
        </Form.Item>

        <Form.Item
          label={t('preferences.parallelBuild')}
          extra={cpuCount > 1
            ? t('preferences.parallelHelp', { count: cpuCount })
            : t('preferences.singleThread')}
        >
          <Space direction="vertical" style={{ width: '100%' }}>
            <Switch
              checked={parallelBuild}
              disabled={cpuCount < 2}
              onChange={setParallelBuild}
            />
            {parallelBuild && (
              <InputNumber
                min={2}
                max={cpuCount}
                value={buildThreads}
                onChange={(value) => setBuildThreads(Math.max(2, Number(value) || 2))}
                addonBefore={t('preferences.threads')}
                style={{ width: 180 }}
              />
            )}
          </Space>
        </Form.Item>

        <Form.Item>
          <Space>
            <Button danger onClick={clearTemporaryData}>{t('dialogs.clearTempAction')}</Button>
          </Space>
        </Form.Item>
        </Col>
        <Col xs={24} md={12} data-testid="preferences-emulator-column">
          <Divider>{t('preferences.emulator.title')}</Divider>
          <Form.Item label={t('preferences.emulator.pauseHidden')} extra={t('preferences.emulator.pauseHiddenHelp')}>
            <Switch data-testid="preferences-emulator-pause-hidden" aria-label={t('preferences.emulator.pauseHidden')} checked={emulatorPauseWhenHidden} onChange={setEmulatorPauseWhenHidden} />
          </Form.Item>
        </Col>
        </Row>
      </Form>
    </Modal></>
  );
};

export default PreferencesModal;
