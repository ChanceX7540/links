/* 省考助手 · 专注模式（番茄钟）
   - 手机上「开始专注」按钮进入；也可以由 NFC 贴纸 / iOS 快捷指令 / 安卓 NFC 任务直接打开
     https://chancex7540.github.io/links/kaoshi/?go=study  → 打开即开始 25 分钟
   - 结束：响铃 + 震动 + 自动写一条打卡（把分钟数加到当天）
   - 依赖 app.js 里的全局：state / iso / save / renderToday / toast */
(function () {
  const KEY = 'kaoshi_focus_v1';
  const C = 741.42; // 2πr, r = 118
  const st = { mins: 25, running: false, endTs: 0, remain: 25 * 60 * 1000, done: false };
  let tick = null, ac = null, wakeLock = null;
  const $ = s => document.querySelector(s);

  /* ── 界面 ── */
  const wrap = document.createElement('div');
  wrap.className = 'focus-ov';
  wrap.innerHTML = `
    <div class="focus-top"><span id="fHead">专注模式</span><button class="linkbtn" id="fClose">退出</button></div>
    <div class="focus-ring">
      <svg viewBox="0 0 260 260" aria-hidden="true">
        <circle class="ring-bg" cx="130" cy="130" r="118"></circle>
        <circle class="ring-fg" id="fRing" cx="130" cy="130" r="118"></circle>
      </svg>
      <div class="focus-mid">
        <div class="focus-time" id="fTime">25:00</div>
        <div class="focus-lbl" id="fLbl">放下手机，专注 25 分钟</div>
      </div>
    </div>
    <div class="focus-chips" id="fChips">
      <button type="button" data-m="25" class="on">25 分钟</button>
      <button type="button" data-m="45">45 分钟</button>
      <button type="button" data-m="60">60 分钟</button>
    </div>
    <div class="focus-btns">
      <button class="btn" id="fGo" type="button">开始</button>
      <button class="btn ghost" id="fReset" type="button">重置</button>
    </div>
    <div class="focus-tip" id="fTip">到时间会响铃并自动记一条打卡 · 想出声请先点一下屏幕</div>`;
  document.body.appendChild(wrap);

  /* ── 存储 ── */
  function loadFocus() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!o) return;
      st.mins = [25, 45, 60].indexOf(Number(o.mins)) >= 0 ? Number(o.mins) : 25;
      st.running = !!o.running;
      st.endTs = Number(o.endTs) || 0;
      st.remain = Number(o.remain) || st.mins * 60000;
      st.done = !!o.done;
    } catch (e) {}
  }
  function saveFocus() {
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
  }

  /* ── 计算 / 渲染 ── */
  function leftMs() {
    if (st.done) return 0;
    return st.running ? Math.max(0, st.endTs - Date.now()) : st.remain;
  }
  function fmt(ms) {
    const t = Math.ceil(ms / 1000);
    const m = Math.floor(t / 60), s = t % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function paint() {
    const left = leftMs();
    const total = st.mins * 60000;
    const p = st.done ? 1 : Math.max(0, Math.min(1, left / total));
    $('#fTime').textContent = st.done ? '完成' : fmt(left);
    $('#fRing').style.strokeDashoffset = String(C * (1 - p));
    wrap.classList.toggle('done', st.done);
    $('#fHead').textContent = st.done ? '专注完成' : (st.running ? '专注中' : '专注模式');
    $('#fLbl').textContent = st.done
      ? '已自动记一条打卡，休息一下'
      : (st.running ? '放下手机，' + st.mins + ' 分钟后响铃' : '放下手机，专注 ' + st.mins + ' 分钟');
    $('#fGo').textContent = st.done ? '再来一个' : (st.running ? '暂停' : '开始');
    document.querySelectorAll('#fChips button').forEach(b => {
      b.classList.toggle('on', Number(b.dataset.m) === st.mins && !st.running && !st.done);
    });
  }

  /* ── 声音 / 震动 / 常亮 ── */
  function beep() {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      [0, 0.28, 0.56].forEach((d, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine';
        o.frequency.value = i === 2 ? 1046 : 784;
        g.gain.setValueAtTime(0.0001, ac.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.32, ac.currentTime + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d + 0.24);
        o.connect(g); g.connect(ac.destination);
        o.start(ac.currentTime + d); o.stop(ac.currentTime + d + 0.26);
      });
    } catch (e) {}
    try { navigator.vibrate && navigator.vibrate([260, 120, 260]); } catch (e) {}
  }
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator) {
        if (!wakeLock) wakeLock = await navigator.wakeLock.request('screen');
      } else if (wakeLock) { wakeLock.release(); wakeLock = null; }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && st.running) keepAwake(true);
  });

  /* ── 计时 ── */
  function stopTick() { if (tick) { clearInterval(tick); tick = null; } }
  function run() {
    stopTick();
    tick = setInterval(() => {
      if (!st.running) return;
      const left = leftMs();
      if (left <= 0) { finish(); return; }
      paint();
    }, 250);
  }
  function start() {
    if (st.done) { st.done = false; st.remain = st.mins * 60000; }
    st.running = true;
    st.endTs = Date.now() + st.remain;
    saveFocus(); run(); keepAwake(true); paint();
  }
  function pause() {
    st.remain = leftMs();
    st.running = false; st.endTs = 0;
    saveFocus(); stopTick(); keepAwake(false); paint();
  }
  function reset() {
    stopTick(); keepAwake(false);
    st.running = false; st.done = false; st.endTs = 0; st.remain = st.mins * 60000;
    saveFocus(); paint();
  }
  function finish() {
    stopTick(); keepAwake(false);
    st.running = false; st.done = true; st.endTs = 0; st.remain = 0;
    saveFocus(); paint(); beep();
    try {
      const k = iso(new Date());
      const c = state.checkins[k] || { what: '', mins: 0, status: '✅', note: '' };
      c.mins = (Number(c.mins) || 0) + st.mins;
      if (!c.what) c.what = '专注';
      c.status = c.status || '✅';
      state.checkins[k] = c;
      save(); renderToday(); toast('专注完成 · 已记一条打卡（' + st.mins + ' 分钟）');
    } catch (e) {}
  }
  function setMins(m) {
    const wasRunning = st.running;
    stopTick(); keepAwake(false);
    st.mins = m; st.running = false; st.done = false; st.endTs = 0; st.remain = m * 60000;
    saveFocus(); paint();
    if (wasRunning) start();
  }
  function open(autoStart) {
    loadFocus();
    wrap.classList.add('on');
    paint();
    if (st.running) {
      if (leftMs() <= 0) finish(); else { run(); keepAwake(true); }
    } else if (autoStart && !st.done) start();
  }
  function close() {
    // 关掉界面不中断计时，后台继续走
    wrap.classList.remove('on');
    if (!st.running) reset();
    saveFocus();
  }

  /* ── 事件 ── */
  $('#fGo').addEventListener('click', () => { if (st.running) pause(); else start(); });
  $('#fReset').addEventListener('click', reset);
  $('#fClose').addEventListener('click', close);
  $('#fChips').addEventListener('click', e => {
    const b = e.target.closest('button'); if (b) setMins(Number(b.dataset.m));
  });
  document.addEventListener('pointerdown', () => {
    try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) {}
  }, { passive: true });

  const btn = $('#btnFocus');
  if (btn) btn.addEventListener('click', () => open(false));

  /* ── 从 NFC / 快捷指令进来：?go=study 或 #study 直接开始 ── */
  const q = location.search + location.hash;
  loadFocus();
  if (/[?&]go=study/.test(q) || /#study\b/.test(location.hash)) {
    open(true);
  } else if (st.running && leftMs() > 0) {
    // 上次没结束（页面被划掉过），继续跑但先不弹界面
    run();
  }
  window.__focus = { open, start, pause, reset, finish, st };
})();
