/* ══════════════════════════════════════════════════
   互通 · 应用逻辑
   后端：Supabase（Postgres + Realtime + Storage + Auth）
   ══════════════════════════════════════════════════ */
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const CFG = 'link.config';
// 本项目内置的服务器配置（publishable key 本身是公开的，写进前端没有风险）
const DEFAULT_CFG = {
  url: 'https://ukhaccbbuftehspnvmwp.supabase.co',
  key: 'sb_publishable_jzgngZWpCeDk2CLCrQ3ePg_hOLp8Rwl'
};
const PALETTE = ['#ff9fba', '#a8d8c8', '#ffc98b', '#b6c8ff', '#e2b6f0', '#8fd3e8', '#ffab9c', '#f7b8d8'];
const RECALL_TAG = '\u200b__recalled__';

const state = {
  sb: null, user: null, name: '', accent: '#ff9fba',
  partner: null, partnerName: '对方', partnerAccent: '#a8d8c8',
  messages: [], todos: [], notes: [],
  signed: {}, channel: null,
  editorId: null, editorDirty: false, saveTimer: null,
  lastDay: '', inited: false, online: false
};

/* ───────── 工具 ───────── */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now() + Math.random().toString(16).slice(2));
const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const pad = n => String(n).padStart(2, '0');
const hhmm = d => { const t = new Date(d); return pad(t.getHours()) + ':' + pad(t.getMinutes()); };
const dayKey = d => { const t = new Date(d); return t.getFullYear() + '-' + t.getMonth() + '-' + t.getDate(); };
const dayLabel = d => {
  const t = new Date(d), n = new Date();
  const diff = Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff < 7) return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][t.getDay()];
  return (t.getMonth() + 1) + '月' + t.getDate() + '日';
};
const ago = ts => {
  if (!ts) return '未共享';
  const s = (Date.now() - new Date(ts).getTime()) / 1000;
  if (s < 90) return '刚刚';
  if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
  if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
  return Math.floor(s / 86400) + ' 天前';
};
const bytes = n => {
  if (!n && n !== 0) return '';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
};
function toast(msg, ms = 2200) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), ms);
}

/* ───────── 屏幕切换 ───────── */
function show(id) {
  ['screen-setup', 'screen-login', 'screen-main'].forEach(s => $('#' + s).classList.add('hidden'));
  $('#' + id).classList.remove('hidden');
  $('#splash').classList.add('gone');
}

/* ───────── 配置 ───────── */
const loadCfg = () => { try { return JSON.parse(localStorage.getItem(CFG) || 'null'); } catch { return null; } };
const saveCfg = c => localStorage.setItem(CFG, JSON.stringify(c));

function makeClient(cfg) {
  return window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
}

async function testConn(url, key) {
  const r = await fetch(url.replace(/\/+$/, '') + '/auth/v1/settings', {
    headers: { apikey: key, Authorization: 'Bearer ' + key }
  });
  if (!r.ok) throw new Error('HTTP ' + r.status + '，请检查地址和公钥是否对应');
  return true;
}

/* ───────── 启动 ───────── */
async function boot() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
  applyViewport();
  const cfg = loadCfg() || DEFAULT_CFG;
  if (!cfg || !cfg.url || !cfg.key) { show('screen-setup'); return; }
  state.sb = makeClient(cfg);
  try {
    const { data } = await state.sb.auth.getSession();
    if (data && data.session) { await enterApp(data.session.user); return; }
  } catch (e) { console.warn(e); }
  show('screen-login');
  state.sb.auth.onAuthStateChange((evt, sess) => {
    if (evt === 'SIGNED_OUT') location.reload();
    if (evt === 'TOKEN_REFRESHED' && sess) state.user = sess.user;
  });
}

function applyViewport() {
  const vv = window.visualViewport;
  const set = () => {
    const h = vv ? vv.height : window.innerHeight;
    document.documentElement.style.setProperty('--app-h', h + 'px');
    const kb = !!(vv && vv.height < window.innerHeight - 80); // 键盘弹起
    if (kb) document.documentElement.style.setProperty('--safe-b', '0px');
    else document.documentElement.style.removeProperty('--safe-b');
  };
  set();
  if (vv) {
    vv.addEventListener('resize', () => {
      set();
      if ($('#view-chat').classList.contains('active')) scrollChat(false);
    });
  }
  window.addEventListener('orientationchange', () => setTimeout(set, 250));
}

/* ───────── 登录 / 设置 ───────── */
$('#cfg-test').addEventListener('click', async () => {
  const url = $('#cfg-url').value.trim().replace(/\/+$/, '');
  const key = $('#cfg-key').value.trim();
  const msg = $('#cfg-msg');
  msg.className = 'form-msg';
  if (!url || !key) { msg.textContent = '两项都要填。'; return; }
  msg.textContent = '测试中…';
  try {
    await testConn(url, key);
    msg.className = 'form-msg ok';
    msg.textContent = '连接成功 ✓ 可以保存了。';
  } catch (e) {
    msg.textContent = '连不上：' + (e.message || e);
  }
});

$('#cfg-save').addEventListener('click', async () => {
  const url = $('#cfg-url').value.trim().replace(/\/+$/, '');
  const key = $('#cfg-key').value.trim();
  const msg = $('#cfg-msg');
  msg.className = 'form-msg';
  if (!/^https?:\/\//.test(url) || key.length < 20) {
    msg.textContent = '地址要以 https:// 开头，公钥看起来也不对。';
    return;
  }
  msg.textContent = '验证中…';
  try { await testConn(url, key); } catch (e) { msg.textContent = '连不上：' + (e.message || e); return; }
  saveCfg({ url, key });
  location.reload();
});

$('#btn-login').addEventListener('click', doLogin);
$('#login-pass').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
$('#login-email').addEventListener('keydown', e => { if (e.key === 'Enter') $('#login-pass').focus(); });
$('#btn-login-cfg').addEventListener('click', () => {
  const c = loadCfg() || DEFAULT_CFG;
  $('#cfg-url').value = c.url;
  $('#cfg-key').value = c.key;
  show('screen-setup');
});

async function doLogin() {
  const email = $('#login-email').value.trim();
  const pass = $('#login-pass').value;
  const msg = $('#login-msg');
  msg.className = 'form-msg';
  if (!email || !pass) { msg.textContent = '邮箱和密码都要填。'; return; }
  $('#btn-login').textContent = '登录中…';
  try {
    const { data, error } = await state.sb.auth.signInWithPassword({ email, password: pass });
    if (error) throw error;
    await enterApp(data.user);
  } catch (e) {
    msg.textContent = /Invalid login/i.test(e.message) ? '邮箱或密码不对。' : (e.message || String(e));
  } finally {
    $('#btn-login').textContent = '登录';
  }
}

/* ───────── 进入主界面 ───────── */
async function enterApp(user) {
  if (state.inited) return;
  state.inited = true;
  state.user = user;
  const meta = user.user_metadata || {};
  state.name = meta.name || (user.email || '').split('@')[0];
  state.accent = meta.color || PALETTE[hash(user.id) % PALETTE.length];
  paintAccent(state.accent);

  show('screen-main');
  bindUI();
  await Promise.all([loadMessages(), loadTodos(), loadNotes()]);
  subscribe();
  if (!meta.name) {
    openSettings();
    setTimeout(() => $('#set-name').focus(), 350);
  }
}

function paintAccent(hex) {
  document.documentElement.style.setProperty('--accent', hex);
  // 浅色强调色配深字、深色强调色配白字，保证可读
  const c = String(hex || '').replace('#', '');
  if (c.length === 6) {
    const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    document.documentElement.style.setProperty('--accent-ink', lum > 0.62 ? '#4a3b36' : '#ffffff');
  }
}

/* ───────── 数据加载 ───────── */
async function loadMessages(silent) {
  const { data, error } = await state.sb.from('messages').select('*').order('created_at', { ascending: true }).limit(300);
  if (error) { if (!silent) toast('消息加载失败：' + error.message); return; }
  // 保留还没发出去的本地消息，别被服务器数据冲掉
  const pending = state.messages.filter(m => m.__state && m.__state !== 'sent');
  const ids = new Set((data || []).map(m => m.id));
  state.messages = (data || []).concat(pending.filter(m => !ids.has(m.id)));
  renderChat(true);
}
async function loadTodos() {
  const { data, error } = await state.sb.from('todos').select('*').order('created_at', { ascending: true });
  if (error) { toast('清单加载失败：' + error.message); return; }
  state.todos = data || [];
  renderTodos();
}
async function loadNotes() {
  const { data, error } = await state.sb.from('notes').select('*').order('updated_at', { ascending: false });
  if (error) { toast('笔记加载失败：' + error.message); return; }
  state.notes = data || [];
  renderNotes();
}
/* ───────── 实时订阅 ───────── */
function subscribe() {
  const ch = state.sb.channel('room-' + state.user.id, { config: { presence: { key: state.user.id } } });

  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, p => {
    if (p.eventType === 'INSERT') {
      if (state.messages.some(m => m.id === p.new.id)) return;
      state.messages.push(p.new);
      appendMessage(p.new);
      if (p.new.user_id !== state.user.id) syncPartner(p.new.user_id);
    } else if (p.eventType === 'UPDATE') {
      const i = state.messages.findIndex(m => m.id === p.new.id);
      if (i < 0) return;
      state.messages[i] = p.new;
      updateMessageEl(p.new);
    } else if (p.eventType === 'DELETE') {
      state.messages = state.messages.filter(m => m.id !== p.old.id);
      renderChat(true);
    }
  });

  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'todos' }, p => {
    if (p.eventType === 'INSERT') {
      if (!state.todos.some(t => t.id === p.new.id)) state.todos.push(p.new);
    } else if (p.eventType === 'UPDATE') {
      state.todos = state.todos.map(t => t.id === p.new.id ? p.new : t);
    } else if (p.eventType === 'DELETE') {
      state.todos = state.todos.filter(t => t.id !== p.old.id);
    }
    renderTodos();
  });

  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, p => {
    if (p.eventType === 'DELETE') { state.notes = state.notes.filter(n => n.id !== p.old.id); renderNotes(); return; }
    const n = p.new;
    const i = state.notes.findIndex(x => x.id === n.id);
    if (i >= 0) state.notes[i] = n; else state.notes.unshift(n);
    state.notes.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
    renderNotes();
    // 正在编辑同一条：对方改了且我本地没有未保存内容 → 同步进来
    if (state.editorId === n.id && p.eventType === 'UPDATE' && !state.editorDirty && n.updated_by !== state.name) {
      $('#note-title').value = n.title || '';
      $('#note-body').value = n.body || '';
      flashStatus('对方已更新');
    }
  });

  ch.on('presence', { event: 'sync' }, () => {
    const keys = Object.keys(ch.presenceState() || {});
    state.online = keys.some(k => k !== state.user.id);
    $('#presence').classList.toggle('hidden', !state.online);
  });

  ch.subscribe(status => {
    if (status === 'SUBSCRIBED') {
      ch.track({ name: state.name, at: Date.now() }).catch(() => { });
    }
  });
  state.channel = ch;
}

function syncPartner(id) {
  if (!id || id === state.user.id || state.partner === id) return;
  state.partner = id;
  const h = hash(id) % PALETTE.length;
  const mine = PALETTE.indexOf(state.accent);
  state.partnerAccent = PALETTE[h === mine ? (h + 1) % PALETTE.length : h];
  const t = state.todos.find(x => x.user_id === id) || state.notes.find(x => x.user_id === id);
  if (t && t.author) state.partnerName = t.author;
}

/* ───────── 标签切换 ───────── */
const TITLES = { chat: '消息', todos: '清单', notes: '笔记' };
function switchView(v) {
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === v));
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'view-' + v));
  $('#tb-title').textContent = TITLES[v];
  $('#presence').classList.toggle('hidden', v !== 'chat' || !state.online);
  if (v === 'chat') setTimeout(() => scrollChat(false), 60);
}

/* ───────── 聊天 ───────── */
function msgEl(m, prev) {
  const out = m.user_id === state.user.id;
  if (m.body === RECALL_TAG) {
    const r = document.createElement('div');
    r.className = 'msg-recall';
    r.dataset.id = m.id;
    r.textContent = out ? '你撤回了一条消息' : (m.author || state.partnerName || '对方') + '撤回了一条消息';
    return r;
  }
  const wrap = document.createElement('div');
  wrap.className = 'msg ' + (out ? 'out' : 'in');
  wrap.dataset.id = m.id;

  const sameAsPrev = prev && prev.user_id === m.user_id && (new Date(m.created_at) - new Date(prev.created_at) < 5 * 60000);
  const av = document.createElement('div');
  av.className = 'av' + (sameAsPrev ? ' ghost' : '');
  av.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#cute"/></svg>';
  wrap.appendChild(av);

  const stack = document.createElement('div');
  stack.className = 'stack';

  if (m.file_path) {
    const isImg = (m.file_type || '').startsWith('image/');
    if (isImg) {
      const b = document.createElement('div');
      b.className = 'bubble img';
      const img = document.createElement('img');
      img.alt = m.file_name || '图片';
      img.loading = 'lazy';
      img.onclick = () => openViewer(img.src);
      b.appendChild(img);
      stack.appendChild(b);
      img.onerror = async () => {
        img.onerror = null;
        const u = await signUrl(m.file_path, true);
        if (u) img.src = u; else b.classList.add('broken');
      };
      signUrl(m.file_path).then(u => { if (u) img.src = u; else b.classList.add('broken'); });
    } else {
      const b = document.createElement('div');
      b.className = 'bubble file';
      b.innerHTML = `<div class="ficon">${esc((m.file_name || '?').split('.').pop().slice(0, 3).toUpperCase())}</div>
        <div class="fmeta"><div class="fname">${esc(m.file_name || '文件')}</div>
        <div class="fsize">${bytes(m.file_size)}</div></div>`;
      b.onclick = async () => {
        const u = await signUrl(m.file_path);
        if (u) window.open(u, '_blank');
        else toast('文件已过期，请让对方重发');
      };
      stack.appendChild(b);
    }
    if (m.body) stack.appendChild(textBubble(m.body, out));
  } else if (m.body) {
    stack.appendChild(textBubble(m.body, out));
  }

  const t = document.createElement('div');
  t.className = 'time';
  if (m.__state === 'sending') t.textContent = '发送中…';
  else if (m.__state === 'failed') { t.textContent = '未发送 · 点这条重发'; t.classList.add('failed'); }
  else t.textContent = hhmm(m.created_at);
  stack.appendChild(t);
  wrap.appendChild(stack);
  wrap.dataset.state = m.__state || 'sent';
  return wrap;
}

function textBubble(text, out) {
  const b = document.createElement('div');
  b.className = 'bubble';
  b.textContent = text;
  return b;
}

async function renderChat(full) {
  // 先把这一屏要用到的私有图/文件一次性批量签名，避免逐条请求
  const needPaths = state.messages.map(m => m.file_path).filter(Boolean);
  if (needPaths.length) await primeSigned(needPaths);
  const list = $('#chat-list');
  list.innerHTML = '';
  state.lastDay = '';
  let prev = null;
  state.messages.forEach(m => {
    const dk = dayKey(m.created_at);
    if (dk !== state.lastDay) {
      const sep = document.createElement('div');
      sep.className = 'day-sep';
      sep.textContent = dayLabel(m.created_at);
      list.appendChild(sep);
      state.lastDay = dk;
      prev = null;
    }
    list.appendChild(msgEl(m, prev));
    prev = m;
  });
  if (!state.messages.length) {
    const e = document.createElement('div');
    e.className = 'chat-empty';
    e.innerHTML = '<svg class="empty-cute" viewBox="0 0 64 64" aria-hidden="true"><use href="#cute"/></svg>还没有消息。<br>说句话试试，两台手机都能看到。';
    list.appendChild(e);
  }
  if (full) scrollChat(false);
  else scrollChat(true);
}

function appendMessage(m) {
  const dk = dayKey(m.created_at);
  const list = $('#chat-list');
  const empty = list.querySelector('.chat-empty');
  if (empty) empty.remove();
  const nearBottom = isNearBottom();
  if (dk !== state.lastDay) {
    const sep = document.createElement('div');
    sep.className = 'day-sep';
    sep.textContent = dayLabel(m.created_at);
    list.appendChild(sep);
    state.lastDay = dk;
  }
  const prev = state.messages.length > 1 ? state.messages[state.messages.length - 2] : null;
  list.appendChild(msgEl(m, prev));
  if (nearBottom || m.user_id === state.user.id) scrollChat(true);
}

const isNearBottom = () => {
  const el = $('#chat-scroll');
  return el.scrollHeight - el.scrollTop - el.clientHeight < 90;
};
function scrollChat(smooth) {
  const el = $('#chat-scroll');
  el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

const SIGN_TTL = 60 * 60 * 24 * 7;        // 7 天
const SIGN_MARGIN = 60 * 60;              // 到期前 1 小时重签

/* 批量签名：一次请求签一屏要用的路径，结果进 state.signed */
async function primeSigned(paths) {
  const now = Date.now() / 1000;
  const need = [...new Set(paths)].filter(p => {
    const c = state.signed[p];
    return !c || c.exp - now <= SIGN_MARGIN;
  });
  if (!need.length) return;
  try {
    const { data, error } = await state.sb.storage.from('files').createSignedUrls(need, SIGN_TTL);
    if (error || !data) return;
    for (const it of data) {
      if (it && it.signedUrl && it.path) {
        state.signed[it.path] = { url: it.signedUrl, exp: now + SIGN_TTL };
      }
    }
  } catch (e) { /* 失败就走 signUrl 的单条兜底 */ }
}

async function signUrl(path, force) {
  if (!path) return null;
  const c = state.signed[path];
  const now = Date.now() / 1000;
  if (!force && c && c.exp - now > SIGN_MARGIN) return c.url;
  const { data, error } = await state.sb.storage.from('files').createSignedUrl(path, SIGN_TTL);
  if (error || !data) return null;
  state.signed[path] = { url: data.signedUrl, exp: now + SIGN_TTL };
  return data.signedUrl;
}

const input = $('#chat-input');
input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  $('#btn-send').classList.toggle('off', !input.value.trim());
});
input.addEventListener('focus', () => {
  setTimeout(() => { const el = $('#chat-scroll'); el.scrollTop = el.scrollHeight; }, 350);
});
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendText(); }
});
$('#btn-send').addEventListener('click', sendText);

async function sendText() {
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  input.style.height = 'auto';
  $('#btn-send').classList.add('off');

  const row = {
    id: uid(), user_id: state.user.id, author: state.name,
    body: text, created_at: new Date().toISOString(), __state: 'sending'
  };
  state.messages.push(row);
  appendMessage(row);
  const ok = await deliver(row);
  if (!ok) {
    toast('没发出去，点那条红字重发');
    setTimeout(() => { if (row.__state === 'failed') deliver(row); }, 4000);
  }
}

/* 真正落库：失败可重发，created_at 用服务器时间 */
async function deliver(m) {
  m.__state = 'sending';
  updateMessageEl(m);
  const payload = {
    id: m.id, user_id: m.user_id, author: m.author, body: m.body ?? null,
    file_path: m.file_path ?? null, file_name: m.file_name ?? null,
    file_size: m.file_size ?? null, file_type: m.file_type ?? null
  };
  let error = null, data = null;
  try {
    const res = await state.sb.from('messages').insert(payload).select().single();
    error = res.error; data = res.data;
  } catch (e) { error = e; }
  // 23505 = 主键已存在：上一次请求其实写进去了，只是响应丢了，按成功处理
  const dup = error && (error.code === '23505' || /duplicate key/i.test(error.message || ''));
  if (!error && data) {
    Object.assign(m, data, { __state: 'sent' });
    updateMessageEl(m);
    return true;
  }
  if (dup) {
    m.__state = 'sent';
    updateMessageEl(m);
    return true;
  }
  m.__state = 'failed';
  updateMessageEl(m);
  console.warn('deliver failed:', error);
  return false;
}

async function retryFailed() {
  const list = state.messages.filter(m => m.__state === 'failed');
  for (const m of list) await deliver(m);
}
window.addEventListener('online', retryFailed);
document.addEventListener('visibilitychange', () => { if (!document.hidden) retryFailed(); });

/* 点未发送的消息 → 重发 */
$('#chat-list').addEventListener('click', e => {
  const el = e.target.closest('.msg');
  if (!el || el.dataset.state !== 'failed') return;
  const m = state.messages.find(x => x.id === el.dataset.id);
  if (m) deliver(m);
});

/* ───────── 撤回 ───────── */
const RECALL_WINDOW = 2 * 60 * 1000;
let pressT = null, pressAt = null, sheetMsg = null;

function updateMessageEl(m) {
  const el = document.querySelector('[data-id="' + m.id + '"]');
  if (!el) return;
  el.replaceWith(msgEl(m, null));
}

async function recallMessage(m) {
  if (!m || m.user_id !== state.user.id) return;
  if (Date.now() - new Date(m.created_at).getTime() > RECALL_WINDOW) {
    toast('超过 2 分钟，撤不回了');
    return;
  }
  const patch = { body: RECALL_TAG, file_path: null, file_name: null, file_size: null, file_type: null };
  const { error } = await state.sb.from('messages').update(patch).eq('id', m.id);
  if (error) { toast('撤回失败：' + error.message); return; }
  Object.assign(m, patch);
  updateMessageEl(m);
}

function openMsgSheet(m) {
  sheetMsg = m;
  $('#sheet-msg').classList.remove('hidden');
}
function closeMsgSheet() {
  $('#sheet-msg').classList.add('hidden');
  sheetMsg = null;
}

$('#chat-list').addEventListener('pointerdown', e => {
  const el = e.target.closest('.msg.out');
  if (!el) return;
  const m = state.messages.find(x => x.id === el.dataset.id);
  if (!m) return;
  pressAt = { x: e.clientX, y: e.clientY };
  clearTimeout(pressT);
  pressT = setTimeout(() => { el.classList.add('pressing'); openMsgSheet(m); }, 460);
});
$('#chat-list').addEventListener('pointermove', e => {
  if (!pressAt) return;
  if (Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 12) { clearTimeout(pressT); pressAt = null; }
});
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev =>
  $('#chat-list').addEventListener(ev, () => {
    clearTimeout(pressT); pressAt = null;
    $$('.msg.pressing').forEach(x => x.classList.remove('pressing'));
  })
);
$('#chat-list').addEventListener('contextmenu', e => {
  const el = e.target.closest('.msg.out');
  if (!el) return;
  e.preventDefault();
  const m = state.messages.find(x => x.id === el.dataset.id);
  if (m) openMsgSheet(m);
});
$('#sheet-msg').addEventListener('click', e => { if (e.target.id === 'sheet-msg') closeMsgSheet(); });
$('#msg-recall').addEventListener('click', () => { const m = sheetMsg; closeMsgSheet(); if (m) recallMessage(m); });
$('#msg-cancel').addEventListener('click', closeMsgSheet);

/* 附件 */
$('#btn-attach').addEventListener('click', () => $('#sheet-attach').classList.remove('hidden'));
$$('#sheet-attach .sheet-item').forEach(b => b.addEventListener('click', () => {
  $('#sheet-attach').classList.add('hidden');
  const p = b.dataset.pick;
  if (p === 'camera') $('#file-camera').click();
  if (p === 'photo') $('#file-photo').click();
  if (p === 'file') $('#file-any').click();
}));
$('#sheet-attach').addEventListener('click', e => { if (e.target.id === 'sheet-attach') e.currentTarget.classList.add('hidden'); });

['#file-camera', '#file-photo', '#file-any'].forEach(sel => {
  $(sel).addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) uploadFile(f);
  });
});

async function uploadFile(file) {
  const hint = $('#upload-hint');
  hint.classList.remove('hidden');
  try {
    const isImg = file.type.startsWith('image/');
    let blob = file, name = file.name || 'file', type = file.type || 'application/octet-stream';
    if (isImg) {
      const c = await compressImage(file);
      if (c) { blob = c; name = name.replace(/\.[^.]+$/, '') + '.jpg'; type = 'image/jpeg'; }
    }
    const safe = name.replace(/[^\w.\-\u4e00-\u9fa5]/g, '_').slice(-60);
    const path = `${state.user.id}/${Date.now()}-${safe}`;
    const { error: upErr } = await state.sb.storage.from('files').upload(path, blob, {
      contentType: type, upsert: false
    });
    if (upErr) throw upErr;
    const row = {
      id: uid(), user_id: state.user.id, author: state.name, body: null,
      file_path: path, file_name: name, file_size: blob.size, file_type: type,
      created_at: new Date().toISOString()
    };
    row.__state = 'sending';
    state.messages.push(row);
    appendMessage(row);
    const ok = await deliver(row);
    if (!ok) { toast('文件传上去了，但消息没发出去，点那条重发'); return; }
    signUrl(path);
  } catch (e) {
    toast('上传失败：' + (e.message || e), 3200);
  } finally {
    hint.classList.add('hidden');
  }
}

function compressImage(file) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1600;
      let { width: w, height: h } = img;
      if (Math.max(w, h) > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      cv.toBlob(b => { URL.revokeObjectURL(url); resolve(b); }, 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

/* ───────── 待办 ───────── */
$('#todo-form').addEventListener('submit', async e => {
  e.preventDefault();
  const inp = $('#todo-input');
  const text = inp.value.trim();
  if (!text) return;
  inp.value = '';
  const row = {
    id: uid(), user_id: state.user.id, author: state.name,
    content: text, done: false, created_at: new Date().toISOString(), done_at: null
  };
  state.todos.push(row);
  renderTodos();
  const { error } = await state.sb.from('todos').insert(row);
  if (error) { toast('添加失败：' + error.message); state.todos = state.todos.filter(t => t.id !== row.id); renderTodos(); }
});

function renderTodos() {
  const box = $('#todo-list');
  box.innerHTML = '';
  const open = state.todos.filter(t => !t.done).length;
  $('#todo-counter').textContent = state.todos.length
    ? `共 ${state.todos.length} 项 · ${open} 项待完成`
    : '还没有待办';
  $('#todo-empty').classList.toggle('hidden', state.todos.length > 0);

  state.todos.forEach(t => {
    const el = document.createElement('div');
    el.className = 'todo' + (t.done ? ' done' : '');
    el.innerHTML = `
      <button class="check" aria-label="切换">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.4 4.4L19 7"/></svg>
      </button>
      <div class="tbody">
        <div class="ttext">${esc(t.content)}</div>
        <div class="tmeta">${esc(t.author || '')}${t.done && t.done_at ? ' · 已完成' : ''}</div>
      </div>
      <button class="del" aria-label="删除">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>`;
    el.querySelector('.check').onclick = () => toggleTodo(t);
    el.querySelector('.del').onclick = () => delTodo(t);
    box.appendChild(el);
  });
}

async function toggleTodo(t) {
  const done = !t.done;
  t.done = done; t.done_at = done ? new Date().toISOString() : null;
  renderTodos();
  const { error } = await state.sb.from('todos').update({ done, done_at: t.done_at }).eq('id', t.id);
  if (error) toast('更新失败：' + error.message);
}
async function delTodo(t) {
  state.todos = state.todos.filter(x => x.id !== t.id);
  renderTodos();
  const { error } = await state.sb.from('todos').delete().eq('id', t.id);
  if (error) toast('删除失败：' + error.message);
}

/* ───────── 笔记 ───────── */
function renderNotes() {
  const box = $('#note-list');
  box.innerHTML = '';
  $('#note-empty').classList.toggle('hidden', state.notes.length > 0);
  state.notes.forEach(n => {
    const el = document.createElement('div');
    el.className = 'note';
    el.innerHTML = `
      <div class="ntitle">${esc(n.title || '无标题')}</div>
      <div class="nprev">${esc((n.body || '').slice(0, 160)) || '空笔记'}</div>
      <div class="nfoot"><span>${esc(n.updated_by || n.author || '')}</span><span>${ago(n.updated_at)}</span></div>`;
    el.onclick = () => openNote(n);
    box.appendChild(el);
  });
}

$('#btn-new-note').addEventListener('click', async () => {
  const row = {
    id: uid(), user_id: state.user.id, author: state.name,
    title: '', body: '', updated_by: state.name,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString()
  };
  state.notes.unshift(row);
  renderNotes();
  const { error } = await state.sb.from('notes').insert(row);
  if (error) { toast('新建失败：' + error.message); return; }
  openNote(row);
});

let editingNote = null;
function openNote(n) {
  editingNote = n;
  state.editorId = n.id;
  state.editorDirty = false;
  $('#note-title').value = n.title || '';
  $('#note-body').value = n.body || '';
  $('#note-status').textContent = '';
  $('#note-editor').classList.remove('hidden');
  setTimeout(() => { if (!n.title) $('#note-title').focus(); }, 220);
}

$('#note-back').addEventListener('click', closeNote);
async function closeNote() {
  if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; }
  if (state.editorDirty) await saveNote();
  state.editorId = null;
  editingNote = null;
  $('#note-editor').classList.add('hidden');
  $('#note-body').blur();
  $('#note-title').blur();
}

$('#note-delete').addEventListener('click', async () => {
  if (!state.editorId) return;
  if (!confirm('删除这条笔记？两台设备上都会消失。')) return;
  const id = state.editorId;
  state.editorId = null;
  editingNote = null;
  $('#note-editor').classList.add('hidden');
  state.notes = state.notes.filter(n => n.id !== id);
  renderNotes();
  const { error } = await state.sb.from('notes').delete().eq('id', id);
  if (error) toast('删除失败：' + error.message);
});

['#note-title', '#note-body'].forEach(sel => {
  $(sel).addEventListener('input', () => {
    state.editorDirty = true;
    flashStatus('编辑中…');
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveNote, 900);
  });
});

async function saveNote() {
  if (!state.editorId) return;
  const id = state.editorId;
  const row = {
    title: $('#note-title').value,
    body: $('#note-body').value,
    updated_by: state.name,
    updated_at: new Date().toISOString()
  };
  state.editorDirty = false;
  flashStatus('保存中…');
  const { error } = await state.sb.from('notes').update(row).eq('id', id);
  if (error) { flashStatus('保存失败'); state.editorDirty = true; return; }
  const i = state.notes.findIndex(n => n.id === id);
  if (i >= 0) state.notes[i] = { ...state.notes[i], ...row };
  renderNotes();
  flashStatus('已保存');
}
function flashStatus(t) {
  const el = $('#note-status');
  el.textContent = t;
  el.style.opacity = 1;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.opacity = 0; }, 1600);
}

/* ───────── 设置 ───────── */
function openSettings() {
  $('#set-name').value = state.name || '';
  $('#set-fineprint').textContent = (localStorage.getItem(CFG) ? JSON.parse(localStorage.getItem(CFG)).url.replace(/^https:\/\//, '') : '');
  $('#sheet-settings').classList.remove('hidden');
}
$('#btn-settings').addEventListener('click', openSettings);
$('#set-close').addEventListener('click', async () => {
  const v = $('#set-name').value.trim();
  if (v && v !== state.name) {
    state.name = v;
    await state.sb.auth.updateUser({ data: { name: v, color: state.accent } });
    if (state.channel) state.channel.track({ name: v, at: Date.now() }).catch(() => { });
    renderChat(true);
  }
  $('#sheet-settings').classList.add('hidden');
});
$('#sheet-settings').addEventListener('click', e => { if (e.target.id === 'sheet-settings') e.currentTarget.classList.add('hidden'); });
$('#set-cfg').addEventListener('click', () => {
  $('#sheet-settings').classList.add('hidden');
  const c = loadCfg() || DEFAULT_CFG;
  $('#cfg-url').value = c.url;
  $('#cfg-key').value = c.key;
  show('screen-setup');
});
$('#set-logout').addEventListener('click', async () => {
  if (!confirm('退出登录？')) return;
  await state.sb.auth.signOut();
  location.reload();
});

/* ───────── 聊天背景 & 清空记录 ───────── */
const BG_KEY = 'link.bg';

function applyChatBg(url) {
  const v = $('#view-chat');
  if (url) {
    document.documentElement.style.setProperty('--chat-bg', 'url("' + url + '")');
    v.classList.add('has-bg');
    $('#set-bg-clear').classList.remove('hidden');
  } else {
    document.documentElement.style.removeProperty('--chat-bg');
    v.classList.remove('has-bg');
    $('#set-bg-clear').classList.add('hidden');
  }
}

function initChatBg() {
  let url = '';
  try { url = localStorage.getItem(BG_KEY) || ''; } catch (e) {}
  applyChatBg(url);
}

function shrinkImage(file, maxSide, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('读取失败'));
    fr.onload = () => { img.src = fr.result; };
    img.onerror = () => reject(new Error('图片无法解析'));
    img.onload = () => {
      const s = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    fr.readAsDataURL(file);
  });
}

$('#set-bg').addEventListener('click', () => $('#file-bg').click());
$('#file-bg').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  toast('处理中…');
  try {
    const url = await shrinkImage(f, 1400, 0.82);
    try {
      localStorage.setItem(BG_KEY, url);
    } catch (err) {
      toast('这张图太大，换一张小点的试试');
      return;
    }
    applyChatBg(url);
    toast('背景已更新');
  } catch (err) {
    toast('图片读取失败');
  }
});
$('#set-bg-clear').addEventListener('click', () => {
  try { localStorage.removeItem(BG_KEY); } catch (e) {}
  applyChatBg('');
  toast('已恢复默认背景');
});

$('#set-clear').addEventListener('click', async () => {
  if (!confirm('清空聊天记录？\n只会清掉你自己发出的消息，对方发的还在。清空后无法恢复。')) return;
  const { error } = await state.sb.from('messages').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  if (error) { toast('清空失败：' + error.message); return; }
  state.messages = [];
  renderChat(true);
  toast('聊天记录已清空');
});

initChatBg();

/* ───────── 图片查看 ───────── */
function openViewer(src) {
  $('#viewer-img').src = src;
  $('#viewer').classList.remove('hidden');
}
$('#viewer-close').addEventListener('click', () => $('#viewer').classList.add('hidden'));
$('#viewer').addEventListener('click', e => { if (e.target.id === 'viewer' || e.target.id === 'viewer-img') $('#viewer').classList.add('hidden'); });

/* ───────── 事件绑定 ───────── */
function bindUI() {
  $$('.tab').forEach(t => t.addEventListener('click', () => switchView(t.dataset.view)));
  // iOS 切后台会掐掉 WebSocket：回前台补拉一次并检查连接
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !state.user) return;
    if (state.channel) state.channel.track({ name: state.name, at: Date.now() }).catch(() => { });
    try {
      if (!state.channel || state.channel.state !== 'joined') {
        try { await state.sb.removeAllChannels(); } catch (e) { }
        subscribe();
      }
      await loadMessages(true);
    } catch (e) { console.warn('resume failed', e); }
  });
}

boot();
