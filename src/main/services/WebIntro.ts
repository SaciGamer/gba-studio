/** All geometry uses the supplied 1024px console artwork (screen: 150,247,724,480). */
export const webIntroCSS = `
#intro{position:absolute;inset:0;overflow:hidden;z-index:3}
#intro-console{position:absolute;width:45%;left:27.5%;top:110%;z-index:2;pointer-events:none}
#play{position:absolute;left:50%;top:55%;width:33%;aspect-ratio:236/138;transform:translate(-50%,-50%);padding:0;border:0;background:none;cursor:pointer}
#cartridge{position:absolute;inset:0;display:block;transform-origin:center}#cartridge img{position:absolute;inset:0;width:100%;height:100%}#cartridge .cover{left:14.41%;top:23.91%;width:72.03%;height:63.04%;object-fit:cover;border-radius:3px}#cartridge:after{content:'';position:absolute;inset:0;background:linear-gradient(135deg,transparent 46%,#ffffff33 46%,#ffffff33 54%,transparent 54%) no-repeat;background-size:300% 100%;animation:cartridge-shine 1.73031s linear infinite;mask:url('./intro/front.png') center/100% 100% no-repeat}
#play:focus-visible{outline:3px solid var(--web-primary);outline-offset:8px}#play:disabled{cursor:default;animation:none}#play:disabled #cartridge{animation:none}#play:disabled #cartridge:after{display:none}
@keyframes cartridge-shine{0%{background-position:100% 0;opacity:0}0.37045%{background-position:100% 0;opacity:1}41.83586%{background-position:0% 0;opacity:1}42.20689%,100%{background-position:0% 0;opacity:0}}
@media(prefers-reduced-motion:reduce){#cartridge:after{animation:none;opacity:0}}
`;

/** Serialized into the exported player, with no module dependencies. */
export function installWebIntro() {
  const load = () => {
    const loader = document.createElement('script');
    loader.src = './emulatorjs/data/loader.js';
    loader.onerror = () => { document.getElementById('error')!.hidden = false; };
    document.body.appendChild(loader);
  };
  const previous = (window as any).EJS_onGameStart;
  (window as any).EJS_onGameStart = () => { previous?.(); document.getElementById('game')?.focus(); };
  const intro = document.getElementById('intro');
  if (!intro) { load(); return; }
  const button = document.getElementById('play') as HTMLButtonElement;
  const cartridge = document.getElementById('cartridge')!;
  const consoleImage = document.getElementById('intro-console')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const idle = cartridge.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-8px)' }, { transform: 'translateY(0)' }], { duration: 1500, iterations: Infinity, easing: 'ease-in-out' });
  if (reduced) idle.cancel();
  let hover: Animation | undefined;
  const suspend = () => {
    if (button.disabled || reduced) return;
    const from = getComputedStyle(cartridge).transform;
    idle.pause();
    hover?.cancel();
    hover = cartridge.animate([{ transform: from }, { transform: 'translateY(-16px)' }], { duration: 180, fill: 'forwards', easing: 'ease-out' });
  };
  const resume = () => {
    if (button.disabled || reduced) return;
    const from = getComputedStyle(cartridge).transform;
    hover?.cancel();
    hover = cartridge.animate([{ transform: from }, { transform: 'translateY(0)' }], { duration: 180, fill: 'forwards', easing: 'ease-in' });
    const returning = hover;
    void returning.finished.then(() => { if (hover !== returning || button.disabled) return; returning.cancel(); idle.currentTime = 0; idle.play(); }).catch(() => {});
  };
  button.addEventListener('pointerenter', suspend);
  button.addEventListener('pointerleave', resume);
  const animate = async (element: HTMLElement, frames: Keyframe[], duration: number) => {
    const animation = element.animate(frames, { duration: reduced ? 1 : duration, fill: 'forwards', easing: 'ease-in-out' });
    await animation.finished;
  };
  button.addEventListener('click', async () => {
    const startTransform = getComputedStyle(cartridge).transform;
    button.disabled = true;
    idle.cancel();
    hover?.cancel();
    try {
      await Promise.all([...Array.from(intro.querySelectorAll('img')), ...['side.png', 'back.png'].map(name => { const image = new Image(); image.src = './intro/' + name; return image; })].map(image => image.decode()));
      await animate(cartridge, [{ transform: startTransform }, { transform: 'scaleX(0.16)' }], 260);
      cartridge.innerHTML = '<img src="./intro/side.png" alt="" style="left:42%;width:16%">';
      await animate(cartridge, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(1)' }], 90);
      cartridge.innerHTML = '<img src="./intro/back.png" alt="">';
      await animate(cartridge, [{ transform: 'scaleX(0.16)' }, { transform: 'scaleX(1)' }], 260);
      await animate(button, [{ top: '55%', width: '33%' }, { top: '8%', width: '20%' }], 550);
      await animate(consoleImage, [{ top: '110%' }, { top: '20%' }], 500);
      await animate(button, [{ top: '8%' }, { top: '35%' }], 550);
      button.style.visibility = 'hidden';
      await animate(consoleImage, [{ width: '45%', left: '27.5%', top: '20%' }, { width: '142.222222%', left: '-21.111111%', top: '-51.458333%' }], 750);
      intro.remove();
      load();
    } catch {
      document.getElementById('error')!.hidden = false;
    }
  }, { once: true });
}
