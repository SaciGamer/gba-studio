import { WarningField } from './WarningIndicator';
import { getEditorAttention } from '@/utils/editorAttention';
import { loadPaletteLibrary } from './resourceEditors/paletteLibrary';
import React, { useEffect, useRef, useState } from 'react';
import { Dropdown, Input, Button, Tooltip, Flex, Typography } from 'antd';
import { DownOutlined, FolderOpenOutlined, ExportOutlined, PlaySquareOutlined, CloseCircleOutlined, ToolFilled, CloseOutlined, LoadingOutlined, SearchOutlined } from '@/components/common/EditorIcons';
import { AntdToken } from '../components/common/AntDToken';
import { useBuildState } from '../providers/BuildStateProvider';
import useAppContexts from '@/providers/contexts/AppContexts';
import { useI18n } from '@/i18n/I18n';
import { EDITORS, getEditor } from './pages/engine/editorRegistry';
import { ZOOM_STEPS } from '@/utils/zoom';

interface TopBarProps {
  contenView: number;
  setContentView: (id: number) => void;
}

const TopBar: React.FC<TopBarProps> = ({ contenView, setContentView: controllerView }) => {
  const { token } = AntdToken();
  const { t } = useI18n();
  const context = useAppContexts();
  const { settings, userSettings, setUserSettings, settingUtils, setSettingUtils, palettes } = context;
  const [isBuildButtonHovered, setIsBuildButtonHovered] = useState(false);
  const [editorMenuOpen, setEditorMenuOpen] = useState(false);
  const [editorMenuOffset, setEditorMenuOffset] = useState<[number, number]>([0, 0]);
  const [editorMenuPlacement, setEditorMenuPlacement] = useState<'bottomLeft' | 'bottomRight' | 'topLeft' | 'topRight'>('bottomLeft');
  const editorMenuTrigger = useRef<HTMLButtonElement | null>(null);
  const lastPointerPosition = useRef({ x: window.innerWidth / 2, y: 42 });
  const zoomSteps = ZOOM_STEPS;

  const resetZoom = () => {
    setUserSettings(prev => ({...prev, zoom: 100, _saved: false}));
    setSettingUtils(prev => ({...prev, buttonZoomPressed: true}));
  };

  const handleZoomChange = (change: number) => {
    setUserSettings(prev => {
      let current = prev.zoom!;

      // encontra o índice mais próximo na sequência
      let idx = zoomSteps.reduce((closestIdx, step, i) => {
        return Math.abs(step - current) < Math.abs(zoomSteps[closestIdx] - current)
          ? i
          : closestIdx;
      }, 0);

      // ajusta índice conforme o change
      if (change > 0) {
        idx = Math.min(idx + 1, zoomSteps.length - 1);
      } else if (change < 0) {
        idx = Math.max(idx - 1, 0);
      }

      const newZoom = zoomSteps[idx];

      return { ...prev, zoom: Math.trunc(newZoom), _saved: false };
    });

    setSettingUtils(prev => ({...prev, buttonZoomPressed: true}));
  };

  const isWorldEditor = Number(contenView) === 1;
  useEffect(() => {
    setSettingUtils(previous => previous.worldSceneSearch ? { ...previous, worldSceneSearch: '' } : previous);
  }, [settingUtils.projectPathFile]);
  const [selectedKey, setSelectedKey] = useState<number>(1);
  const { isBuilding, isCancelling, cancelBuild, isRunning, setBuilding } = useBuildState();

  useEffect(() => {
    const trackPointer = (event: PointerEvent) => { lastPointerPosition.current = { x: event.clientX, y: event.clientY }; };
    const openEditorMenuAtPointer = (event: KeyboardEvent) => {
      if (editorMenuOpen && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key !== 'Tab' || !event.ctrlKey || event.altKey || event.metaKey) return;
      if (editorMenuOpen) {
        event.preventDefault();
        event.stopPropagation();
        setEditorMenuOpen(false);
        return;
      }
      const trigger = editorMenuTrigger.current;
      if (!trigger) return;
      event.preventDefault();
      event.stopPropagation();
      const bounds = trigger.getBoundingClientRect();
      const { x, y } = lastPointerPosition.current;
      const popupWidth = 220;
      const popupHeight = Math.min(420, menuItems.length * 34 + 12);
      const openLeft = x + popupWidth > window.innerWidth;
      const openAbove = y + popupHeight > window.innerHeight;
      setEditorMenuPlacement(`${openAbove ? 'top' : 'bottom'}${openLeft ? 'Right' : 'Left'}` as 'bottomLeft' | 'bottomRight' | 'topLeft' | 'topRight');
      setEditorMenuOffset([
        x - (openLeft ? bounds.right : bounds.left),
        y - (openAbove ? bounds.top : bounds.bottom),
      ]);
      setEditorMenuOpen(true);
    };
    window.addEventListener('pointermove', trackPointer, true);
    window.addEventListener('keydown', openEditorMenuAtPointer, true);
    return () => {
      window.removeEventListener('pointermove', trackPointer, true);
      window.removeEventListener('keydown', openEditorMenuAtPointer, true);
    };
  }, [editorMenuOpen]);

  const handleMenuClick = (item: { key: string } | undefined) => {
    if (!item) return;
    setEditorMenuOpen(false);
    setSelectedKey(Number(item.key));
    controllerView(Number(item.key));
  };

  const handleProjectFolder = () => {
    console.log('..:: Open Project Folder ::..') ;
    window.electronAPI.send('open-project-folder', null);
  }

  const exportMenu = {
    items: [
      { key: 'game-export-butano', label: t('topbar.exportButano') },
      { key: 'game-export-executable', label: t('topbar.exportExecutable') },
      { key: 'game-export-web', label: t('topbar.exportWeb') },
    ],
    onClick: ({ key }: { key: string }) => window.dispatchEvent(new Event(key)),
  };

  const handleSaveSettingsLocalStorage = () => {
    if (settings) {
      localStorage.setItem("appSettings", JSON.stringify(settings));
    }
  }
  
  const editorAttention = getEditorAttention(context, palettes.palettes.length ? palettes.palettes : loadPaletteLibrary());
  const menuItems = EDITORS.map(editor => ({ key: String(editor.id), label: <WarningField overlay warning={Boolean(editorAttention[editor.id])} message={t('events.hierarchyWarning')} style={{ paddingRight: 12 }}>{t(editor.labelKey)}</WarningField> }));
  const activeEditor = getEditor(Number(selectedKey));

  const menu = {
    items: menuItems,
    defaultActiveFirst: false,
    onClick: ({ key }: { key: string }) => handleMenuClick(menuItems.find(item => item.key === key)),
  };

  useEffect(() => {
    const menuItem = menu.items.find(item => item.key === contenView.toString());
    if (menuItem) {
      handleMenuClick(menuItem);
    } else {
      console.warn('..: Menu item not found for contenView:', contenView);
    }
  }, [contenView]);

  // emulator start/stop handled by BuildStateProvider; no local listeners needed
  useEffect(() => {}, [isBuilding, isRunning]);

  return (
    <Flex data-preview-topbar style={{
      width: '100%',
      height: '100%',
      boxSizing: 'border-box',
      paddingInline: '10px', 
      paddingBlock: '5px', 
      backgroundColor: token.colorBgBase,
      alignItems: 'center', 
      justifyContent: 'space-between',
      position: 'relative',
    }}>
      <Dropdown menu={menu} placement={editorMenuPlacement} trigger={['click']} open={editorMenuOpen} onOpenChange={setEditorMenuOpen} align={{ offset: editorMenuOffset }} autoFocus={false}>
        <Button ref={editorMenuTrigger} data-tour="editors" onClick={() => { setEditorMenuPlacement('bottomLeft'); setEditorMenuOffset([0, 0]); }} style={{ width: 'fit-content', minWidth: 150, maxWidth: 280, display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'start' }}>
            {t(activeEditor.labelKey)}
          </span>
          <DownOutlined style={{ flex: '0 0 auto' }} />
        </Button>
      </Dropdown>
      {activeEditor.supportsZoom && (
        <Flex style={{ gap: 5, alignItems: 'center', position: 'absolute', left: '50%', transform: 'translateX(-50%)' }}>
          <Tooltip title={t('topbar.zoomOut')}>
            <Button size="middle" style={{ height: 32, width: 32 }} onClick={() => handleZoomChange(-1)}>-</Button>
          </Tooltip>
          <Tooltip title={t('topbar.zoomReset')}>
            <Button size="middle" color="default" variant="text" style={{ paddingInline: '10px' }} onClick={resetZoom}>{userSettings.zoom}%</Button>
          </Tooltip>
          <Tooltip title={t('topbar.zoomIn')}>
            <Button size="middle" style={{ height: 32, width: 32 }} onClick={() => handleZoomChange(1)}>+</Button>
          </Tooltip>
        </Flex>
      )}
      <Flex style={{ gap: 8, alignItems: 'center' }}>
        {isWorldEditor && <Input
          placeholder={t('common.search')}
          aria-label={t('common.search')}
          data-testid="topbar-search"
          prefix={<SearchOutlined aria-hidden="true" />}
          allowClear
          value={settingUtils.worldSceneSearch ?? ''}
          onChange={event => {
            const worldSceneSearch = event.target.value;
            setSettingUtils(previous => ({ ...previous, worldSceneSearch }));
          }}
        />}
        <Tooltip title={t('topbar.openFolder')} >
          <Button 
            icon={ <FolderOpenOutlined /> } 
            onClick={() => handleProjectFolder()}
            style={{ paddingInline: '10px' }}
          />
        </Tooltip>
        <Tooltip title={t('topbar.export')}>
          <Dropdown menu={exportMenu} trigger={['click']} disabled={isBuilding}>
            <Button
              icon={<ExportOutlined />}
              aria-label={t('topbar.export')}
              disabled={isBuilding}
              style={{ paddingInline: '10px' }}
            />
          </Dropdown>
        </Tooltip>
        <Tooltip title={isCancelling ? t('compiler.cancelling') : isBuilding && isBuildButtonHovered ? t('topbar.stop') : t('topbar.build')}>
          <Button 
            danger={isBuilding && isBuildButtonHovered}
            icon={isCancelling ? <LoadingOutlined spin /> : isBuilding ? (isBuildButtonHovered ? <CloseCircleOutlined /> : <LoadingOutlined spin />) : <ToolFilled />}
            disabled={isRunning || isCancelling}
            onMouseEnter={() => setIsBuildButtonHovered(true)}
            onMouseLeave={() => setIsBuildButtonHovered(false)}
            onClick={(e) => { 
              e.stopPropagation();
              if (isBuilding) {
                if (isCancelling) return;
                console.log('..: TopBar Stop build');
                cancelBuild();
                return;
              }
              console.log('..: TopBar Build - request compile'); 
              setBuilding(true);
              window.electronAPI.send('compile-project', null); 
            }}
            style={{ marginLeft: '15px', paddingInline: '10px' }}
          />
        </Tooltip>
        <Tooltip title={isRunning ? t('topbar.stop') : t('topbar.play')}>
          <Button 
            data-tour="play"
            icon={ isRunning ? <CloseCircleOutlined /> : <PlaySquareOutlined /> }
            disabled={isBuilding}
            onClick={(e) => {
              e.stopPropagation();
              if (isRunning) { 
                console.log('..: TopBar Stop emulator'); 
                window.electronAPI.send('stop-emulator', null); 
              }
              else { 
                handleSaveSettingsLocalStorage();
                console.log('..: TopBar Run-live requested'); 
                window.electronAPI.send('run-live', settings);
              }
            }}
            style={{ paddingInline: '10px' }}
          />
        </Tooltip>
      </Flex>
    </Flex >
  );
};

export default TopBar;
