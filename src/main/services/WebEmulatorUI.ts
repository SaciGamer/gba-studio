export const webTouchControlsCSS = `
#player:not(.web-touch) .ejs_virtualGamepad_parent{display:none}
#player.web-touch{--safe-top:env(safe-area-inset-top,0px);--safe-bottom:env(safe-area-inset-bottom,0px);--safe-left:env(safe-area-inset-left,0px);--safe-right:env(safe-area-inset-right,0px)}
#player.web-touch.web-portrait.web-running{
  --controls-height:clamp(152px,42dvh,280px);
  width:min(720px,100vw);height:100dvh;aspect-ratio:auto;
}
#player.web-touch.web-portrait.web-running .ejs_canvas_parent{
  position:relative;width:min(calc(100% - var(--safe-left) - var(--safe-right)),calc((100dvh - var(--controls-height) - var(--safe-top) - var(--safe-bottom))*1.5));
  height:auto;aspect-ratio:3/2;margin:var(--safe-top) auto 0;
}
#player.web-touch .ejs_virtualGamepad_parent{
  --side-size:clamp(64px,min(25vw,29dvh),120px);
  --side-bottom:clamp(36px,10dvh,50px);
  left:var(--safe-left);right:var(--safe-right);bottom:var(--safe-bottom);width:auto;height:calc(100% - var(--safe-top) - var(--safe-bottom));pointer-events:none;
}
#player.web-touch.web-portrait .ejs_virtualGamepad_parent{
  --side-size:min(clamp(66px,26vw,120px),calc(var(--controls-height) - 84px));--side-bottom:42px;
  left:50%;right:auto;transform:translateX(-50%);width:min(calc(100% - var(--safe-left) - var(--safe-right)),480px);height:var(--controls-height);
}
#player.web-touch :is(.ejs_virtualGamepad_left,.ejs_virtualGamepad_right){width:var(--side-size);height:var(--side-size);bottom:var(--side-bottom)}
#player.web-touch .ejs_virtualGamepad_left{left:clamp(8px,3vw,18px)}
#player.web-touch .ejs_virtualGamepad_right{right:clamp(8px,3vw,18px)}
#player.web-touch .ejs_virtualGamepad_parent :is(.ejs_virtualGamepad_button,.ejs_dpad_main){pointer-events:auto;touch-action:none}
#player.web-touch .ejs_virtualGamepad_parent .b_dpad{position:absolute;inset:0!important}
#player.web-touch .ejs_virtualGamepad_parent :is(.b_a,.b_b){display:grid;place-items:center;width:clamp(34px,48%,52px);height:auto;aspect-ratio:1;line-height:1;font-size:clamp(18px,5vw,26px)!important}
#player.web-touch .ejs_virtualGamepad_parent .b_a{left:auto!important;right:0!important;top:8%!important}
#player.web-touch .ejs_virtualGamepad_parent .b_b{left:0!important;right:auto!important;top:49%!important}
#player.web-touch .ejs_virtualGamepad_parent :is(.b_l,.b_r){top:auto!important;bottom:calc(100% + 5px);height:28px!important;line-height:26px!important;font-size:16px!important}
#player.web-touch .ejs_virtualGamepad_bottom{display:flex;justify-content:center;gap:12px;left:0;right:0;bottom:6px;width:auto;margin:0}
#player.web-touch .ejs_virtualGamepad_bottom .ejs_virtualGamepad_button{position:relative;left:auto!important;width:auto;min-width:56px;padding-inline:8px;font-size:12px!important}
#player.web-touch .ejs_virtualGamepad_open{top:calc(var(--safe-top) + 5px);right:calc(var(--safe-right) + 5px)}
`;

/** Serialized into the player; keep this function independent of module globals. */
export function installWebEmulatorUI(title: string) {
  const web = window as any;
  const player = document.getElementById('player')!;
  const portraitViewport = matchMedia('(orientation: portrait)');
  const coarsePointer = matchMedia('(pointer: coarse), (any-pointer: coarse)');
  const browserIsMobile = web.navigator.userAgentData?.mobile === true || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  let usedTouch = false;

  const isPortrait = () => {
    // A fixed-size embed can have a landscape viewport on a portrait phone.
    if (window !== window.top) {
      if (screen.orientation?.type) return screen.orientation.type.startsWith('portrait');
      if (typeof web.orientation === 'number') return web.orientation % 180 === 0;
      if (screen.width && screen.height) return screen.height >= screen.width;
    }
    return portraitViewport.matches;
  };
  const updateLayout = () => {
    const touch = usedTouch || browserIsMobile || navigator.maxTouchPoints > 0 || coarsePointer.matches;
    player.classList.toggle('web-touch', touch);
    player.classList.toggle('web-portrait', touch && isPortrait());
    if (touch) web.EJS_browserMode = 1;
    const emulator = web.EJS_emulator;
    if (!emulator?.started) return;
    emulator.virtualGamepad.classList.toggle('ejs-vgamepad-active', touch);
    if (touch) emulator.toggleVirtualGamepad(emulator.getSettingValue('virtual-gamepad') !== 'disabled');
  };
  const observeTouch = () => {
    if (usedTouch) return;
    usedTouch = true;
    updateLayout();
  };
  const observeTouchPointer = (event: PointerEvent) => {
    if (event.pointerType === 'touch') observeTouch();
  };
  document.addEventListener('touchstart', observeTouch, { capture: true, passive: true, once: true });
  document.addEventListener('pointerdown', observeTouchPointer, { capture: true, passive: true });
  for (const query of [portraitViewport, coarsePointer]) {
    if (query.addEventListener) query.addEventListener('change', updateLayout);
    else query.addListener(updateLayout);
  }
  screen.orientation?.addEventListener?.('change', updateLayout);
  window.addEventListener('orientationchange', updateLayout);
  window.addEventListener('resize', updateLayout);
  updateLayout();

  web.EJS_Buttons.exitEmulation = {
    visible: true,
    displayName: 'Exit - ' + title,
    callback: () => {
      const emulator = web.EJS_emulator;
      if (!emulator?.started) return;
      emulator.gameManager.saveSaveFiles();
      emulator.gameManager.FS.syncfs(false, () => location.reload());
    },
  };
  // Runtime diagnostics belong to the editor, never to the published game.
  web.EJS_onGameStart = () => {
    player.classList.add('web-running');
    updateLayout();
    web.EJS_emulator?.setRuntimeMonitorEnabled?.(false);
  };
}
