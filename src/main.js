import { Game } from './core/Game.js';
import { AIRCRAFT } from './aircraft/defs.js';
import { MODES, PLANNED_MODES } from './modes/modes.js';
import { Airbase } from './world/Airbase.js';

const $ = (id) => document.getElementById(id);
const settings = JSON.parse(localStorage.getItem('ufg.settings') || '{}');

async function boot() {
  const game = new Game();
  window.__game = game; // handy for debugging in the console
  try {
    await game.init();
  } catch (e) {
    $('loading').textContent = `Failed to load: ${e.message}. WebGL2 is required.`;
    throw e;
  }
  $('loading').classList.add('hidden');

  // ---- menu ----
  const selA = $('sel-aircraft'), selM = $('sel-mode'), selS = $('sel-spawn'), selQ = $('sel-quality');
  for (const [id, def] of Object.entries(AIRCRAFT)) selA.add(new Option(def.name, id));
  for (const M of MODES) selM.add(new Option(M.title, M.id));
  for (const name of PLANNED_MODES) { const o = new Option(`${name} (coming soon)`, ''); o.disabled = true; selM.add(o); }
  const modeById = (id) => MODES.find((m) => m.id === id) || MODES[0];
  const showDesc = () => { const M = modeById(selM.value); $('mode-desc').textContent = M.desc; selS.value = M.defaultSpawn; };
  selM.value = settings.mode || 'free';
  showDesc();
  selM.onchange = showDesc;
  selQ.value = settings.quality || 'medium';
  $('chk-invert').checked = !!settings.invert;
  $('chk-sound').checked = settings.sound !== false;
  game.setQuality(selQ.value);
  game.input.invertPitch = $('chk-invert').checked;

  const save = () => localStorage.setItem('ufg.settings', JSON.stringify({ mode: selM.value, quality: selQ.value, invert: $('chk-invert').checked, sound: $('chk-sound').checked }));
  const applySettings = () => {
    game.setQuality(selQ.value);
    game.input.invertPitch = $('chk-invert').checked;
    game.audio.setEnabled($('chk-sound').checked);
    save();
  };
  const closeMenu = () => { $('menu').classList.add('hidden'); game.input.pressed.clear(); game.paused = false; game.last = performance.now(); };
  game.openMenu = () => {
    game.paused = true;
    game.audio.mute();
    $('btn-resume').classList.remove('hidden');
    $('menu').classList.remove('hidden');
  };

  $('btn-start').onclick = () => {
    applySettings();
    game.audio.start();
    game.audio.setEnabled($('chk-sound').checked);
    closeMenu();
    game.startMode(modeById(selM.value), selS.value);
  };
  $('btn-resume').onclick = () => { applySettings(); game.audio.start(); closeMenu(); };
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && game.paused && game.mode) $('btn-resume').click(); });

  $('menu').classList.remove('hidden');
  // Menu backdrop: slow orbit around the parked jet
  const sp = Airbase.runwaySpawn();
  game.player.spawn(sp.position, sp.heading, 0, true);
  game.camera.position.set(sp.position.x + 18, sp.position.y + 6, sp.position.z - 22);
  game.camera.lookAt(sp.position.x, sp.position.y + 2, sp.position.z);
  game.run();
}

boot();
