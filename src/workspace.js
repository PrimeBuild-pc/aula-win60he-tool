import { KEY_GROUPS, keyLabel, physicalLabel, CODE_TO_HID } from './keycodes.js';
import { DEFAULT_LIGHT, LIGHT_EFFECTS, rgbFromHex, lightingMatches } from './settings.js';
import { ADVANCED_MODES, advancedRegisters } from './advanced.js';
import { initLanguage, translate } from './i18n.js';
import { initAdvancedEditor } from './advanced-ui.js';
import { RGB_DESCRIPTIONS } from './rgb-shortcuts.js';
import { initSounds } from './sounds.js';

const $ = id => document.getElementById(id);
const preferences = {
  get(key, fallback) { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* Storage can be disabled. */ } },
};

export function initWorkspace({ aula, ui, task, toast, log, renderAll, renderKeymap, drawKeyboard, physicalRows, mapOf, refresh, setButtons, setStatus, stopLive }) {
  const colorScheme = matchMedia('(prefers-color-scheme: light)');
  const theme = preferences.get('studio-theme', 'system');
  $('themeSelect').value = ['system', 'dark', 'light'].includes(theme) ? theme : 'system';
  const applyTheme = () => {
    const selected = $('themeSelect').value;
    document.documentElement.dataset.theme = selected === 'system' ? (colorScheme.matches ? 'light' : 'dark') : selected;
    document.querySelector('meta[name="theme-color"]').content = document.documentElement.dataset.theme === 'light' ? '#f3f5f8' : '#0a0c10';
    preferences.set('studio-theme', selected);
  };
  $('themeSelect').addEventListener('change', applyTheme);
  colorScheme.addEventListener('change', applyTheme);
  applyTheme();
  initSounds($('soundToggle'));

  function navigate(view, updateHash = true) {
    if (ui.captureMapping) cancelCapture();
    ui.stopMacroRecording?.();
    const button = [...$('nav').children].find(b => b.dataset.view === view) || $('nav').firstElementChild;
    view = button.dataset.view;
    for (const b of $('nav').children) {
      b.classList.toggle('active', b === button);
      if (b === button) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.dataset.view === view));
    const rgbOnly = view === 'rgb';
    if (ui.mapRgbOnly !== rgbOnly) {
      ui.mapRgbOnly = rgbOnly;
      ui.mapPoolCode = null;
      $('mapSearch').value = '';
      if (rgbOnly) { ui.mapEditing = true; ui.layer = 1; }
      $(rgbOnly ? 'rgbShortcutEditor' : 'mapLayoutHome').appendChild($('mapLayoutCard'));
      renderKeymap();
      document.dispatchEvent(new Event('studio:map'));
    }
    if (view !== 'test') stopLive();
    if (updateHash && location.hash !== `#${view}`) history.pushState(null, '', `#${view}`);
    document.title = `WIN60 HE Studio · ${button.textContent.trim()}`;
  }
  // Use the same path for sidebar, quick actions, deep links and browser back.
  $('nav').addEventListener('click', e => {
    const button = e.target.closest('[data-view]');
    if (button) navigate(button.dataset.view);
  });
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => navigate(b.dataset.go)));
  addEventListener('popstate', () => navigate(location.hash.slice(1), false));
  addEventListener('hashchange', () => navigate(location.hash.slice(1), false));
  navigate(location.hash.slice(1) || 'overview', false);

  aula.onDisconnect = () => {
    ui.stopMacroRecording?.();
    ui.connected = false;
    ui.calibration = false;
    stopLive();
    aula.state = null;
    setStatus('Disconnessa · riconnetti', 'warn');
    $('calibrationStatus').textContent = 'Connessione interrotta. Riconnetti prima di usare i sensori.';
    renderAll();
    setButtons();
  };
  $('btnDisconnect').addEventListener('click', () => task($('btnDisconnect'), async () => {
    ui.stopMacroRecording?.();
    await aula.disconnect();
    ui.connected = false;
    ui.followPerf = null;
    setStatus('Non connesso', 'idle');
    renderAll();
  }));
  $('btnRefresh').addEventListener('click', () => task($('btnRefresh'), refresh, 'Stato aggiornato'));
  $('btnSaveSettings').addEventListener('click', () => task($('btnSaveSettings'), () => aula.saveSettings(), 'Salvataggio memoria confermato', { writes: true }));
  $('btnSystemApply').addEventListener('click', () => task($('btnSystemApply'), async () => { await aula.switchSystem($('deviceSystem').value); renderDevice(); }, 'Modalità sistema verificata', { persist: true }));
  $('btnSuperResponse').addEventListener('click', () => task($('btnSuperResponse'), async () => {
    const light = await aula.readLighting();
    await aula.writeLighting({ ...light, superResponse: $('deviceSuperResponse').checked }); renderAll();
  }, 'Super Response verificata', { persist: true }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopLive(); });

  // Mapping: searchable functions, category filters, physical key capture and draft feedback.
  let category = 'Tutte';
  const aliases = { Navigazione: 'frecce arrows arrow left right up down insert delete canc home end pagina flechas izquierda derecha arriba abajo стрелка влево вправо вверх вниз 矢印 左 右 上 下 mũi tên 方向鍵 方向键 flèches pfeil חץ 화살표 strzałki seta ok tuşu سهم panah جهت nyíl стрілка', Media: 'volume audio musica play pause mute volumen sonido громкость звук 音量 音声 âm lượng lautstärke עוצמה 볼륨 głośność ses صوت صدا hangerő гучність', Modificatori: 'ctrl shift alt win control modificador модификатор 修飾 bổ trợ 修飾鍵 修饰键 modificateur zusatztaste מקש צירוף 조합 modyfikator değiştirici مفاتيح التعديل pengubah کلید ترکیبی módosító модифікатор', Controllo: 'invio spazio esc escape backspace enter space espacio пробел ввод スペース 改行 phím cách 空格 輸入 entrée espace eingabe leertaste רווח 스페이스 엔터 spacja espaço boşluk مسافة spasi فاصله szóköz пробіл', Funzione: 'function funzione función функция ファンクション chức năng 功能 fonction funktion פונקציה 기능 funkcja função işlev وظيفة fungsi عملکرد funkció функція', 'Tastierino numerico': 'numpad keypad numeric pad tastierino numerico teclado numérico цифровая клавиатура テンキー bàn phím số 數字鍵盤 数字键盘 pavé numérique ziffernblock מקלדת מספרים 숫자 키패드 klawiatura numeryczna sayısal tuş takımı لوحة الأرقام angka کلیدهای عددی numerikus цифрова клавіатура' };
  for (const group of ['Tutte', ...Object.keys(KEY_GROUPS)]) {
    const b = document.createElement('button');
    b.textContent = group;
    b.dataset.group = group;
    b.addEventListener('click', () => { category = group; renderFunctions(); });
    $('mapCategories').appendChild(b);
  }
  function renderFunctions() {
    const search = $('mapSearch').value.trim().toLowerCase();
    const selectedCategory = ui.mapRgbOnly ? 'RGB' : category;
    $('mapCategories').hidden = ui.mapRgbOnly;
    $('mapChoices').replaceChildren();
    for (const b of $('mapCategories').children) {
      b.classList.toggle('active', b.dataset.group === selectedCategory);
      b.setAttribute('aria-pressed', b.dataset.group === selectedCategory);
    }
    for (const [group, codes] of Object.entries(KEY_GROUPS)) {
      if (selectedCategory !== 'Tutte' && selectedCategory !== group) continue;
      for (const [code, name] of Object.entries(codes)) {
        const description = RGB_DESCRIPTIONS[code] || '';
        if (search && !`${name} ${group} ${translate(group, $('languageSelect').value)} ${aliases[group] || ''} ${description} ${translate(description, $('languageSelect').value)}`.toLowerCase().includes(search)) continue;
        const b = document.createElement('button');
        b.textContent = name === '—' ? 'Nessuna' : name;
        b.className = 'function-key';
        b.title = description || group;
        if (description) b.setAttribute('aria-label', description);
        const active = ui.mapEditing ? ui.mapPoolCode === Number(code) : $('mapTarget').value === code;
        b.setAttribute('aria-pressed', active);
        b.classList.toggle('active', active);
        b.dataset.code = code;
        b.draggable = ui.mapEditing;
        b.addEventListener('dragstart', e => {
          if (!ui.mapEditing || ui.busy || !ui.connected) return e.preventDefault();
          e.dataTransfer.setData('application/x-win60-keycode', code);
          e.dataTransfer.effectAllowed = 'copy';
        });
        b.addEventListener('click', () => {
          if (ui.busy) return;
          if (ui.mapEditing) ui.mapPoolCode = Number(code);
          $('mapTarget').value = code;
          updateMapPreview(); renderFunctions();
          $('mapChoices').querySelector(`[data-code="${code}"]`)?.focus({ preventScroll: true });
        });
        $('mapChoices').appendChild(b);
      }
    }
    if (!$('mapChoices').children.length) {
      const p = document.createElement('p');
      p.className = 'hint'; p.textContent = 'Nessuna funzione trovata. Prova un altro nome.';
      $('mapChoices').appendChild(p);
    }
  }
  function updateMapPreview() {
    if (ui.mapKey == null) return;
    $('mapFrom').textContent = physicalLabel(ui.mapKey);
    $('mapTo').textContent = keyLabel(Number($('mapTarget').value));
    $('mapDraft').textContent = Number($('mapTarget').value) === mapOf(ui.layer, ui.mapKey) ? 'Nessuna modifica' : 'Modifica da salvare';
  }
  document.addEventListener('studio:map', () => {
    cancelCapture(); updateMapPreview(); renderFunctions();
    if (ui.mapEditing) $('mapSearch').focus({ preventScroll: true });
  });
  $('mapSearch').addEventListener('input', renderFunctions);
  document.addEventListener('studio:language', renderFunctions);
  $('mapTarget').addEventListener('change', () => { updateMapPreview(); renderFunctions(); });
  let captureTimer;
  function cancelCapture() {
    ui.captureMapping = false;
    clearTimeout(captureTimer);
    $('btnMapCapture').textContent = 'Premi il tasto da assegnare';
    $('btnMapCapture').setAttribute('aria-pressed', 'false');
  }
  $('btnMapCapture').addEventListener('click', () => {
    if (ui.captureMapping) return cancelCapture();
    ui.captureMapping = true;
    $('btnMapCapture').textContent = 'In ascolto… Esc per annullare';
    $('btnMapCapture').setAttribute('aria-pressed', 'true');
    captureTimer = setTimeout(cancelCapture, 10000);
  });
  addEventListener('keydown', e => {
    if (!ui.captureMapping) return;
    if (e.code === 'Tab') return cancelCapture();
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') return cancelCapture();
    const code = CODE_TO_HID[e.code];
    if (code == null) return toast('Tasto non acquisibile. Scegli la funzione dall’elenco.', 'err');
    $('mapTarget').value = String(code);
    cancelCapture(); updateMapPreview(); renderFunctions();
  }, true);
  addEventListener('blur', cancelCapture);

  // RGB stays a local draft until the explicit Apply action.
  let light = structuredClone(DEFAULT_LIGHT);
  let lightSource = null;
  let paletteIndex = 0;
  let selected = new Set();
  let custom = new Map();
  let dirty = false;
  ui.applyChecks.btnRgbApply = () => {
    dirty = !lightingMatches(aula.state?.lighting, light, aula.state?.customLighting, [...custom.values()]);
    $('rgbReadout').textContent = dirty || ui.saveUnconfirmed ? 'Bozza locale · premi Applica per salvare.' : light.open ? 'Configurazione letta dalla tastiera.' : 'RGB spento sulla tastiera.';
    return !dirty;
  };
  ui.applyChecks.btnRgbOff = () => aula.state?.lighting?.open === false;
  ui.applyChecks.btnSystemApply = () => $('deviceSystem').value === aula.state?.system?.currentSystem;
  ui.applyChecks.btnSuperResponse = () => $('deviceSuperResponse').checked === aula.state?.lighting?.superResponse;
  for (let i = 1; i <= 20; i++) {
    const o = document.createElement('option');
    o.value = i; o.textContent = `${LIGHT_EFFECTS[i - 1]} · ${i}`;
    $('rgbMode').appendChild(o);
  }
  function renderRgb() {
    const activeColor = light.type === 'dynamic' ? light.dynamicColorId : light.staticColor;
    $('rgbMode').value = light.mode;
    $('rgbBrightness').value = light.luminance;
    $('rgbBrightnessOut').textContent = `${light.luminance * 25}%`;
    $('rgbSpeed').value = light.speed;
    $('rgbSpeedOut').textContent = `${light.speed + 1} / 5`;
    $('rgbDirection').checked = light.direction;
    $('rgbColor').value = light.colors[paletteIndex];
    $('rgbHex').value = light.colors[paletteIndex];
    $('rgbSelection').textContent = `${selected.size} tasti selezionati`;
    $('rgbReadout').textContent = dirty ? 'Bozza locale · premi Applica per salvare.' : ui.connected ? (light.open ? 'Configurazione letta dalla tastiera.' : 'RGB spento sulla tastiera.') : 'Anteprima locale · collega la tastiera per salvare.';
    $('rgbPalette').replaceChildren();
    light.colors.forEach((color, index) => {
      const b = document.createElement('button');
      b.className = 'swatch'; b.style.setProperty('--swatch', color);
      b.setAttribute('aria-label', `Colore ${index + 1}: ${color}`);
      b.setAttribute('aria-pressed', activeColor === index);
      b.classList.toggle('active', activeColor === index);
      b.addEventListener('click', () => { paletteIndex = index; light.staticColor = index; light.dynamicColorId = index; light.open = true; if (!light.luminance) light.luminance = 4; dirty = true; renderRgb(); });
      $('rgbPalette').appendChild(b);
    });
    const rainbow = document.createElement('button'); rainbow.className = 'swatch swatch-rainbow';
    rainbow.setAttribute('aria-label', 'Arcobaleno'); rainbow.setAttribute('aria-pressed', activeColor === 7);
    rainbow.classList.toggle('active', activeColor === 7);
    rainbow.addEventListener('click', () => { light.staticColor = 7; light.dynamicColorId = 7; light.open = true; if (!light.luminance) light.luminance = 4; dirty = true; renderRgb(); });
    $('rgbPalette').appendChild(rainbow);
    drawKeyboard($('kbdRgb'), {
      label: k => ({ main: physicalLabel(k) }), classes: k => selected.has(k) ? 'is-selected' : '',
      onClick: k => { selected.has(k) ? selected.delete(k) : selected.add(k); renderRgb(); },
    });
    for (const key of $('kbdRgb').querySelectorAll('.key')) {
      const rgb = custom.get(Number(key.dataset.key));
      const color = light.type === 'custom' ? (rgb ? `rgb(${rgb.r} ${rgb.g} ${rgb.b})` : '#111820') :
        activeColor < 7 ? light.colors[activeColor] : light.colors[(Number(key.dataset.col) + Number(key.dataset.row)) % 7];
      key.style.setProperty('--rgb', color);
      key.style.setProperty('--rgb-opacity', light.open ? light.luminance / 4 : 0);
      key.classList.add('rgb-key');
    }
    setButtons();
  }
  for (const id of ['rgbMode', 'rgbBrightness', 'rgbSpeed', 'rgbDirection']) $(id).addEventListener('input', () => {
    light.mode = Number($('rgbMode').value);
    light.type = light.mode === 21 ? 'custom' : light.mode === 0 ? 'static' : 'dynamic';
    light.luminance = Number($('rgbBrightness').value);
    if (id !== 'rgbBrightness' && light.luminance === 0) light.luminance = 4;
    light.speed = Number($('rgbSpeed').value);
    light.direction = $('rgbDirection').checked;
    light.open = true; dirty = true; renderRgb();
  });
  function updateColor(color) {
    if (!/^#[0-9a-f]{6}$/i.test(color)) { $('rgbHex').setCustomValidity('Usa un colore HEX, es. #5eead4'); return; }
    $('rgbHex').setCustomValidity('');
    light.colors[paletteIndex] = color;
    light.staticColor = paletteIndex;
    light.dynamicColorId = paletteIndex;
    if (light.luminance === 0) light.luminance = 4;
    light.open = true; dirty = true; renderRgb();
  }
  $('rgbColor').addEventListener('input', e => updateColor(e.target.value));
  $('rgbHex').addEventListener('change', e => updateColor(e.target.value));
  $('rgbPresets').addEventListener('click', e => {
    const colors = { mint: '#5eead4', ice: '#60a5fa', sunset: '#fb7185', violet: '#a78bfa' };
    const color = colors[e.target.closest('button')?.dataset.rgbPreset];
    if (color) updateColor(color);
  });
  document.querySelectorAll('[data-rgb-select]').forEach(b => b.addEventListener('click', () => {
    selected = new Set({ all: physicalRows().flat().map(p => p.keyValue), wasd: [26, 4, 22, 7], none: [] }[b.dataset.rgbSelect]);
    renderRgb();
  }));
  $('btnRgbPaint').addEventListener('click', () => {
    if (!selected.size) return toast('Seleziona almeno un tasto nell’anteprima.', 'err');
    for (const key of selected) custom.set(key, { key, ...rgbFromHex(light.colors[paletteIndex]) });
    light.type = 'custom'; light.mode = 21; light.open = true; dirty = true; renderRgb();
  });
  $('btnRgbApply').addEventListener('click', () => task($('btnRgbApply'), async () => {
    if (!$('rgbHex').reportValidity()) throw new Error('Colore HEX non valido.');
    light = structuredClone(await aula.applyLighting(light, light.type === 'custom' ? [...custom.values()] : []));
    lightSource = aula.state.lighting; dirty = false; renderRgb();
  }, 'RGB salvati e verificati', { persist: true }));
  $('btnRgbOff').addEventListener('click', () => task($('btnRgbOff'), async () => {
    const current = await aula.readLighting();
    light = structuredClone(await aula.writeLighting({ ...current, open: false }));
    lightSource = aula.state.lighting; dirty = false; renderRgb();
  }, 'RGB spenti', { persist: true }));
  $('btnRgbRead').addEventListener('click', () => task($('btnRgbRead'), async () => {
    light = structuredClone(await aula.readLighting());
    custom = new Map((await aula.readCustomLighting()).map(c => [c.key, c]));
    paletteIndex = Math.min(6, light.type === 'dynamic' ? light.dynamicColorId : light.staticColor);
    lightSource = aula.state.lighting; dirty = false; renderRgb();
  }, 'RGB riletti'));

  $('socdPair').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || ui.busy) return;
    ui.socdPair = b.dataset.pair === 'ws' ? [26, 22] : [4, 7];
    for (const x of $('socdPair').children) x.classList.toggle('active', x === b);
    const stored = aula.state?.socd?.find(p => p.pos1 === ui.socdPair[0]);
    ui.socdMode = stored?.mode ?? 0;
    for (const x of $('socdSeg').children) x.classList.toggle('active', Number(x.dataset.mode) === ui.socdMode);
    renderDevice();
  });
  $('profileSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    ui.activateProfile?.(Number(b.dataset.profile), b);
  });
  $('btnCalibrationStart').addEventListener('click', () => task($('btnCalibrationStart'), async () => {
    // SDK 1.0.24 returns null for a valid generic ACK; transport errors return Error.
    await aula.checked('Avvio calibrazione', () => aula.kb.calibrationStart(), true);
    ui.calibration = true;
    $('calibrationStatus').textContent = 'Calibrazione attiva: premi ogni tasto fino in fondo, poi rilasciali tutti e termina.';
  }));
  $('btnCalibrationEnd').addEventListener('click', () => task($('btnCalibrationEnd'), async () => {
    await aula.checked('Fine calibrazione', () => aula.kb.calibrationEnd(), true);
    ui.calibration = false;
    $('calibrationStatus').textContent = 'Calibrazione terminata. Verifica i sensori in Test tasti.';
    await refresh();
  }, 'Calibrazione terminata', { persist: true }));

  let advancedKey = null;
  const advancedEditor = initAdvancedEditor({ ui, toast });
  const savedAdvanced = () => aula.state?.advanced?.find(p => p.key === advancedKey);
  function loadAdvanced() {
    const stored = savedAdvanced();
    const macro = aula.state?.macros?.find(p => p.key === advancedKey);
    if (stored || macro) advancedEditor.load(stored, macro);
  }
  function renderAdvanced() {
    drawKeyboard($('kbdAdvanced'), {
      label: k => ({ main: physicalLabel(k), sub: aula.state?.performances.find(p => p.keyValue === k)?.advancedKeyMode ? 'ADV' : '' }),
      classes: k => k === advancedKey ? 'is-selected' : '',
      onClick: k => { if (ui.busy) return; advancedKey = k; $('advancedTitle').textContent = `Tasto ${physicalLabel(k)}`; loadAdvanced(); renderAdvanced(); setButtons(); },
    });
  }
  ui.applyChecks.btnAdvancedApply = () => {
    if (advancedKey == null) return true;
    const type = $('advancedMode').value, stored = savedAdvanced();
    if (type === 'macro') {
      const macro = aula.state?.macros?.find(p => p.key === advancedKey);
      return Boolean(macro && JSON.stringify(advancedEditor.macroDraft()) === JSON.stringify({ events: macro.events, options: { mode: macro.params.mode, num: macro.params.num, delay: macro.params.delay } }));
    }
    if (stored?.mode !== ADVANCED_MODES[type]) return false;
    const config = advancedEditor.config();
    try {
      const expected = type === 'end' ? [{ layout: 9, value: config.first }, { layout: 19, value: config.delay }] :
        type === 'rs' ? [{ layout: 32, value: config.first }] : advancedRegisters(type, type === 'mt' ? { ...config, third: 0, fourth: 0 } : config);
      return expected.every(v => stored.values.some(s => s.layout === v.layout && s.value === v.value));
    } catch { return false; }
  };
  ui.applyChecks.btnAdvancedRemove = () => advancedKey == null || !aula.state?.performances?.find(p => p.keyValue === advancedKey)?.advancedKeyMode;
  document.addEventListener('click', e => {
    if (e.target.closest('.seg')) queueMicrotask(() => {
      document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('active')));
    });
  });
  $('btnAdvancedApply').addEventListener('click', () => task($('btnAdvancedApply'), async () => {
    if (advancedKey == null) throw new Error('Seleziona un tasto.');
    const mode = $('advancedMode').value;
    for (const input of document.querySelectorAll('.advanced-editor input[type="number"]')) {
      if (!input.closest('[hidden]') && !input.reportValidity()) throw new Error('Controlla i valori.');
    }
    if (mode === 'macro') {
      const macro = advancedEditor.macro();
      await aula.writeMacro(advancedKey, macro.events, macro.options);
    } else await aula.writeAdvanced(advancedKey, mode, advancedEditor.config());
    await refresh();
  }, 'Configurazione assegnata e riletta', { persist: true }));
  $('btnAdvancedRemove').addEventListener('click', () => task($('btnAdvancedRemove'), async () => {
    if (advancedKey == null) throw new Error('Seleziona un tasto.');
    await aula.removeAdvanced(advancedKey);
    await refresh();
  }, 'Funzione avanzata rimossa', { persist: true }));

  function renderDevice() {
    const s = aula.state;
    $('deviceFirmware').textContent = s?.info?.appVersion && s.info.appVersion !== 'KB2' ? s.info.appVersion : 'Non disponibile';
    $('deviceProtocol').textContent = s?.protocolVersion ?? '—';
    $('deviceKeys').textContent = s?.physical.length ?? '—';
    $('deviceSuperResponse').checked = Boolean(s?.lighting?.superResponse);
    if (s?.system?.currentSystem) $('deviceSystem').value = s.system.currentSystem;
    for (const b of $('profileSeg').children) b.classList.toggle('active', Number(b.dataset.profile) === s?.config?.configID);
    $('profileReadout').textContent = s?.config?.hasFourConfig ? `Profilo attuale: ${s.config.configID + 1}` : 'La disponibilità viene verificata alla connessione.';
    $('socdFirst').textContent = keyLabel(ui.socdPair[0]);
    $('socdSecond').textContent = keyLabel(ui.socdPair[1]);
    $('socdReadout').textContent = s ? (s.socd?.length ? `Coppie attive: ${s.socd.map(p => `${keyLabel(p.pos1)}/${keyLabel(p.pos2)}`).join(', ')}` : 'Nessuna coppia SOCD attiva.') : 'Collega la tastiera per leggere le coppie attive.';
  }
  let deviceSource;
  document.addEventListener('studio:render', () => {
    if (aula.state !== deviceSource) { deviceSource = aula.state; loadAdvanced(); }
    if (aula.state?.lighting && aula.state.lighting !== lightSource) {
      light = structuredClone(aula.state.lighting); lightSource = aula.state.lighting;
      custom = new Map((aula.state.customLighting || []).map(c => [c.key, c]));
      paletteIndex = Math.min(6, light.type === 'dynamic' ? light.dynamicColorId : light.staticColor); dirty = false;
    }
    renderRgb(); renderAdvanced(); renderDevice();
  });
  initLanguage(preferences);
}
