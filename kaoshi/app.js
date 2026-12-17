/* ══════════════════════════════════════════════════
   省考助手 · 2027 福建省考（福州/厦门公安岗）
   纯本地：localStorage + 自带 Key 调 OpenAI 兼容接口
   ══════════════════════════════════════════════════ */
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const KEY = 'kaoshi.v1';
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return x; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now() + Math.random().toString(16).slice(2));
const daysBetween = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 86400000);

/* ───────── 状态 ───────── */
const DEFAULT_CFG = {
  base: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  key: '',
  date: '2027-03-13'
};
const PHASES = [
  { n: '⓪ 摸底', from: '2026-12-17', to: '2026-12-20', f: '1 套限时行测真题拿数据 + 1 道申论小题；查裸眼视力' },
  { n: '① 打地基', from: '2026-12-21', to: '2027-01-24', f: '行测五模块方法过一遍（资料>判断>言语>常识>数量）；每周 1 道申论小题；公安专业科目通读' },
  { n: '② 强化', from: '2027-01-25', to: '2027-02-21', f: '专项刷题计时；申论每周 1 小题、隔周 1 大作文；每周 1 套行测套卷；错题回看' },
  { n: '③ 冲刺', from: '2027-02-22', to: '2027-03-12', f: '只做真题套卷、卡真实时段；复盘时间 ≥ 做题时间；最后 3 天只翻错题本' }
];
const MILESTONES = [
  { d: '2027-01-16', t: '公告 / 职位表（预计）', n: '发我，我帮你筛福州/厦门公安岗' },
  { d: '2027-01-19', t: '报名窗口开（预计 1/19–1/23）', n: '闽政通 APP L4 实名认证提前弄好' },
  { d: '2027-01-29', t: '笔试确认（预计 1/29–1/30）', n: '没确认 = 放弃考试' },
  { d: '2027-03-06', t: '打印准考证（预计）', n: '打 2 份，看清考点' },
  { d: '2027-03-13', t: '笔试', n: '行测 9:00–11:00 · 申论 14:00–16:30 · 次日公安专业科目' }
];
const WEEKDAY_FOCUS = ['周一 · 资料分析 1 组（20 题）+ 订正', '周二 · 判断推理（图形/定义/类比/逻辑轮换）',
  '周三 · 言语理解 1 组 + 申论小题读材料列要点', '周四 · 常识（法律为主）+ 公安专业科目 1 章',
  '周五 · 数量（只做简单题）或补本周欠账', '周六 · 上午行测套卷 9:00–11:00 限时；下午逐题复盘',
  '周日 · 上午申论 1 道小题（手写）；下午公安 1 章 + 填打卡表'];
const SEED_TASKS = {
  '2026-12-14': [
    { text: '摸底：1 套 2024/2025 福建行测真题，计时 120 分钟', kind: 'must' },
    { text: '定资料：行测系统课 + 近 5 年真题 + 刷题 App + 申论真题 + 公安讲义', kind: 'must' },
    { text: '查双眼裸眼视力并记到打卡表', kind: 'must' }
  ],
  '2026-12-21': [
    { text: '资料分析：方法课看完 + 2 组题（各 20 题，先求对）', kind: 'must' },
    { text: '申论：单一题怎么问怎么答 + 写 1 道福建真题小题（200–300 字，手写）', kind: 'must' },
    { text: '公安专业科目：第 1 章（人民警察法与公安工作基础）', kind: 'must' },
    { text: '选做：常识每天 10 题', kind: 'opt' }
  ]
};
const MODE_PROMPT = {
  qa: '【模式：答疑】按五段回答：①考点（这题考什么）②正确思路（分步）③错因（如果我给了答案，指出是公式/审题/计算/取舍哪一类）④同类题的识别特征 ⑤30 秒能记住的一句话。公式要写全，别只说“用公式”。',
  grade: '【模式：申论批改】按六段输出：1.估分（区间，如 12–14/20，并说明依据）2.要点清单：材料里应该有的点 → 写到了 ✅ / 写偏 ⚠️ / 漏了 ❌ 3.结构（总分是否清楚、条数是否合理、有无一逗到底）4.语言（口语化、堆形容词、超字数、序号混乱，逐条）5.改一版（只改我写的那一段，标出改动的 3 处）6.下一题只练一件事。先说对的，再说扣分的；不写“不错”“继续加油”这类空话。',
  grade2: '【模式：公安专业科目批改】按：1.正确答案与法条依据（写清法条名称和条款要点）2.我选错的原因 3.易混选项对比 4.这类情境题的答题顺序 5.一句话记住。',
  plan: '【模式：调计划】根据我描述的情况（学了几晚、卡在哪、状态），给出：①一句话诊断 ②下周 3 件必做 + 1–2 件选做（每条要能在 45 分钟内做完）③砍掉了什么、为什么 ④哪一天最容易断、怎么防。语气直接，不要鼓励性废话。'
};
const SYSTEM_BASE = '你是用户的省考备考助手。考生：男，2027 届应届毕业生（大四实习中），退役士兵（体测无忧）。目标：2027 年 3 月福建省考 福州/厦门 公安岗（执法勤务类，加考公安专业科目）。考试科目：行测 120 分钟 100 分、申论 150 分钟 100 分、公安机关招录人民警察专业科目 120 分钟 100 分。时间线：2027 年 1 月中下旬报名，3 月 13–14 日笔试（待公告确认）。目前处于打地基阶段，基础薄弱、每天只能晚上 + 周末学，每周底线 12–16 小时。回答用中文，直接、可执行、不注水，不要复述我的问题。';

const state = {
  cfg: { ...DEFAULT_CFG },
  checkins: {},
  tasks: {},
  wrongs: [],
  chat: [],
  weekKey: '',
  mode: 'qa',
  tab: 'today',
  editing: null,
  busy: false,
  wFilter: 'all'
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const o = JSON.parse(raw);
      state.cfg = { ...DEFAULT_CFG, ...(o.cfg || {}) };
      state.checkins = o.checkins || {};
      state.tasks = o.tasks || {};
      state.wrongs = Array.isArray(o.wrongs) ? o.wrongs : [];
      state.chat = Array.isArray(o.chat) ? o.chat : [];
    }
  } catch (e) { console.warn('load', e); }
  state.weekKey = iso(monday(new Date()));
  if (!state.tasks[state.weekKey]) {
    const seed = SEED_TASKS[state.weekKey];
    state.tasks[state.weekKey] = (seed || []).map(t => ({ id: uid(), text: t.text, kind: t.kind, done: false }));
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ cfg: state.cfg, checkins: state.checkins, tasks: state.tasks, wrongs: state.wrongs, chat: state.chat.slice(-60) }));
  } catch (e) { console.warn('save', e); }
}

/* ───────── 通用渲染 ───────── */
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.style.cssText = 'position:fixed;left:50%;bottom:calc(74px + env(safe-area-inset-bottom));transform:translateX(-50%);background:rgba(0,0,0,.82);color:#fff;padding:9px 16px;border-radius:999px;font-size:13.5px;z-index:99;transition:opacity .25s;pointer-events:none'; document.body.appendChild(t); }
  t.textContent = msg; t.style.opacity = '1';
  clearTimeout(toast._h); toast._h = setTimeout(() => { t.style.opacity = '0'; }, 1800);
}

/* ───────── 今日 ───────── */
function countdown() {
  const today = iso(new Date());
  const d = daysBetween(today, state.cfg.date);
  return d < 0 ? 0 : d;
}
function renderToday() {
  const today = new Date();
  $('#cdDays').textContent = countdown();
  const d = new Date();
  $('#todayIdx').textContent = `${d.getMonth() + 1}/${d.getDate()} 周${'日一二三四五六'[d.getDay()]}`;
  $('#focusBox').innerHTML = `<b>${esc(WEEKDAY_FOCUS[(today.getDay() + 6) % 7])}</b>
    <ul><li>今晚只保 1 个 45 分钟单元，做完就打卡</li><li>断了 1 天不补，断了 3 天从当天接着来</li></ul>`;

  // 打卡表单回填今天
  const c = state.checkins[iso(today)];
  if (c && document.activeElement !== $('#ckWhat')) {
    $('#ckWhat').value = c.what || '';
    $('#ckMins').value = c.mins || '';
    $('#ckNote').value = c.note || '';
    $$('#ckSeg button').forEach(b => b.classList.toggle('on', b.dataset.s === c.status));
  }

  // 连续天数
  let streak = 0; const dd = new Date();
  for (;;) { const k = iso(dd); const x = state.checkins[k]; if (x && x.status !== '❌') { streak++; dd.setDate(dd.getDate() - 1); } else if (x && k === iso(today) && streak === 0) { dd.setDate(dd.getDate() - 1); } else break; }
  $('#streakHint').textContent = streak > 0 ? `已连 ${streak} 天` : '';

  // 本周 7 天格子
  const mon = monday(today);
  const map = ['日', '一', '二', '三', '四', '五', '六'];
  let h = '';
  for (let i = 0; i < 7; i++) {
    const d2 = new Date(mon); d2.setDate(d2.getDate() + i);
    const k = iso(d2); const x = state.checkins[k];
    const cls = x ? (x.status === '✅' ? 's1' : x.status === '⚠️' ? 's2' : 's3') : '';
    h += `<div><div class="d">${map[d2.getDay()]}</div><div class="b ${cls} ${k === iso(today) ? 'today' : ''}">${x ? (x.status || '·') : ''}</div></div>`;
  }
  $('#weekGrid').innerHTML = h;

  // 近 7 天
  const keys = Object.keys(state.checkins).sort().reverse().slice(0, 7);
  $('#recentList').innerHTML = keys.length ? keys.map(k => {
    const x = state.checkins[k];
    return `<div class="li"><div class="d">${k.slice(5)}</div><div class="m">${x.status || ''} ${esc(x.what || '（没写内容）')}${x.mins ? ` · ${x.mins} 分钟` : ''}${x.note ? `<div class="n">卡点：${esc(x.note)}</div>` : ''}</div></div>`;
  }).join('') : `<div class="empty">还没有记录。睡前填一行就行。</div>`;
}

/* ───────── 计划 ───────── */
function renderPlan() {
  const wk = state.weekKey;
  const list = state.tasks[wk] || [];
  const m = fromISO(wk); const e = new Date(m); e.setDate(e.getDate() + 6);
  $('#wkLabel').textContent = `${m.getMonth() + 1}/${m.getDate()}–${e.getMonth() + 1}/${e.getDate()}`;
  $('#taskList').innerHTML = list.length ? list.map(t => `
    <div class="task ${t.done ? 'done' : ''}" data-id="${t.id}">
      <div class="tk">✓</div>
      <div class="tx"><span class="kbadge">${t.kind === 'must' ? '必做' : '选做'}</span>${esc(t.text)}</div>
    </div>`).join('') : `<div class="empty">这周还没任务。下面加一条，或直接问我。</div>`;

  const today = iso(new Date());
  $('#phaseBox').innerHTML = PHASES.map(p => {
    const cur = today >= p.from && today <= p.to;
    const a = p.from.slice(5).replace('-', '/'), b = p.to.slice(5).replace('-', '/');
    return `<div class="ph ${cur ? 'cur' : ''}"><div><div class="pn">${p.n}</div><div class="pd">${a}–${b}</div></div><div><div class="pd">${cur ? '← 现在' : ''}</div><div class="pf">${esc(p.f)}</div></div></div>`;
  }).join('');

  $('#milestoneBox').innerHTML = MILESTONES.map(x => {
    const d = daysBetween(today, x.d);
    return `<div class="li"><div class="d">${d > 0 ? d + ' 天' : (d === 0 ? '今天' : '已过')}</div><div class="m">${esc(x.t)}<div class="n">${x.d.slice(5)} · ${esc(x.n)}</div></div></div>`;
  }).join('');
}

/* ───────── 错题 ───────── */
function renderWrong() {
  const q = ($('#wSearch').value || '').trim().toLowerCase();
  const f = state.wFilter;
  let list = state.wrongs.slice().reverse();
  if (f === '未掌握') list = list.filter(w => !w.mastered);
  else if (f !== 'all') list = list.filter(w => w.subject === f);
  if (q) list = list.filter(w => [w.stem, w.module, w.why, w.mine, w.ans].join(' ').toLowerCase().includes(q));
  $('#wCount').textContent = `${state.wrongs.length} 道 · 未掌握 ${state.wrongs.filter(w => !w.mastered).length}`;
  $('#wList').innerHTML = list.length ? list.map(w => `
    <div class="wi" data-id="${w.id}">
      <div class="top"><span class="tag">${esc(w.subject)}</span>${w.module ? `<span class="tag">${esc(w.module)}</span>` : ''}
        ${w.mastered ? '<span class="ok">已掌握</span>' : ''}<span style="margin-left:auto">${(w.created || '').slice(5, 10)}</span></div>
      <div class="stem">${esc(w.stem || '（没写题干）')}</div>
      <div class="det">
        ${w.mine ? `<div><b>我选的：</b>${esc(w.mine)}</div>` : ''}
        ${w.ans ? `<div><b>正确答案：</b>${esc(w.ans)}</div>` : ''}
        ${w.why ? `<div><b>错因：</b>${esc(w.why)}</div>` : ''}
        <div style="margin-top:8px;display:flex;gap:8px">
          <button class="btn ghost sm" data-act="master" style="flex:1;min-height:38px">${w.mastered ? '标为未掌握' : '标为已掌握'}</button>
          <button class="btn ghost sm" data-act="ask" style="flex:1;min-height:38px">问这道题</button>
        </div>
      </div>
    </div>`).join('') : `<div class="empty">${state.wrongs.length ? '没有匹配的题。' : '错题本空着。做错的题记进来，周日回看的就是它。'}</div>`;
}

function openWrong(id) {
  const w = id ? state.wrongs.find(x => x.id === id) : null;
  state.editing = w ? w.id : null;
  $('#wTitle').textContent = w ? '错题详情' : '记错题';
  $('#wSubject').value = w ? w.subject : '行测';
  $('#wModule').value = w ? (w.module || '') : '';
  $('#wStem').value = w ? (w.stem || '') : '';
  $('#wMine').value = w ? (w.mine || '') : '';
  $('#wAns').value = w ? (w.ans || '') : '';
  $('#wWhy').value = w ? (w.why || '') : '';
  $('#wDel').hidden = !w;
  $('#wBg').classList.add('on'); $('#wSheet').classList.add('on');
}
function closeWrong() { $('#wBg').classList.remove('on'); $('#wSheet').classList.remove('on'); }

/* ───────── 问 ───────── */
function renderChat() {
  const box = $('#chat');
  const html = [];
  if (!state.chat.length) {
    html.push(`<div class="msg ai"><span class="who">助手</span>把题目截图文字、或你写的那段申论发过来。批改记得连材料和题干一起发，我按要点给分、给改法。\n\n没有配 API Key 也能用——问题会被复制到剪贴板，粘到桌面上的 Hermes 里问我。</div>`);
  }
  for (const m of state.chat) {
    const cls = m.role === 'user' ? 'me' : 'ai';
    html.push(`<div class="msg ${cls}"><span class="who">${m.role === 'user' ? '你' : '助手'}</span>${md(m.content)}</div>`);
  }
  box.innerHTML = html.join('');
  box.scrollTop = box.scrollHeight;
}
function md(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^###+\s?(.*)$/gm, '<b>$1</b>');
}
function pushMsg(role, content, extra) {
  const m = { role, content, ...(extra || {}) };
  state.chat.push(m); save(); renderChat();
  return m;
}

async function runAI(userText) {
  const mode = state.mode;
  const sys = SYSTEM_BASE + '\n' + (MODE_PROMPT[mode] || '');
  const msgs = [{ role: 'system', content: sys }];
  // 带上最近 4 轮上下文（仅答疑/计划）
  const hist = state.chat.filter(x => x.role === 'user' || x.role === 'assistant').slice(-8);
  for (const h of hist) msgs.push({ role: h.role === 'user' ? 'user' : 'assistant', content: h.content });
  msgs.push({ role: 'user', content: userText });

  const cfg = state.cfg;
  if (!cfg.key) {
    let copied = false;
    try { await navigator.clipboard.writeText(userText); copied = true; } catch (e) { }
    showErr(copied
      ? '还没填 AI Key：问题已复制到剪贴板，粘到 Hermes 里问我；或在右上角设置里填 Key（DeepSeek 的 sk-… 就行）。'
      : '还没填 AI Key。右上角设置里填一下（DeepSeek 的 sk-…），或者把问题复制到 Hermes 里问我。');
    return;
  }

  state.busy = true; $('#askIn').disabled = true;
  const bubble = pushMsg('assistant', '');
  bubble._live = true;

  try {
    const res = await fetch(cfg.base.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify({ model: cfg.model, messages: msgs, stream: true, temperature: 0.4 })
    });
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.text()).slice(0, 300); } catch (e) { }
      throw new Error(`HTTP ${res.status} ${detail}`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', acc = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const j = JSON.parse(data);
          const d = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
          if (d) { acc += d; /* 直接改 DOM，避免每帧整屏重绘 */
            const nodes = $('#chat').querySelectorAll('.msg.ai');
            const last = nodes[nodes.length - 1];
            if (last) { last.innerHTML = `<span class="who">助手</span>${md(acc)}`; $('#chat').scrollTop = $('#chat').scrollHeight; }
          }
        } catch (e) { /* 忽略半行 */ }
      }
    }
    bubble.content = acc || '（空回复，换个说法再试）'; bubble._live = false;
    save(); renderChat();
  } catch (e) {
    state.chat = state.chat.filter(x => !x._live);
    state.chat.push({ role: 'assistant', content: '', _err: true });
    state.chat.pop();
    save();
    showErr('请求失败：' + (e.message || e) + '\n检查：设置里的接口地址 / 模型名 / Key 是否有效，以及手机网络。');
  } finally {
    state.busy = false; $('#askIn').disabled = false; $('#askIn').focus();
  }
}
function showErr(text) {
  const box = $('#chat');
  const d = document.createElement('div');
  d.className = 'msg err'; d.textContent = text;
  box.appendChild(d); box.scrollTop = box.scrollHeight;
}

/* ───────── 设置 ───────── */
function openSet() {
  $('#sBase').value = state.cfg.base; $('#sModel').value = state.cfg.model;
  $('#sKey').value = state.cfg.key; $('#sDate').value = state.cfg.date;
  $('#setBg').classList.add('on'); $('#setSheet').classList.add('on');
}
function closeSet() { $('#setBg').classList.remove('on'); $('#setSheet').classList.remove('on'); }

function exportBackup() {
  const data = JSON.stringify({ cfg: { base: state.cfg.base, model: state.cfg.model, date: state.cfg.date }, checkins: state.checkins, tasks: state.tasks, wrongs: state.wrongs, chat: state.chat }, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `省考助手备份-${iso(new Date())}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function importBackup(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const o = JSON.parse(fr.result);
      if (!o || typeof o !== 'object') throw new Error('格式不对');
      if (o.cfg) state.cfg = { ...state.cfg, ...o.cfg, key: state.cfg.key };
      if (o.checkins) state.checkins = o.checkins;
      if (o.tasks) state.tasks = o.tasks;
      if (o.wrongs) state.wrongs = o.wrongs;
      if (o.chat) state.chat = o.chat;
      state.weekKey = iso(monday(new Date()));
      if (!state.tasks[state.weekKey]) state.tasks[state.weekKey] = [];
      save(); renderAll(); closeSet(); toast('已导入');
    } catch (e) { toast('导入失败：' + (e.message || e)); }
  };
  fr.readAsText(file);
}

/* ───────── 事件 ───────── */
function switchTab(t) {
  state.tab = t;
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === 'sc-' + t));
  $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  $('#topTitle').textContent = { today: '今日', plan: '计划', wrong: '错题本', ask: '问助手' }[t];
  if (t === 'today') renderToday();
  if (t === 'plan') renderPlan();
  if (t === 'wrong') renderWrong();
  if (t === 'ask') renderChat();
}

function bind() {
  $('#tabbar').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (b) switchTab(b.dataset.t); });
  $('#btnSet').addEventListener('click', openSet);
  $('#setClose').addEventListener('click', closeSet);
  $('#setBg').addEventListener('click', closeSet);
  $('#wClose').addEventListener('click', closeWrong);
  $('#wBg').addEventListener('click', closeWrong);

  // 打卡
  $('#ckSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) $$('#ckSeg button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#ckForm').addEventListener('submit', e => {
    e.preventDefault();
    const k = iso(new Date());
    const what = $('#ckWhat').value.trim();
    if (!what) { toast('写一句学了什么'); $('#ckWhat').focus(); return; }
    const st = ($('#ckSeg button.on') || {}).dataset ? $('#ckSeg button.on').dataset.s : '✅';
    state.checkins[k] = { what, mins: Number($('#ckMins').value) || 0, status: st, note: $('#ckNote').value.trim() };
    save(); renderToday(); toast('已记下 · 连续 ' + countdown() + ' 天倒计时');
  });

  // 计划任务
  $('#taskList').addEventListener('click', e => {
    const row = e.target.closest('.task'); if (!row) return;
    const list = state.tasks[state.weekKey]; const t = list.find(x => x.id === row.dataset.id);
    if (!t) return; t.done = !t.done; save(); renderPlan();
  });
  $('#taskAdd').addEventListener('click', () => {
    const v = $('#taskNew').value.trim(); if (!v) return;
    state.tasks[state.weekKey].push({ id: uid(), text: v, kind: $('#taskKind').value, done: false });
    $('#taskNew').value = ''; save(); renderPlan();
  });
  $('#taskNew').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#taskAdd').click(); } });

  // 错题
  $('#wFilter').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state.wFilter = b.dataset.f; $$('#wFilter button').forEach(x => x.classList.toggle('on', x === b)); renderWrong();
  });
  $('#wSearch').addEventListener('input', renderWrong);
  $('#wAdd').addEventListener('click', () => openWrong(null));
  $('#wList').addEventListener('click', e => {
    const card = e.target.closest('.wi'); if (!card) return;
    const w = state.wrongs.find(x => x.id === card.dataset.id); if (!w) return;
    const act = e.target.closest('button[data-act]');
    if (act) {
      if (act.dataset.act === 'master') { w.mastered = !w.mastered; save(); renderWrong(); }
      if (act.dataset.act === 'ask') {
        card.classList.add('open');
        switchTab('ask'); state.mode = 'qa'; syncMode();
        $('#askIn').value = `【错题】${w.subject}${w.module ? '·' + w.module : ''}\n${w.stem}\n我的答案：${w.mine || '（没填）'}\n正确答案：${w.ans || '（没填）'}\n错因：${w.why || '（没填）'}\n请按答疑五段给我讲。`;
        autoGrow(); $('#askIn').focus();
      }
      return;
    }
    card.classList.toggle('open');
  });
  $('#wSave').addEventListener('click', () => {
    const stem = $('#wStem').value.trim();
    if (!stem) { toast('写一下题干'); return; }
    const o = { subject: $('#wSubject').value, module: $('#wModule').value.trim(), stem, mine: $('#wMine').value.trim(), ans: $('#wAns').value.trim(), why: $('#wWhy').value.trim() };
    if (state.editing) { Object.assign(state.wrongs.find(x => x.id === state.editing), o); }
    else { state.wrongs.push({ id: uid(), ...o, mastered: false, created: iso(new Date()) }); }
    save(); closeWrong(); renderWrong(); toast('已保存');
  });
  $('#wDel').addEventListener('click', () => {
    if (!state.editing || !confirm('删掉这道错题？')) return;
    state.wrongs = state.wrongs.filter(x => x.id !== state.editing);
    save(); closeWrong(); renderWrong();
  });

  // 问
  $('#askModes').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state.mode = b.dataset.m; syncMode();
    const ph = { qa: '题目 / 你的答案 / 卡在哪…', grade: '题干 + 材料 + 你的作答（手写拍照也可以，文字最准）', grade2: '题干 + 选项 + 你的选择', plan: '这周学了几晚、做了什么、卡在哪…' }[state.mode] || '';
    $('#askIn').placeholder = ph;
  });
  $('#askForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = $('#askIn').value.trim();
    if (!v || state.busy) return;
    $('#askIn').value = ''; autoGrow();
    pushMsg('user', v, { mode: state.mode });
    runAI(v);
  });
  const ta = $('#askIn');
  function autoGrow() { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; }
  window.autoGrow = autoGrow;
  ta.addEventListener('input', autoGrow);
  ta.addEventListener('focus', () => setTimeout(() => { const c = $('#chat'); c.scrollTop = c.scrollHeight; }, 320));

  // 设置保存
  $('#sSave').addEventListener('click', () => {
    state.cfg.base = $('#sBase').value.trim() || DEFAULT_CFG.base;
    state.cfg.model = $('#sModel').value.trim() || DEFAULT_CFG.model;
    state.cfg.key = $('#sKey').value.trim();
    state.cfg.date = $('#sDate').value || DEFAULT_CFG.date;
    save(); closeSet(); renderAll(); toast('已保存');
  });
  $('#sExport').addEventListener('click', exportBackup);
  $('#sImport').addEventListener('change', e => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ''; });

  // 键盘高度
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const fit = () => { document.documentElement.style.setProperty('--app-h', vv.height + 'px'); };
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit();
  }
  // 回到前台刷新（跨天）
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { const nk = iso(monday(new Date())); if (nk !== state.weekKey) { state.weekKey = nk; if (!state.tasks[nk]) state.tasks[nk] = []; save(); } renderAll(); } });
}
function syncMode() { $$('#askModes button').forEach(b => b.classList.toggle('on', b.dataset.m === state.mode)); }

function renderAll() { renderToday(); renderPlan(); renderWrong(); renderChat(); }

/* ───────── 启动 ───────── */
window.__errs = [];
window.addEventListener('error', e => { window.__errs.push(String(e.message)); });
window.addEventListener('unhandledrejection', e => { window.__errs.push(String(e.reason)); });

load(); bind(); renderAll();
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { scope: './' }).catch(e => console.warn('sw', e)));
}
