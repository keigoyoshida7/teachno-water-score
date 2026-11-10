(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const flow = new TeaFlow();
  const water = new TeaWater(flow);
  const waves = new TeaWaves(flow);
  const audio = new TeaAudio();
  const canvas = $('basin');
  const canvas3d = $('space3d');
  const cameraButtons = [...document.querySelectorAll('[data-camera]')];
  const ctx = canvas.getContext('2d');
  const cueButtons = [...document.querySelectorAll('[data-cue]')];
  const viewButtons = [...document.querySelectorAll('[data-view]')];
  const twoPi = 2 * Math.PI;
  const sectorCount = 12;
  const sectorArc = twoPi / sectorCount;
  const duration = 80;
  const cues = [0, 12, 28, 57];
  const descriptions = [
    '湯を沸かす音と、部屋の気配から始まる。',
    '注ぐ音が近くに聞こえる。茶の揺れから水槽の流れが立ち上がる。',
    '環状の流れが強まり、器の音が水槽の縁をめぐる。',
    '水槽の流れがほどけ、器の音の間隔が開いていく。'
  ];
  const viewText = {
    surface: ['Box300 · 水面シェーダー', 'Ø 6.0 m', 'ドラッグで回転 · ホイール / ピンチでズーム'],
    stream: ['Box300 · 流速場の流線', 'Ø 6.0 m', '流れが立ち上がると線を表示 · 浸出から試せます'],
    sensor: ['上面 · 天井カメラ', '12 区画', '明るさと外周の目盛は、区画で捉えた運動の強さ'],
    plan: ['平面 · 企画書の設置範囲', '12 × 12 m', '破線は観覧境界 Ø 9 m。四隅の白い点はスピーカー']
  };
  const font = 'YuMincho, "Yu Mincho", "游明朝", serif';
  const sectors = new Float32Array(sectorCount);
  const accum = new Float32Array(sectorCount);
  const counts = new Uint16Array(sectorCount);
  const pixels = [];
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const smooth = (from, to, value) => {
    const x = clamp((value - from) / (to - from));
    return x * x * (3 - 2 * x);
  };

  for (let i = 0; i < flow.mask.length; i++) {
    if (!flow.mask[i]) continue;
    const x = (i % flow.n + 0.5) / flow.n - 0.5;
    const y = (Math.floor(i / flow.n) + 0.5) / flow.n - 0.5;
    if (y < 0 && Math.abs(x) < 0.045) continue; // Dry deck blocks the ceiling view.
    const sector = Math.floor((Math.atan2(y, x) + Math.PI / 2 + sectorArc / 2 + twoPi) / sectorArc) % sectorCount;
    pixels.push([i, sector]);
    counts[sector]++;
  }

  let t = 0;
  let phase = 0;
  let running = false;
  let selectedView = 'surface';
  let tea = 0;
  let stir = 0;
  let pump = 0;
  let carry = 0;
  let stopped = false;
  let previous = performance.now();
  let nextUI = 0;
  let dirty = true;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let scene = null;
  let spatialUnavailable = false;

  const elapsed = (value) => {
    const seconds = Math.floor(value);
    return [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, '0')).join(':');
  };
  const percent = (value) => Math.round(clamp(value) * 100) + '%';
  const masked = (sector) => $('occlude').checked && (sector === 2 || sector === 3);
  const inputMode = () => $('mode').value;
  const activeMode = () => inputMode() === 'tea' && !$('tea-ok').checked ? 'fader' : inputMode();
  const fader = () => Number($('fader').value) / 100;

  function resize() {
    const { width, height } = $('stage').getBoundingClientRect();
    w = width;
    h = height;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (scene) scene.resize(w, h);
    dirty = true;
  }

  function refreshUI() {
    $('time').value = elapsed(t) + ' / ' + elapsed(duration);
    $('progress').style.width = percent(t / duration);
    $('tea-level').style.width = percent(tea);
    $('pump-level').style.width = percent(pump);
    $('pump-value').value = percent(pump);
    $('fader-value').value = $('fader').value + '%';
    const mix = Number($('mix').value);
    $('mix-value').value = mix < 33 ? '拡散が強い' : mix > 66 ? '拡散が弱い' : '中';
    $('fader-row').hidden = activeMode() !== 'fader';
    if (selectedView === 'stream' && scene) {
      const caption = pump > .05 || sectors.some((level) => level > .02)
        ? '計算した速度場を線で表示 · ドラッグで回転' : viewText.stream[2];
      if ($('view-caption').textContent !== caption) $('view-caption').textContent = caption;
    }
    const messages = [];
    if (!$('tea-ok').checked && inputMode() === 'tea') messages.push('茶の追跡を失い、手動に切り替わりました。');
    if (!$('ceiling-ok').checked) messages.push('天井カメラを失い、待機ミックスに移行。');
    else if ($('occlude').checked) messages.push('人に隠れた2区画を計測から除外。');
    if (stopped) messages.push('ポンプ停止中。残った流れは減衰します。');
    if (!$('tea-ok').checked && inputMode() !== 'tea') messages.push('茶の追跡を停止中。');
    const status = messages.join(' ') || '茶と水槽を追跡中。';
    if ($('sensor-status').textContent !== status) $('sensor-status').textContent = status;
  }

  function setPhase(index) {
    phase = index;
    for (const button of cueButtons) button.setAttribute('aria-pressed', Number(button.dataset.cue) === index);
    $('cue-description').textContent = descriptions[index];
  }

  function setRunning(value) {
    running = value;
    audio.setRunning(value);
    $('play-icon').textContent = running ? 'Ⅱ' : '▶';
    $('play-text').textContent = running ? '一時停止' : '再生';
    $('transport-status').textContent = running ? '進行中' : t >= duration ? '一巡終了' : '一時停止';
    $('transport-status').classList.toggle('running', running);
  }

  function program(at) {
    return (0.34 * smooth(13, 27, at) + 0.60 * smooth(27, 46, at)) * (1 - smooth(57, 79, at));
  }

  function reset(startAt = 0) {
    t = startAt;
    setPhase(cues.findLastIndex((start) => start <= t));
    tea = 0;
    stir = 0;
    pump = 0;
    carry = 0;
    sectors.fill(0);
    flow.reset();
    waves.reset();
    water.reset();
    if (scene) scene.reset();
    // Warm-start later cues along the programmed score so the water keeps its prior history.
    if (t && !stopped) {
      const mix = Number($('mix').value) / 100;
      for (let tick = 0; tick < t * 90; tick++) {
        const drive = activeMode() === 'fader' ? fader() : program(tick / 90);
        pump += (drive - pump) * 0.007;
        flow.step(pump, mix);
        waves.step(pump);
      }
      sense(0.5);
      water.update(0.04, pump);
    }
    refreshUI();
    dirty = true;
  }

  function sense(dt) {
    accum.fill(0);
    for (const [i, sector] of pixels) accum[sector] += Math.hypot(flow.ux[i], flow.uy[i]);
    for (let i = 0; i < sectorCount; i++) {
      if (masked(i) || !$('ceiling-ok').checked) {
        sectors[i] = 0;
      } else {
        const activity = clamp(accum[i] / (counts[i] * 0.014));
        sectors[i] += (activity - sectors[i]) * (1 - Math.exp(-dt * 9));
      }
    }
  }

  function step(dt) {
    t = Math.min(duration, t + dt);
    const newPhase = cues.findLastIndex((start) => start <= t);
    if (newPhase !== phase) setPhase(newPhase);
    const pour = smooth(12, 13.2, t) * (1 - smooth(22.7, 26, t));
    const heat = (0.27 + 0.73 * smooth(0, 10, t)) * (1 - smooth(12.5, 20, t));
    stir *= Math.exp(-dt / 4.8);
    const trace = program(t) * (0.92 + 0.08 * Math.sin(t * 2.1)) + pour * 0.23;
    tea += (clamp(trace + stir) - tea) * (1 - Math.exp(-dt * 6));
    const mode = activeMode();
    const drive = mode === 'tea' ? tea : mode === 'fader' ? fader() : program(t);
    pump = stopped ? 0 : pump + (drive - pump) * (1 - Math.exp(-dt * (drive > pump ? 0.66 : 0.55)));
    carry += dt * 90;
    const mix = Number($('mix').value) / 100;
    while (carry >= 1) {
      flow.step(pump, mix);
      waves.step(pump);
      carry -= 1;
    }
    sense(dt);
    water.update(dt, pump);
    audio.update({ t, dt, stage: phase, pour, heat, sectors, standby: !$('ceiling-ok').checked });
    if (t >= duration) setRunning(false);
  }

  function circle(x, y, r, fill, stroke, width = 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, twoPi);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function label(value, x, y, { align = 'left', size = 11, color = '#b3b8a0' } = {}) {
    ctx.fillStyle = color;
    ctx.font = size + 'px ' + font;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  }

  function line(x, y, x2, y2, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function draw() {
    if (!w || !h) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#080a07';
    ctx.fillRect(0, 0, w, h);
    const plan = selectedView === 'plan';
    const sensor = selectedView === 'sensor';
    const x = w / 2;
    const y = h / 2 + (plan ? 3 : 2);
    const room = Math.min(w - 78, h - 75);
    const r = plan ? room * 0.25 : Math.min(w - 40, h - 89) / 2;
    const scale = r / flow.outer;
    const rInner = r / 2;
    const isWide = w > 570;

    if (plan) {
      const a = room / 2;
      ctx.fillStyle = '#10130e';
      ctx.fillRect(x - a, y - a, room, room);
      ctx.strokeStyle = '#656955';
      ctx.strokeRect(x - a, y - a, room, room);
      ctx.setLineDash([3, 5]);
      circle(x, y, r * 1.5, null, '#a1a98b');
      ctx.setLineDash([]);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        ctx.fillStyle = '#dde2cb';
        ctx.fillRect(x + sx * a * 0.84 - 2, y + sy * a * 0.84 - 2, 4, 4);
      }
      ctx.strokeStyle = '#9ba982';
      ctx.strokeRect(x + a * 0.56, y - a * 0.81, 19, 13);
      label('P', x + a * 0.56 + 9.5, y - a * 0.81 + 7, { align: 'center', size: 9 });
      label('01', x + r * 1.68, y + r * .28, { size: 10 });
      label('12 m', x, y + a + 11, { align: 'center', size: 10 });
    } else {
      ctx.setLineDash([2, 5]);
      circle(x, y, r + 12, null, '#333b2d');
      ctx.setLineDash([]);
      for (let i = 0; i < sectorCount; i++) {
        const angle = i * sectorArc - Math.PI / 2;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        line(x + (r + 6) * c, y + (r + 6) * s, x + (r + 11) * c, y + (r + 11) * s, '#757e63');
      }
    }

    if (sensor) {
      for (let i = 0; i < sectorCount; i++) {
        const a = i * sectorArc - Math.PI / 2;
        const start = a - sectorArc / 2 + 0.012;
        const end = a + sectorArc / 2 - 0.012;
        ctx.beginPath();
        ctx.arc(x, y, r, start, end);
        ctx.arc(x, y, rInner, end, start, true);
        ctx.closePath();
        const level = sectors[i];
        ctx.fillStyle = masked(i) ? '#141512' : 'rgba(168,190,115,' + (0.09 + 0.69 * level) + ')';
        ctx.fill();
        ctx.strokeStyle = masked(i) ? '#55564f' : '#555d46';
        ctx.stroke();
        label(String(i + 1).padStart(2, '0'), x + r * 0.74 * Math.cos(a), y + r * 0.74 * Math.sin(a),
          { align: 'center', size: 10, color: '#e0e6cc' });
        if (level > 0.005) {
          ctx.beginPath();
          ctx.arc(x, y, r + 4, start, start + (end - start) * level);
          ctx.strokeStyle = '#dbeab7';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }
    } else {
      circle(x, y, r, '#182117', null);
      water.draw(ctx, x - scale / 2, y - scale / 2, scale);
    }

    circle(x, y, r, null, plan ? '#9fae8c' : '#aeb5a080');
    circle(x, y, rInner, '#11150f', '#829075');
    const bridgeWidth = r * 0.19;
    const deckY = y - (plan ? room * .47 : r + 5);
    ctx.fillStyle = sensor ? '#242621' : '#171b14';
    ctx.fillRect(x - bridgeWidth / 2, deckY, bridgeWidth, y - rInner - deckY + 4);
    ctx.strokeStyle = '#6d745d';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - bridgeWidth / 2, deckY, bridgeWidth, y - rInner - deckY + 4);

    const tableR = Math.max(12, r * 0.19);
    circle(x, y, tableR, '#181e15', '#65725a');
    circle(x, y, tableR * 0.53, '#222d1a', '#a9bb82');
    for (let i = 0; i < 3; i++) {
      const wave = ((t * (0.2 + tea * .5) + i / 3) % 1);
      const opacity = 0.1 + (1 - wave) * tea * 0.6;
      circle(x, y, tableR * (0.09 + wave * 0.41), null, 'rgba(204,225,158,' + opacity + ')');
    }
    if (!plan) label('茶卓', x, y + tableR + 14, { align: 'center', size: 10 });

    const jetX = x + scale * flow.inletRadius * Math.cos(flow.inletAngle);
    const jetY = y + scale * flow.inletRadius * Math.sin(flow.inletAngle);
    circle(jetX, jetY, 3, '#d6dfbc', '#4e5f3e');
    if (isWide && !plan) {
      const yMark = y + r * .59;
      const xMark = x + Math.sqrt(r * r - (yMark - y) ** 2);
      line(xMark + 4, yMark, w - 64, yMark, '#717b5b');
      label('水際', w - 20, yMark, { align: 'right' });
      line(jetX + 7, jetY, w - 64, jetY, '#717b5b');
      label('流入口', w - 20, jetY, { align: 'right' });
    }
    if (sensor && !$('ceiling-ok').checked) {
      ctx.fillStyle = '#080a07cc';
      ctx.fillRect(x - 82, y - 16, 164, 32);
      label('追跡停止 · 待機ミックス', x, y, { align: 'center', color: '#eeeede' });
    }
  }

  $('play').addEventListener('click', () => {
    if (!running && t >= duration) reset();
    setRunning(!running);
  });
  $('restart').addEventListener('click', () => { reset(); setRunning(true); });
  $('audio').addEventListener('click', async () => {
    if (audio.enabled) audio.mute();
    else {
      try { if (!await audio.enable()) throw new Error('Audio unavailable'); }
      catch { $('audio-text').textContent = '音声を利用できません'; return; }
    }
    $('audio').setAttribute('aria-pressed', audio.enabled);
    $('audio-text').textContent = audio.enabled ? '音をオフ' : '音をオン';
  });
  $('stir').addEventListener('click', () => {
    if (t >= duration) reset();
    stir = Math.min(1, stir + 0.85);
    if (!running) setRunning(true);
  });
  $('stop-pump').addEventListener('click', () => {
    stopped = !stopped;
    if (stopped) pump = 0;
    $('stop-pump').textContent = stopped ? 'ポンプ停止を解除' : 'ポンプを停止';
    $('stop-pump').setAttribute('aria-pressed', stopped);
    refreshUI();
    dirty = true;
  });
  for (const name of ['fader', 'mix', 'mode', 'tea-ok', 'ceiling-ok', 'occlude']) {
    $(name).addEventListener('input', () => {
      sense(0.08);
      refreshUI();
      dirty = true;
    });
  }
  for (const button of cueButtons) {
    button.addEventListener('click', () => {
      reset(cues[Number(button.dataset.cue)]);
      setRunning(true);
    });
  }
  function current3D() {
    return scene && (selectedView === 'surface' || selectedView === 'stream');
  }

  function setView(mode) {
    selectedView = mode;
    for (const tab of viewButtons) tab.setAttribute('aria-pressed', tab.dataset.view === mode);
    const spatial = Boolean(current3D());
    canvas.hidden = spatial;
    canvas3d.hidden = !spatial;
    $('camera-bar').hidden = !spatial;
    $('speed-legend').hidden = !spatial || mode !== 'stream';
    const [name, unit, caption] = !spatial && mode === 'surface'
      ? ['上面 · 水面', 'Ø 6.0 m', spatialUnavailable ? 'この環境では上面表示を使用しています。' : 'Box300の3D表示を読み込み中']
      : viewText[mode];
    $('view-label').textContent = name;
    $('view-unit').textContent = unit;
    $('view-caption').textContent = caption;
    if (spatial) scene.setMode(mode);
    dirty = true;
  }
  for (const button of viewButtons) {
    button.addEventListener('click', () => setView(button.dataset.view));
  }
  for (const button of cameraButtons) {
    button.addEventListener('click', () => {
      if (!scene) return;
      scene.setCamera(button.dataset.camera);
      for (const preset of cameraButtons) preset.setAttribute('aria-pressed', preset === button);
    });
  }
  $('fullscreen').hidden = !document.fullscreenEnabled;
  $('fullscreen').addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('stage').requestFullscreen();
  });
  setView('surface');
  import('./scene3d.js').then(({ TeaScene }) => {
    scene = new TeaScene(canvas3d, flow, water, waves, () => {
      for (const preset of cameraButtons) preset.setAttribute('aria-pressed', 'false');
    });
    canvas3d.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if (selectedView === 'stream') setView('surface');
      spatialUnavailable = true;
      scene = null;
      document.querySelector('[data-view="stream"]').hidden = true;
      setView(selectedView);
    });
    scene.resize(w, h);
    setView(selectedView);
  }).catch((error) => {
    console.warn('3D view unavailable', error);
    spatialUnavailable = true;
    document.querySelector('[data-view="stream"]').hidden = true;
    setView(selectedView === 'stream' ? 'surface' : selectedView);
  });
  new ResizeObserver(resize).observe($('stage'));
  window.addEventListener('resize', resize);
  resize();
  refreshUI();

  function frame(now) {
    const dt = Math.min(0.045, (now - previous) / 1000);
    previous = now;
    const wasRunning = running;
    if (wasRunning && dt > 0) {
      step(dt);
      if (now >= nextUI || !running) {
        refreshUI();
        nextUI = now + 125;
      }
    }
    if (current3D()) scene.render(dt, t, pump, wasRunning);
    else if (wasRunning || dirty) draw();
    dirty = false;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
