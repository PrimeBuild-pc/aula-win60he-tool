// Interface sounds synthesized with Web Audio: no audio files, nothing to download.
const STORAGE = 'studio-sounds';
let ctx, master, noise, enabled = true, lastTick = 0;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.06, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const vary = value => value * (0.92 + Math.random() * 0.16);

// Bright switch click: filtered noise burst.
function click(at, freq, gain, length = 0.025) {
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), env = ctx.createGain();
  src.buffer = noise;
  filter.type = 'bandpass'; filter.frequency.value = vary(freq); filter.Q.value = 1.4;
  env.gain.setValueAtTime(gain, at);
  env.gain.exponentialRampToValueAtTime(0.001, at + length);
  src.connect(filter).connect(env).connect(master);
  src.start(at); src.stop(at + length + 0.01);
}

// Low "thock" of the keycap bottoming out.
function thock(at, freq, gain, length = 0.045) {
  const osc = ctx.createOscillator(), env = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(vary(freq), at);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.55, at + length);
  env.gain.setValueAtTime(gain, at);
  env.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(env).connect(master);
  osc.start(at); osc.stop(at + length + 0.01);
}

const SOUNDS = {
  key: t => { click(t, 3600, 0.5); thock(t + 0.004, 190, 0.35); },
  // Crisp tactile press, short body, then a lighter upstroke tick.
  nav: t => { click(t, 4800, 0.55, 0.016); thock(t + 0.003, 340, 0.3, 0.03); click(t + 0.075, 6200, 0.2, 0.01); },
  on: t => { click(t, 2600, 0.4, 0.018); click(t + 0.035, 4400, 0.45, 0.02); },
  off: t => { click(t, 4400, 0.35, 0.018); click(t + 0.035, 2400, 0.4, 0.02); },
  select: t => click(t, 5200, 0.35, 0.014),
  tick: t => click(t, 6500, 0.18, 0.008),
};

export function playSound(name) {
  if (!enabled || typeof AudioContext === 'undefined') return;
  const now = audio().currentTime;
  if (name === 'tick') {
    if (now - lastTick < 0.045) return; // Sliders fire input on every pixel.
    lastTick = now;
  }
  SOUNDS[name]?.(now);
}

export function initSounds(toggle) {
  try { enabled = localStorage.getItem(STORAGE) !== 'off'; } catch { /* Default on. */ }
  toggle.checked = enabled;
  toggle.addEventListener('change', () => {
    enabled = toggle.checked;
    try { localStorage.setItem(STORAGE, enabled ? 'on' : 'off'); } catch { /* Storage can be disabled. */ }
  });
  document.addEventListener('click', e => {
    const target = e.target.closest('button, a[href], [data-key], [role="button"]');
    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
    playSound(target.closest('#nav') ? 'nav' : 'key');
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.type === 'checkbox' || t.type === 'radio') playSound(t.checked ? 'on' : 'off');
    else if (t.type !== 'range' && t.type !== 'file') playSound('select');
  });
  document.addEventListener('input', e => { if (e.target.type === 'range') playSound('tick'); });
}
