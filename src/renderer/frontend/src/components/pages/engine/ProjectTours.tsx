import { App, Button, Space, Tour } from 'antd';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n/I18n';

type TourKind = 'engine' | 'beginner';
type TourPreferences = { engineTourPending?: boolean; dismissedBeginnerTours?: string[] };
type Step = { id: string; selector?: string; fallback?: string; placement?: 'left' | 'right' | 'top' | 'bottom' };

const engineSteps: Step[] = [
  { id: 'editors', selector: '[data-tour="editors"]' },
  { id: 'library', selector: '[data-testid="left-panel"]', placement: 'right' },
  { id: 'world', selector: '[data-testid="game-world-viewport"]' },
  { id: 'inspector', selector: '[data-testid="right-panel-scroll"]', placement: 'left' },
  { id: 'play', selector: '[data-tour="play"]' },
];
const beginnerSteps: Step[] = [
  { id: 'scene', selector: '[data-tour="add-scene"]', placement: 'bottom' },
  { id: 'configure', selector: '[data-testid="right-panel-scroll"]', placement: 'left' },
  { id: 'start', selector: '[data-testid="right-panel-scroll"]', placement: 'left' },
  { id: 'event', selector: '[data-tour="add-init-event"] button', fallback: '[data-testid="right-panel-scroll"]', placement: 'top' },
  { id: 'save' },
  { id: 'play', selector: '[data-tour="play"]' },
];

function visibleTarget(selector?: string): HTMLElement | null {
  if (!selector) return null;
  const target = document.querySelector<HTMLElement>(selector);
  return target?.getClientRects().length && getComputedStyle(target).visibility !== 'hidden' ? target : null;
}

export default function ProjectTours({ projectId, createdFromBlank, hasScene, hasStartingScene, placingScene, setStartingScene }: {
  projectId?: string;
  createdFromBlank?: boolean;
  hasScene: boolean;
  hasStartingScene: boolean;
  placingScene: boolean;
  setStartingScene?: () => void;
}) {
  const { t } = useI18n();
  const { notification } = App.useApp();
  const [preferences, setPreferences] = useState<TourPreferences | null>(null);
  const [current, setCurrent] = useState(0);
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    window.electronAPI?.loadPreferences().then((value: TourPreferences) => {
      if (!cancelled) setPreferences(value);
    }).catch((error: unknown) => console.error('Could not load onboarding preferences', error));
    return () => { cancelled = true; };
  }, []);

  const kind: TourKind | null = preferences?.engineTourPending === true
    ? 'engine'
    : preferences && createdFromBlank && projectId && !preferences.dismissedBeginnerTours?.includes(projectId)
      ? 'beginner' : null;
  const definitions = kind === 'engine' ? engineSteps : beginnerSteps;
  const step = definitions[current];
  const isPlacing = kind === 'beginner' && step.id === 'scene' && placingScene;
  const selector = kind && (isPlacing ? '[data-testid="game-world-viewport"]' : step.selector);
  const fallback = kind ? step.fallback : undefined;

  useLayoutEffect(() => {
    if (!selector) {
      setTarget(null);
      return;
    }
    const findTarget = () => setTarget(visibleTarget(selector) ?? visibleTarget(fallback));
    findTarget();
    // The scene event controls can mount after the tour step is displayed.
    if (!fallback) return;
    const panel = visibleTarget(fallback);
    if (!panel) return;
    const observer = new MutationObserver(findTarget);
    observer.observe(panel, { childList: true, subtree: true, attributeFilter: ['hidden'] });
    return () => observer.disconnect();
  }, [selector, fallback]);
  if (!kind) return null;

  const dismiss = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await window.electronAPI.dismissOnboardingTour(kind, projectId);
      setCurrent(0);
      setPreferences(previous => kind === 'engine'
        ? { ...previous, engineTourPending: false }
        : projectId ? { ...previous, dismissedBeginnerTours: [...(previous?.dismissedBeginnerTours ?? []), projectId] } : previous);
    } catch {
      notification.error({ message: t('tour.saveError') });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const last = current === definitions.length - 1;
  const waitingForAction = kind === 'beginner'
    && ((definitions[current].id === 'scene' && !hasScene) || (definitions[current].id === 'start' && !hasStartingScene));

  return <Tour
    key={kind}
    open
    current={current}
    onChange={setCurrent}
    onClose={() => void dismiss()}
    mask={target ? { color: 'rgba(0, 0, 0, 0.24)' } : false}
    rootClassName="gba-onboarding-tour"
    zIndex={950}
    scrollIntoViewOptions={false}
    steps={definitions.map(({ id, placement }, index) => ({
      title: t(`tour.${kind}.${id}.title`),
      description: <>
        {t(`tour.${kind}.${id}.body`)}
        {kind === 'beginner' && id === 'start' && !hasStartingScene && setStartingScene &&
          <div style={{ marginTop: 8 }}><Button size="small" onClick={setStartingScene}>{t('tour.beginner.start.action')}</Button></div>}
      </>,
      target: index === current ? target : null,
      placement: index === current && isPlacing ? 'bottom' : placement,
    }))}
    actionsRender={() => <Space wrap size="small">
      <Button size="small" type="text" disabled={saving} onClick={() => void dismiss()}>{t('tour.skip')}</Button>
      {current > 0 && <Button size="small" disabled={saving} onClick={() => setCurrent(current - 1)}>{t('tour.previous')}</Button>}
      <Button size="small" type="primary" loading={saving} disabled={waitingForAction}
        onClick={() => last ? void dismiss() : setCurrent(current + 1)}>
        {t(last ? 'tour.finish' : 'tour.next')}
      </Button>
    </Space>}
  />;
}
