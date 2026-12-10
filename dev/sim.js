/* Freehub ride simulator. Development only.
   Served by server.js ONLY when you start it with `npm run sim` (FREEHUB_SIM=1) and only to this computer.
   It lives outside public/, so it is never published to GitHub Pages or packaged into the desktop app.
   It replaces the Bluetooth trainer and heart-rate strap with a fake rider so you can test workouts without pedalling. */
(() => {
  if (window.__fhSim) return; window.__fhSim = true;
  const S = { on: false, mode: 'auto', manual: 180, noise: 4, cad: 90, hrOn: true, power: 0, hr: 62, target: null, surge: 0, timer: null, t: 0, fatigue: true, ratio: 1 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;    // roughly bell-shaped, -1..1

  // Fake FTMS control point: understands the commands the app sends.
  const fakeCtl = {
    writeValueWithResponse(bytes) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (b[0] === 0x05) { S.target = b[1] | (b[2] << 8); }                // ERG target watts
      else if (b[0] === 0x11) { S.target = null; }                           // simulation / free ride
      return Promise.resolve();
    },
    addEventListener() {}, startNotifications: () => Promise.resolve()
  };

  function tick() {
    S.t++;
    const ftp = +document.getElementById('ftp').value || 200;
    let want;
    if (S.mode === 'manual' || S.target == null) want = S.mode === 'auto' && S.target == null ? S.manual : S.manual;
    else want = S.target;
    if (S.mode === 'auto' && S.target != null) want = S.target;
    if (S.mode === 'coast') want = 0;
    // a rider drifts a little under their own noise and slowly tires in long hard efforts
    const fatigue = S.fatigue ? 1 - clamp((S.hr - 150) / 400, 0, .06) : 1;
    const goal = want <= 0 ? 0 : want * fatigue * (1 + rnd() * S.noise / 100);
    // a real trainer takes a few seconds to follow an ERG step
    S.power = want <= 0 ? S.power * .6 : S.power + (goal - S.power) * (S.target != null ? .45 : .3);
    if (S.power < 3) S.power = 0;
    const p = Math.round(S.power);
    const cadence = p === 0 ? 0 : Math.round(clamp(S.cad + rnd() * 3 + (p / ftp - .7) * 8, 45, 125));
    // heart rate lags power with a time constant of about 40 s
    const hrGoal = 62 + (178 - 62) * clamp(p / (ftp * 1.15), 0, 1) ** .9;
    S.hr += (hrGoal - S.hr) * (1 / 40) + rnd() * .3;
    live.power = p; notePower(p); live.cadence = cadence;
    live.hubSpeed = Math.max(0, (live.speed || 0));
    live.hr = S.hrOn ? Math.round(S.hr) : null;
    paint();
  }

  function start() {
    if (S.on) return; S.on = true;
    ftmsControl = fakeCtl;
    trainer = { gatt: { connected: true, disconnect() { stop(); } } };
    setTrainer(true, 'Simulated Hub');
    if (S.hrOn) setHr(true, 'Simulated strap');
    S.timer = setInterval(tick, 1000); tick(); paint();
    toast('Simulator on: a fake rider is pedalling. Press Start (or just begin) to ride.');
  }
  function stop() {
    if (!S.on) return; S.on = false; clearInterval(S.timer);
    setTrainer(false); setHr(false); ftmsControl = null; trainer = null; S.power = 0; S.target = null; paint();
  }

  // ---- little control panel, bottom left ----
  const css = document.createElement('style');
  css.textContent = `#fhSim{position:fixed;left:12px;bottom:70px;z-index:99999;width:230px;background:#1b1020;color:#fff;border:1px solid #b455ff;border-radius:10px;font:12px/1.35 Nunito,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.6)}
  #fhSim.min{width:auto}#fhSim.min .b{display:none}
  #fhSim .h{display:flex;justify-content:space-between;align-items:center;padding:7px 10px;cursor:pointer;font-weight:800;letter-spacing:.04em}
  #fhSim .b{padding:4px 10px 10px;display:grid;gap:7px}
  #fhSim button,#fhSim select{font:inherit;color:#fff;background:#2a1a38;border:1px solid #5a3a78;border-radius:6px;padding:5px 8px;cursor:pointer}
  #fhSim button.go{background:#b455ff;border-color:#b455ff;font-weight:800}
  #fhSim label{display:flex;justify-content:space-between;align-items:center;gap:8px}
  #fhSim input[type=range]{width:110px}
  #fhSim .r{display:flex;gap:6px;justify-content:space-between;font-variant-numeric:tabular-nums;color:#d9b8ff}`;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.id = 'fhSim';
  box.innerHTML = `<div class="h" id="fhH"><span>SIM RIDE</span><span id="fhDot">off</span></div><div class="b">
    <button class="go" id="fhGo">Start simulator</button>
    <div class="r"><span id="fhP">0 W</span><span id="fhC">0 rpm</span><span id="fhHr">-- bpm</span></div>
    <label>Rider<select id="fhMode"><option value="auto">Follow ERG target</option><option value="manual">Manual watts</option><option value="coast">Coasting</option></select></label>
    <label>Watts <input type="range" id="fhW" min="0" max="500" step="5" value="180"><b id="fhWv">180</b></label>
    <label>Noise <input type="range" id="fhN" min="0" max="15" step="1" value="4"><b id="fhNv">4%</b></label>
    <label>Cadence <input type="range" id="fhCad" min="60" max="110" step="1" value="90"><b id="fhCadv">90</b></label>
    <label>HR strap <input type="checkbox" id="fhHrOn" checked></label>
    <div style="color:#9a82b3">Target: <span id="fhT">free</span>. Use the app's +1 min / Skip to move through a session.</div></div>`;
  document.body.appendChild(box);
  const $s = id => document.getElementById(id);
  function paint() {
    $s('fhDot').textContent = S.on ? 'running' : 'off'; $s('fhGo').textContent = S.on ? 'Stop simulator' : 'Start simulator';
    $s('fhP').textContent = Math.round(S.power) + ' W'; $s('fhC').textContent = (live.cadence || 0) + ' rpm'; $s('fhHr').textContent = S.hrOn && S.on ? Math.round(S.hr) + ' bpm' : '-- bpm';
    $s('fhT').textContent = S.target == null ? 'free' : S.target + ' W';
  }
  { let dx = 0, dy = 0, drag = false, moved = false; const h = $s('fhH');
    h.onpointerdown = e => { drag = true; moved = false; const r = box.getBoundingClientRect(); dx = e.clientX - r.left; dy = e.clientY - r.top; h.setPointerCapture(e.pointerId); };
    h.onpointermove = e => { if (!drag) return; moved = true; box.style.left = Math.max(0, e.clientX - dx) + 'px'; box.style.top = Math.max(0, e.clientY - dy) + 'px'; box.style.bottom = 'auto'; };
    h.onpointerup = () => { drag = false; if (!moved) box.classList.toggle('min'); }; }
  $s('fhGo').onclick = () => S.on ? stop() : start();
  $s('fhMode').onchange = e => { S.mode = e.target.value; };
  $s('fhW').oninput = e => { S.manual = +e.target.value; $s('fhWv').textContent = S.manual; };
  $s('fhN').oninput = e => { S.noise = +e.target.value; $s('fhNv').textContent = S.noise + '%'; };
  $s('fhCad').oninput = e => { S.cad = +e.target.value; $s('fhCadv').textContent = S.cad; };
  $s('fhHrOn').onchange = e => { S.hrOn = e.target.checked; if (S.on) { S.hrOn ? setHr(true, 'Simulated strap') : setHr(false); } };
  // clicking the app's own Connect button should also work
  const bt = document.getElementById('btnTrainer'); if (bt) bt.addEventListener('click', e => { if (!S.on && !(trainer && trainer.gatt.connected)) { e.stopImmediatePropagation(); e.preventDefault(); start(); } }, true);
  window.fhSim = { start, stop, state: S };
})();
