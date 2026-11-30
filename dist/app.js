(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const flow = new TeaFlow();
  const water = new TeaWater(flow);
  const waves = new TeaWaves(flow);
  const thermal = new TeaThermal(flow);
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
  let language = 'en';
  const tr = (english, japanese) => language === 'ja' ? japanese : english;
  const descriptions = [
    ['The kettle and the room come into focus.', '湯を沸かす音と、部屋の気配から始まる。'],
    ['The pour comes closer. Movement in the tea sets the basin in motion.', '注ぐ音が近くに聞こえる。茶の揺れから水槽の流れが立ち上がる。'],
    ['The current gathers and the sound of the vessels travels around the rim.', '環状の流れが強まり、器の音が水槽の縁をめぐる。'],
    ['The current unwinds and the pulses spread out.', '水槽の流れがほどけ、器の音の間隔が開いていく。']
  ];
  const viewText = {
    surface: [['Box300 · Water shader', 'Ø 6.0 m', 'Drag to orbit · Scroll or pinch to zoom'],
      ['Box300 · 水面シェーダー', 'Ø 6.0 m', 'ドラッグで回転 · ホイール / ピンチでズーム']],
    stream: [['Box300 · Flow streamlines', 'Ø 6.0 m', 'Start Clockwise or Opposing jets to see the streamlines'],
      ['Box300 · 流速場の流線', 'Ø 6.0 m', '「時計回り」か「対向する流れ」で流線を表示']],
    sound: [['Box300 · Spatial sound study', '4 mains + sub / optional +4', 'Numbered speakers · Pale current objects · Stereo browser preview'],
      ['Box300 · 空間音響スタディ', '4方向＋サブ / 上層4点を比較', '番号はスピーカー · 淡い点は流れの音像 · 試聴はステレオ']],
    sensor: [['Overhead · Virtual camera', '12 sectors', 'Outer marks show motion. Inner marks show shear and counterflow.'],
      ['上面 · 仮想カメラ', '12 区画', '外側の目盛は動き、内側の目盛はせん断や逆流の強さ']],
    plan: [['Plan · Proposal footprint', '12 × 12 m', 'Dashed line: Ø 9 m viewing edge. White squares: speakers.'],
      ['平面 · 企画書の設置範囲', '12 × 12 m', '破線は観覧境界 Ø 9 m。四隅の白い点はスピーカー']]
  };
  const font = 'YuMincho, "Yu Mincho", "游明朝", serif';
  const sectors = new Float32Array(sectorCount);
  const shear = new Float32Array(sectorCount);
  const bubbleSectors = new Float32Array(sectorCount);
  const accum = new Float32Array(sectorCount);
  const strain = new Float32Array(sectorCount);
  const waveEnergy = new Float32Array(sectorCount);
  const tangential = new Float32Array(sectorCount);
  const counts = new Uint16Array(sectorCount);
  const pumpLevels = new Float32Array(flow.outlets.length);
  const pulsedPumps = new Float32Array(flow.outlets.length);
  const scorePumps = new Float32Array(flow.outlets.length).fill(1);
  const pixels = [];
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const smooth = (from, to, value) => {
    const x = clamp((value - from) / (to - from));
    return x * x * (3 - 2 * x);
  };
  const sectorAt = (x, y) =>
    Math.floor((Math.atan2(y, x) + Math.PI / 2 + sectorArc / 2 + twoPi) / sectorArc) % sectorCount;
  const bubbleTally = new Uint16Array(sectorCount);
  let spin = 0;
  let sensedShear = 0;
  let experimentTime = 0;
  let simClock = 0;
  let scoreMode = 'tea';
  let preset = 'off';
  let presetStarted = 0;
  let surge = 0;
  let savedFlowControls = null;
  const pumpSliders = [];
  const pumpLabels = [];
  const presetButtons = [...document.querySelectorAll('[data-preset]')];

  for (let i = 0; i < flow.mask.length; i++) {
    if (!flow.mask[i]) continue;
    const x = (i % flow.n + 0.5) / flow.n - 0.5;
    const y = (Math.floor(i / flow.n) + 0.5) / flow.n - 0.5;
    if (y < 0 && Math.abs(x) < 0.045) continue; // Dry deck blocks the ceiling view.
    const r = Math.hypot(x, y);
    const sector = sectorAt(x, y);
    const dx0 = flow.mask[i - 1] ? i - 1 : i;
    const dx1 = flow.mask[i + 1] ? i + 1 : i;
    const dy0 = flow.mask[i - flow.n] ? i - flow.n : i;
    const dy1 = flow.mask[i + flow.n] ? i + flow.n : i;
    pixels.push([i, sector, -y / r, x / r, dx0, dx1, dy0, dy1]);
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
  const heater = () => Number($('heater').value) / 100;
  const tankMode = () => inputMode() === 'tank';
  const highEnergy = () => preset === 'surge' || preset === 'clash';
  const levels = () => tankMode()
    ? (preset === 'collision' || highEnergy() ? pulsedPumps : pumpLevels)
    : scorePumps;

  function surgePulse(time, period) {
    const phase = (time % period) / period;
    return smooth(.0, .14, phase) * (1 - smooth(.23, .66, phase));
  }

  function updateJets() {
    surge = 0;
    if (!tankMode()) return;
    if (preset === 'collision') {
      for (let i = 0; i < pumpLevels.length; i++) {
        const phase = simClock * (2.15 + (i % 5) * 0.52) + i * 2.39996;
        pulsedPumps[i] = pumpLevels[i] * (0.86 + 0.14 * Math.sin(phase));
      }
      return;
    }
    if (!highEnergy()) return;
    const at = Math.max(0, simClock - presetStarted) + .48;
    const pulse = surgePulse(at, preset === 'surge' ? 3.7 : 2.75);
    surge = .26 + .74 * pulse;
    for (let i = 0; i < pumpLevels.length; i++) {
      const around = twoPi * i / pumpLevels.length;
      if (preset === 'surge') {
        const sweep = .5 + .5 * Math.cos(around - at * 2.2);
        pulsedPumps[i] = .46 + .36 * pulse + .18 * sweep;
      } else {
        // Move the converging boundaries by gradually reversing the nearest jets.
        const direction = Math.tanh(3.6 * Math.sin(2 * around - at * .79 + .45));
        const stagger = .5 + .5 * Math.cos(at * 3.8 + i * 2.39996);
        pulsedPumps[i] = direction * (.56 + .34 * pulse + .10 * stagger);
      }
    }
  }

  function activity() {
    let peak = 0;
    for (const level of levels()) peak = Math.max(peak, Math.abs(level));
    return pump * peak;
  }

  function showPumpSetting(index) {
    const value = Math.round(pumpLevels[index] * 100);
    const text = value ? (value > 0 ? '↻ ' : '↺ ') + Math.abs(value) + '%' : tr('Off', '停止');
    pumpLabels[index].value = text;
    pumpSliders[index].setAttribute('aria-valuetext', text);
  }

  function startTank() {
    if (!tankMode()) {
      scoreMode = inputMode();
      if (highEnergy() && !savedFlowControls) boostFlowControls();
    }
    $('mode').value = 'tank';
    updateJets();
    setRunning(true);
    refreshUI();
  }

  function markPreset() {
    for (const button of presetButtons) {
      button.setAttribute('aria-pressed', tankMode() && button.dataset.preset === preset);
    }
  }

  function boostFlowControls() {
    savedFlowControls ??= [$('fader').value, $('mix').value];
    $('fader').value = '100';
    $('mix').value = '94';
  }

  function restoreFlowControls() {
    if (!savedFlowControls) return;
    [$('fader').value, $('mix').value] = savedFlowControls;
    savedFlowControls = null;
  }

  function choosePreset(value) {
    preset = value;
    presetStarted = simClock;
    if (highEnergy()) boostFlowControls();
    else restoreFlowControls();
    for (let i = 0; i < pumpLevels.length; i++) {
      // Thirteen outlets leave one same-direction pair in the alternating pattern.
      pumpLevels[i] = value === 'cw' || value === 'surge' ? 1
        : value === 'ccw' ? -1
          : value === 'clash' ? Math.sign(Math.sin(4 * Math.PI * i / pumpLevels.length + .08))
            : value === 'collision' ? (i % 2 ? -1 : 1) : 0;
      pumpSliders[i].value = String(Math.round(pumpLevels[i] * 100));
      showPumpSetting(i);
    }
    startTank();
    markPreset();
  }

  for (const button of presetButtons) button.addEventListener('click', () => choosePreset(button.dataset.preset));
  for (let i = 0; i < pumpLevels.length; i++) {
    const id = 'outlet-' + String(i + 1).padStart(2, '0');
    const number = String(i + 1).padStart(2, '0');
    const row = document.createElement('div');
    row.className = 'pump-row';
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = number;
    const output = document.createElement('output');
    output.htmlFor = id;
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.id = id;
    slider.min = '-100';
    slider.max = '100';
    slider.step = '5';
    slider.value = '0';
    slider.dataset.jaAriaLabel = 'ポンプ ' + number;
    slider.setAttribute('aria-label', 'Pump ' + number);
    row.append(label, slider, output);
    $('pump-bank').append(row);
    pumpSliders.push(slider);
    pumpLabels.push(output);
    showPumpSetting(i);
    slider.addEventListener('input', () => {
      if (highEnergy()) {
        savedFlowControls = null;
        // Freeze the other twelve outlets at their present values when taking manual control.
        pumpLevels.set(pulsedPumps);
        for (let j = 0; j < pumpLevels.length; j++) {
          if (j === i) continue;
          pumpSliders[j].value = String(Math.round(pumpLevels[j] * 20) * 5);
          pumpLevels[j] = Number(pumpSliders[j].value) / 100;
          showPumpSetting(j);
        }
      }
      pumpLevels[i] = Number(slider.value) / 100;
      preset = 'custom';
      startTank();
      showPumpSetting(i);
      markPreset();
    });
  }

  $('boil-toggle').addEventListener('click', () => {
    $('heater').value = heater() > 0 ? '0' : '100';
    startTank();
  });
  $('heater').addEventListener('input', startTank);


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
    const projectionNotes = {
      scrim: ['Three gauze panels outside the water. Check contrast and audience routes.', '水槽外側に紗幕3面。明るさと観覧動線を検討します。'],
      sails: ['Three inclined planes above the perimeter. Keep the ceiling camera view clear.', '外周上空の斜面3面。天井カメラの視野を空けます。'],
      water: ['Low-contrast light on water. Test reflections and tracking interference.', '水面への淡い投光。反射と追跡への影響を検証します。'],
      off: ['The water remains visible under the room lighting.', '会場の照明で水面を見せます。']
    };
    $('projection-note').textContent = tr(...projectionNotes[$('projection').value]);
    $('time').value = tankMode() ? tr('Lab ', '実験 ') + elapsed(experimentTime) : elapsed(t) + ' / ' + elapsed(duration);
    $('progress').style.width = percent(t / duration);
    $('tea-level').style.width = percent(tea);
    $('pump-level').style.width = percent(activity());
    $('pump-value').value = percent(activity());
    $('temperature').value = thermal.temperature.toFixed(1) + ' °C';
    $('boil-value').value = percent(thermal.boil);
    const heating = heater() > 0;
    $('boil-toggle').textContent = heating ? tr('Heat off', '加熱を止める') : tr('Boil', '沸騰させる');
    $('boil-toggle').setAttribute('aria-pressed', heating);
    $('heater-value').value = percent(heater());
    $('pump-count').value = (pump > .012 ? levels().filter((value) => Math.abs(value) >= .05).length : 0) + ' / 13';
    $('circulation-value').value = Math.abs(spin) < .005 ? '0%' : (spin > 0 ? '↻ ' : '↺ ') + percent(Math.abs(spin));
    $('shear-value').value = percent(sensedShear);
    const tankHint = tankMode() && highEnergy()
      ? preset === 'surge'
        ? tr('All jets reinforce the current in pulses.', '13基が同じ向きの流れを脈動させます。')
        : tr('Reversing jets shift the collision zones around the basin.', '噴流の向きが切り替わり、衝突する場所が水槽を移動します。')
      : tankMode() && preset === 'collision'
      ? tr('The opposing jets pulse at staggered rates.', '向かい合う噴流の強さをずらしながら変えています。')
      : audio.enabled
        ? tr('Current, shear and bubbles shape the sound.', '循環・せん断・泡が音を変えます。')
        : tr('Enable sound to hear the current, shear and bubbles.', '音をオンにすると、循環・せん断・泡の音を聴けます。');
    if ($('tank-output').textContent !== tankHint) $('tank-output').textContent = tankHint;
    $('fader-value').value = $('fader').value + '%';
    const mix = Number($('mix').value);
    $('mix-value').value = mix < 33 ? tr('High', '拡散が強い') : mix > 66 ? tr('Low', '拡散が弱い') : tr('Medium', '中');
    $('fader-row').hidden = activeMode() !== 'fader' && !tankMode();
    if (selectedView === 'stream' && scene) {
      const caption = activity() > .05 || sectors.some((level) => level > .02)
        ? tr('Lines follow the computed velocity field · Drag to orbit', '計算した速度場を線で表示 · ドラッグで回転')
        : viewText.stream[language === 'ja' ? 1 : 0][2];
      if ($('view-caption').textContent !== caption) $('view-caption').textContent = caption;
    }
    const messages = [];
    if (!$('tea-ok').checked && inputMode() === 'tea') messages.push(tr('Tea tracking lost. Using the manual fader.', '茶の追跡を失い、手動に切り替わりました。'));
    if (!$('ceiling-ok').checked) messages.push(tr('Overhead tracking lost. Standby audio is active.', '天井カメラを失い、待機ミックスに移行。'));
    else if ($('occlude').checked) messages.push(tr('Two occluded sectors are excluded.', '人に隠れた2区画を計測から除外。'));
    if (stopped) messages.push(tr('Pump stop is active. The remaining current decays.', 'ポンプ停止中。残った流れは減衰します。'));
    if (!$('tea-ok').checked && inputMode() !== 'tea') messages.push(tr('Tea tracking is off.', '茶の追跡を停止中。'));
    const status = messages.join(' ') || tr('Tea and basin tracking are active.', '茶と水槽を追跡中。');
    if ($('sensor-status').textContent !== status) $('sensor-status').textContent = status;
    markPreset();
  }

  function setPhase(index) {
    phase = index;
    for (const button of cueButtons) button.setAttribute('aria-pressed', !tankMode() && Number(button.dataset.cue) === index);
    $('cue-description').textContent = tankMode()
      ? tr('The tank runs independently of the performance score.', '水槽を上演の進行と独立して操作します。')
      : tr(...descriptions[index]);
  }

  function setRunning(value) {
    running = value;
    audio.setRunning(value);
    $('play-icon').textContent = running ? 'Ⅱ' : '▶';
    $('play-text').textContent = running ? tr('Pause', '一時停止') : tr('Play', '再生');
    $('transport-status').textContent = running ? (tankMode() ? tr('Tank study', '水槽実験中') : tr('Playing', '進行中'))
      : !tankMode() && t >= duration ? tr('Score complete', '一巡終了') : tr('Paused', '一時停止');
    $('transport-status').classList.toggle('running', running);
    setPhase(phase);
  }

  function program(at) {
    return (0.34 * smooth(13, 27, at) + 0.60 * smooth(27, 46, at)) * (1 - smooth(57, 79, at));
  }

  function reset(startAt = 0, keepHeat = false) {
    t = startAt;
    setPhase(cues.findLastIndex((start) => start <= t));
    tea = 0;
    stir = 0;
    pump = 0;
    carry = 0;
    sectors.fill(0);
    shear.fill(0);
    bubbleSectors.fill(0);
    if (!keepHeat) thermal.reset();
    simClock = 0;
    presetStarted = 0;
    updateJets();
    experimentTime = 0;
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
        flow.step(pump, mix, scorePumps);
        waves.step(pump, scorePumps, 0);
      }
      sense(0.5);
      water.update(0.04, pump);
    }
    refreshUI();
    dirty = true;
  }

  function sense(dt) {
    accum.fill(0);
    strain.fill(0);
    waveEnergy.fill(0);
    tangential.fill(0);
    bubbleTally.fill(0);
    let sum = 0;
    let rotation = 0;
    let rawShear = 0;
    let visibleSectors = 0;
    const { ux, uy } = flow;
    const surface = waves.height;
    const strongWaves = tankMode() && highEnergy();
    const tracking = $('ceiling-ok').checked;
    const excluded = $('occlude').checked;
    for (const [i, sector, tx, ty, x0, x1, y0, y1] of pixels) {
      if (!tracking || (excluded && (sector === 2 || sector === 3))) continue;
      const u = ux[i];
      const v = uy[i];
      const tangent = u * tx + v * ty;
      accum[sector] += Math.hypot(u, v);
      tangential[sector] += tangent;
      const normalX = (ux[x1] - ux[x0]) * 0.5;
      const normalY = (uy[y1] - uy[y0]) * 0.5;
      const cross = (uy[x1] - uy[x0] + ux[y1] - ux[y0]) * 0.5;
      strain[sector] += Math.hypot(Math.SQRT2 * normalX, Math.SQRT2 * normalY, cross);
      if (strongWaves) waveEnergy[sector] += (surface[x1] - surface[x0]) ** 2 + (surface[y1] - surface[y0]) ** 2;
    }
    for (const bubble of thermal.bubbles) {
      if (!bubble.active || bubble.phase < 0.86) continue;
      if (bubble.y < 0.5 && Math.abs(bubble.x - 0.5) < 0.045) continue;
      bubbleTally[sectorAt(bubble.x - .5, bubble.y - .5)]++;
    }
    const alpha = 1 - Math.exp(-dt * 9);
    for (let i = 0; i < sectorCount; i++) {
      if (!tracking || (excluded && (i === 2 || i === 3))) {
        sectors[i] = 0;
        shear[i] = 0;
        bubbleSectors[i] = 0;
        continue;
      }
      sum += accum[i];
      rotation += tangential[i];
      visibleSectors++;
      const speed = accum[i] / counts[i];
      const angularOrder = Math.abs(tangential[i]) / Math.max(accum[i], 0.000001);
      const deformation = strain[i] / counts[i];
      const waveActivity = Math.sqrt(waveEnergy[i] / counts[i]) / .0025;
      const mix = clamp((deformation / 0.008) * (1 - 0.62 * angularOrder)
        + (1 - angularOrder) * clamp(speed / 0.014) * 0.71 + .5 * waveActivity);
      sectors[i] += (clamp(speed / 0.038) - sectors[i]) * alpha;
      shear[i] += (mix - shear[i]) * alpha;
      bubbleSectors[i] += (clamp(bubbleTally[i] / 12) - bubbleSectors[i]) * alpha;
      rawShear += shear[i];
    }
    spin = Math.max(-1, Math.min(1, rotation / Math.max(1, sum, pixels.length * 0.034)));
    sensedShear = visibleSectors ? rawShear / visibleSectors : 0;
  }

  function step(dt) {
    const experiment = tankMode();
    simClock += dt;
    updateJets();
    if (experiment) experimentTime += dt;
    else {
      t = Math.min(duration, t + dt);
      const newPhase = cues.findLastIndex((start) => start <= t);
      if (newPhase !== phase) setPhase(newPhase);
    }
    const pour = experiment ? 0 : smooth(12, 13.2, t) * (1 - smooth(22.7, 26, t));
    const heat = experiment ? 0 : (0.27 + 0.73 * smooth(0, 10, t)) * (1 - smooth(12.5, 20, t));
    stir *= Math.exp(-dt / 4.8);
    const trace = (experiment ? 0 : program(t) * (0.92 + 0.08 * Math.sin(t * 2.1))) + pour * 0.23;
    tea += (clamp(trace + stir) - tea) * (1 - Math.exp(-dt * 6));
    const mode = activeMode();
    const outlets = levels();
    const drive = mode === 'tea' ? tea : mode === 'fader' || experiment ? fader() : program(t);
    const ramp = drive > pump ? (experiment && highEnergy() ? 1.75 : .66) : .55;
    pump = stopped ? 0 : pump + (drive - pump) * (1 - Math.exp(-dt * ramp));
    thermal.step(dt, heater());
    carry += dt * 90;
    const mix = Number($('mix').value) / 100;
    while (carry >= 1) {
      flow.step(pump, mix, outlets);
      waves.step(pump, outlets, thermal.boil, surge);
      carry -= 1;
    }
    sense(dt);
    water.update(dt, activity());
    audio.update({ t: experiment ? experimentTime : t, dt, stage: experiment ? 2 : phase, pour, heat,
      sectors, shear, spin, boil: thermal.boil, bubbleSectors, standby: !$('ceiling-ok').checked });
    if (!experiment && t >= duration) setRunning(false);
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
        if (shear[i] > 0.01) {
          ctx.beginPath();
          ctx.arc(x, y, rInner + 6, start, start + (end - start) * shear[i]);
          ctx.strokeStyle = '#efad73';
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
      const wave = ((simClock * (0.2 + tea * .5) + i / 3) % 1);
      const opacity = 0.1 + (1 - wave) * tea * 0.6;
      circle(x, y, tableR * (0.09 + wave * 0.41), null, 'rgba(204,225,158,' + opacity + ')');
    }
    if (!plan) label(tr('Tea table', '茶卓'), x, y + tableR + 14, { align: 'center', size: 10 });

    const pumpSettings = levels();
    flow.outlets.forEach(({angle, radius}, index) => {
      const px = x + scale * radius * Math.cos(angle);
      const py = y + scale * radius * Math.sin(angle);
      const level = pump * pumpSettings[index];
      const lit = Math.abs(level) > 0.012;
      const color = !lit ? '#80846e' : level > 0 ? '#d2eb9d' : '#efad73';
      circle(px, py, plan ? 2 : 2.8, color, '#222c1f');
      if (!plan && lit) line(px, py, px - Math.sin(angle) * level * 17, py + Math.cos(angle) * level * 17, color);
      if (sensor && r > 135) {
        label(String(index + 1).padStart(2, '0'), x + r * 0.95 * Math.cos(angle), y + r * 0.95 * Math.sin(angle),
          { align: 'center', size: 8, color });
      }
    });
    if (!plan) for (const bubble of thermal.bubbles) {
      if (!bubble.active || bubble.phase < 0.86) continue;
      const bx = x + (bubble.x - .5) * scale;
      const by = y + (bubble.y - .5) * scale;
      const grow = Math.max(0, bubble.phase - 1);
      circle(bx, by, 1 + grow * 5, null, 'rgba(222,236,203,' + ((1 - grow) * .65) + ')');
    }
    if (isWide && !plan && !sensor) {
      const yMark = y + r * .59;
      const xMark = x + Math.sqrt(r * r - (yMark - y) ** 2);
      line(xMark + 4, yMark, w - 64, yMark, '#717b5b');
      label(tr('Waterline', '水際'), w - 20, yMark, { align: 'right' });
    }
    if (sensor && !$('ceiling-ok').checked) {
      ctx.fillStyle = '#080a07cc';
      ctx.fillRect(x - 82, y - 16, 164, 32);
      label(tr('Tracking off · Standby audio', '追跡停止 · 待機ミックス'), x, y, { align: 'center', color: '#eeeede' });
    }
  }

  $('play').addEventListener('click', () => {
    if (!running && !tankMode() && t >= duration) reset();
    setRunning(!running);
  });
  $('restart').addEventListener('click', () => { reset(); setRunning(true); });
  $('audio').addEventListener('click', async () => {
    if (audio.enabled) audio.mute();
    else {
      try { if (!await audio.enable()) throw new Error('Audio unavailable'); }
      catch { $('audio-text').textContent = tr('Audio unavailable', '音声を利用できません'); return; }
    }
    $('audio').setAttribute('aria-pressed', audio.enabled);
    $('audio-text').textContent = audio.enabled ? tr('Mute', '音をオフ') : tr('Enable sound', '音をオン');
    refreshUI();
  });
  $('stir').addEventListener('click', () => {
    if (tankMode()) {
      restoreFlowControls();
      $('mode').value = 'tea';
    }
    if (t >= duration) reset();
    stir = Math.min(1, stir + 0.85);
    setRunning(true);
  });
  $('stop-pump').addEventListener('click', () => {
    stopped = !stopped;
    if (stopped) pump = 0;
    $('stop-pump').textContent = stopped ? tr('Release pump stop', 'ポンプ停止を解除') : tr('Stop pumps', 'ポンプを停止');
    $('stop-pump').setAttribute('aria-pressed', stopped);
    refreshUI();
    dirty = true;
  });
  for (const name of ['fader', 'mix', 'mode', 'tea-ok', 'ceiling-ok', 'occlude']) {
    $(name).addEventListener('input', () => {
      if (name === 'mode') {
        if (!tankMode()) {
          restoreFlowControls();
          scoreMode = inputMode();
        } else if (highEnergy() && !savedFlowControls) boostFlowControls();
        updateJets();
        setRunning(running);
      }
      sense(0.08);
      refreshUI();
      dirty = true;
    });
  }
  for (const button of cueButtons) {
    button.addEventListener('click', () => {
      if (tankMode()) {
        restoreFlowControls();
        $('mode').value = scoreMode;
      }
      reset(cues[Number(button.dataset.cue)], true);
      setRunning(true);
    });
  }
  function current3D() {
    return scene && (selectedView === 'surface' || selectedView === 'stream' || selectedView === 'sound');
  }

  function setView(mode) {
    if (scene && mode === 'sound' && selectedView !== 'sound') {
      scene.setCamera('venue');
      for (const button of cameraButtons) button.setAttribute('aria-pressed', button.dataset.camera === 'venue');
    }
    selectedView = mode;
    for (const tab of viewButtons) tab.setAttribute('aria-pressed', tab.dataset.view === mode);
    const spatial = Boolean(current3D());
    canvas.hidden = spatial;
    canvas3d.hidden = !spatial;
    $('camera-bar').hidden = !spatial;
    $('speed-legend').hidden = !spatial || mode !== 'stream';
    const [name, unit, caption] = !spatial && mode === 'surface'
      ? [tr('Overhead · Water', '上面 · 水面'), 'Ø 6.0 m', spatialUnavailable
        ? tr('Overhead view is active on this device.', 'この環境では上面表示を使用しています。')
        : tr('Loading the Box300 scene', 'Box300の3D表示を読み込み中')]
      : viewText[mode][language === 'ja' ? 1 : 0];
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
  for (const id of ['projection', 'projection-overlay', 'upper-speakers']) {
    $(id).addEventListener('change', () => {
      if (scene && id === 'projection') {
        setView('surface');
        scene.setCamera('venue');
        for (const button of cameraButtons) button.setAttribute('aria-pressed', button.dataset.camera === 'venue');
      }
      if (scene && id === 'upper-speakers') {
        setView('sound');
        scene.setCamera('venue');
        for (const button of cameraButtons) button.setAttribute('aria-pressed', button.dataset.camera === 'venue');
      }
      refreshUI();
      dirty = true;
    });
  }
  $('fullscreen').hidden = !document.fullscreenEnabled;
  $('fullscreen').addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('stage').requestFullscreen();
  });
  const translations = [];
  for (const element of document.querySelectorAll('[data-ja], [data-ja-aria-label], [data-ja-title], [data-ja-aria-valuetext]')) {
    if (element.dataset.ja !== undefined) translations.push([element, null, element.textContent, element.dataset.ja]);
    for (const [attr, key] of [['aria-label','jaAriaLabel'], ['title','jaTitle'], ['aria-valuetext','jaAriaValuetext']]) {
      if (element.dataset[key] !== undefined) translations.push([element, attr, element.getAttribute(attr), element.dataset[key]]);
    }
  }

  $('language').addEventListener('click', () => {
    language = language === 'en' ? 'ja' : 'en';
    document.documentElement.lang = language;
    document.title = tr('te(a)chne — Box300 Water Score', 'te(a)chne — Box300 水面のスコア');
    for (const [element, attr, english, japanese] of translations) {
      const value = tr(english, japanese);
      if (attr) element.setAttribute(attr, value);
      else element.textContent = value;
    }
    $('language').textContent = tr('日本語', 'English');
    $('language').lang = tr('ja', 'en');
    $('language').setAttribute('aria-label', tr('Switch to Japanese', '英語に切り替える'));
    $('audio-text').textContent = audio.enabled ? tr('Mute', '音をオフ') : tr('Enable sound', '音をオン');
    $('stop-pump').textContent = stopped ? tr('Release pump stop', 'ポンプ停止を解除') : tr('Stop pumps', 'ポンプを停止');
    for (let i = 0; i < pumpSliders.length; i++) showPumpSetting(i);
    setRunning(running);
    setView(selectedView);
    refreshUI();
  });

  setView('surface');
  import('./scene3d.js').then(({ TeaScene }) => {
    scene = new TeaScene(canvas3d, flow, water, waves, thermal, () => {
      for (const preset of cameraButtons) preset.setAttribute('aria-pressed', 'false');
    });
    canvas3d.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if (selectedView === 'stream' || selectedView === 'sound') setView('surface');
      spatialUnavailable = true;
      scene = null;
      document.querySelector('[data-view="stream"]').hidden = true;
      document.querySelector('[data-view="sound"]').hidden = true;
      setView(selectedView);
    });
    scene.resize(w, h);
    setView(selectedView);
  }).catch((error) => {
    console.warn('3D view unavailable', error);
    spatialUnavailable = true;
    document.querySelector('[data-view="stream"]').hidden = true;
    document.querySelector('[data-view="sound"]').hidden = true;
    setView(selectedView === 'stream' || selectedView === 'sound' ? 'surface' : selectedView);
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
    if (scene) scene.setStudy({projection:$('projection').value, overlay:$('projection-overlay').checked, upper:$('upper-speakers').checked, sectors, boil:thermal.boil});
    if (current3D()) scene.render(dt, simClock, pump, levels(), wasRunning, stopped ? 0 : surge);
    else if (wasRunning || dirty) draw();
    dirty = false;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
