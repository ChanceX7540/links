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
const PALETTE = ['#0a84ff', '#ff375f', '#ff9f0a', '#30d158', '#bf5af2', '#64d2ff', '#ff6482', '#5e5ce6'];

const state = {
  sb: null, user: null, name: '', accent: '#0a84ff',
  partner: null, partnerName: '对方', partnerAccent: 'hsl(285 70% 58%)',
  messages: [], todos: [], notes: [], locs: {},
  signed: {}, channel: null, map: null, markers: {}, gcj: true,
  watchId: null, sharing: false, lastLocPush: 0, lastLocPos: null,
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
const haversine = (a, b) => {
  const R = 6371, toR = x => x * Math.PI / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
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
    document.documentElement.style.setProperty('--app-h', (vv ? vv.height : window.innerHeight) + 'px');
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
  await Promise.all([loadMessages(), loadTodos(), loadNotes(), loadLocations()]);
  subscribe();
  if (!meta.name) {
    openSettings();
    setTimeout(() => $('#set-name').focus(), 350);
  }
}

function paintAccent(hex) {
  document.documentElement.style.setProperty('--accent', hex);
}

/* ───────── 数据加载 ───────── */
async function loadMessages() {
  const { data, error } = await state.sb.from('messages').select('*').order('created_at', { ascending: true }).limit(300);
  if (error) { toast('消息加载失败：' + error.message); return; }
  state.messages = data || [];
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
async function loadLocations() {
  const { data, error } = await state.sb.from('locations').select('*');
  if (error) return;
  state.locs = {};
  (data || []).forEach(l => { state.locs[l.user_id] = l; });
  syncPartner();
  renderMapCard();
  drawMarkers();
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

  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'locations' }, p => {
    if (p.eventType === 'DELETE') delete state.locs[p.old.user_id];
    else {
      state.locs[p.new.user_id] = p.new;
      if (p.new.user_id !== state.user.id) syncPartner(p.new.user_id);
    }
    renderMapCard();
    drawMarkers();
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
  const l = state.locs[id];
  if (t && t.author) state.partnerName = t.author;
  if (l && l.name) state.partnerName = l.name;
  renderMapCard();
}

/* ───────── 标签切换 ───────── */
const TITLES = { chat: '消息', todos: '清单', notes: '笔记', map: '地图' };
function switchView(v) {
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === v));
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'view-' + v));
  $('#tb-title').textContent = TITLES[v];
  $('#presence').classList.toggle('hidden', v !== 'chat' || !state.online);
  if (v === 'map') {
    setTimeout(() => {
      if (!state.map) initMap();
      state.map && state.map.invalidateSize();
      drawMarkers();
    }, 60);
  }
  if (v === 'chat') setTimeout(() => scrollChat(false), 60);
}

/* ───────── 聊天 ───────── */
function msgEl(m, prev) {
  const out = m.user_id === state.user.id;
  const wrap = document.createElement('div');
  wrap.className = 'msg ' + (out ? 'out' : 'in');
  wrap.dataset.id = m.id;

  const sameAsPrev = prev && prev.user_id === m.user_id && (new Date(m.created_at) - new Date(prev.created_at) < 5 * 60000);
  const av = document.createElement('div');
  av.className = 'av' + (sameAsPrev ? ' ghost' : '');
  av.style.background = out ? state.accent : state.partnerAccent;
  av.textContent = (out ? state.name : (m.author || state.partnerName || 'TA')).slice(0, 1);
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
      signUrl(m.file_path).then(u => { if (u) img.src = u; });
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
  t.textContent = hhmm(m.created_at);
  stack.appendChild(t);
  wrap.appendChild(stack);
  return wrap;
}

function textBubble(text, out) {
  const b = document.createElement('div');
  b.className = 'bubble';
  b.textContent = text;
  return b;
}

function renderChat(full) {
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
  if (full) scrollChat(false);
  else scrollChat(true);
}

function appendMessage(m) {
  const dk = dayKey(m.created_at);
  const list = $('#chat-list');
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

async function signUrl(path) {
  if (state.signed[path]) return state.signed[path];
  const { data, error } = await state.sb.storage.from('files').createSignedUrl(path, 60 * 60 * 24 * 7);
  if (error || !data) return null;
  state.signed[path] = data.signedUrl;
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
    body: text, created_at: new Date().toISOString()
  };
  state.messages.push(row);
  appendMessage(row);
  const { error } = await state.sb.from('messages').insert(row);
  if (error) { toast('发送失败：' + error.message); }
}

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
    state.messages.push(row);
    appendMessage(row);
    const { error } = await state.sb.from('messages').insert(row);
    if (error) throw error;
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

/* ───────── 地图 / 定位 ───────── */
/* ── 坐标系：GPS(WGS-84) → 高德瓦片(GCJ-02) ── */
const PI = Math.PI, AXIS = 6378245.0, EE = 0.00669342162296594323;
const outOfChina = (lng, lat) => !(lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55);
function tLat(x, y) {
  let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
  r += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3;
  r += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3;
  return r;
}
function tLng(x, y) {
  let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
  r += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3;
  r += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3;
  return r;
}
function wgs2gcj(lat, lng) {
  if (outOfChina(lng, lat)) return [lat, lng];
  let dLat = tLat(lng - 105, lat - 35), dLng = tLng(lng - 105, lat - 35);
  const radLat = lat / 180 * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180) / ((AXIS * (1 - EE)) / (magic * sqrtMagic) * PI);
  dLng = (dLng * 180) / (AXIS / sqrtMagic * Math.cos(radLat) * PI);
  return [lat + dLat, lng + dLng];
}
const ll = (lat, lng) => (state.gcj ? wgs2gcj(lat, lng) : [lat, lng]);

function initMap() {
  if (typeof L === 'undefined') return;
  state.map = L.map('map', { zoomControl: false, attributionControl: true }).setView([34.5, 108.9], 4);
  // 主瓦片：高德（国内可用）；失败时自动回退 OpenStreetMap（境外更合适）
  const providers = [
    {
      url: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
      opt: { subdomains: '1234', maxZoom: 18, attribution: '© 高德地图' },
      gcj: true
    },
    {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      opt: { maxZoom: 19, attribution: '© OpenStreetMap' },
      gcj: false
    }
  ];
  let i = 0, errs = 0;
  const add = () => {
    state.gcj = providers[i].gcj;
    const layer = L.tileLayer(providers[i].url, providers[i].opt).addTo(state.map);
    layer.on('tileerror', () => {
      if (++errs >= 4 && i < providers.length - 1) {
        errs = 0; i++;
        state.map.removeLayer(layer);
        add();
        drawMarkers();
      }
    });
    state.tileLayer = layer;
  };
  add();
}

function drawMarkers() {
  if (!state.map) return;
  Object.entries(state.locs).forEach(([id, l]) => {
    if (typeof l.lat !== 'number' || typeof l.lng !== 'number') return;
    const pos = ll(l.lat, l.lng);
    const isMe = id === state.user.id;
    const color = isMe ? state.accent : state.partnerAccent;
    const label = isMe ? '我' : (l.name || 'TA').slice(0, 1);
    const icon = L.divIcon({
      className: 'pin-wrap',
      html: `<div class="pin" style="background:${color}">${esc(label)}</div>`,
      iconSize: [34, 34], iconAnchor: [17, 17]
    });
    if (state.markers[id]) state.markers[id].setLatLng(pos).setIcon(icon);
    else state.markers[id] = L.marker(pos, { icon }).addTo(state.map);
  });
  const pts = Object.values(state.locs)
    .filter(l => typeof l.lat === 'number' && typeof l.lng === 'number')
    .map(l => ll(l.lat, l.lng));
  if (pts.length === 1) state.map.setView(pts[0], Math.max(state.map.getZoom(), 14));
  if (pts.length > 1) state.map.fitBounds(pts, { padding: [70, 70], maxZoom: 15 });
}

function renderMapCard() {
  const me = state.locs[state.user.id];
  const otherId = state.partner && state.partner !== state.user.id ? state.partner : Object.keys(state.locs).find(k => k !== state.user.id);
  const other = otherId ? state.locs[otherId] : null;

  $('#loc-me .loc-time').textContent = me ? '更新于 ' + ago(me.updated_at) : '位置未共享';
  $('#loc-other .loc-name').textContent = other && other.name ? other.name : state.partnerName;
  $('#loc-other .loc-time').textContent = other ? '更新于 ' + ago(other.updated_at) : '位置未共享';
  $('#loc-me .dot').style.background = state.accent;
  $('#loc-other .dot').style.background = state.partnerAccent;

  if (me && other) {
    const d = haversine(me, other);
    $('#loc-dist').textContent = d < 1 ? '两人相距 ' + Math.round(d * 1000) + ' 米' : '两人相距 ' + d.toFixed(1) + ' 公里';
  } else {
    $('#loc-dist').textContent = '';
  }
  $('#share-switch').checked = state.sharing;
}

$('#share-switch').addEventListener('change', e => {
  if (e.target.checked) startSharing(); else stopSharing();
});

function startSharing() {
  if (!navigator.geolocation) { toast('这台设备不支持定位'); e_uncheck(); return; }
  if (state.watchId !== null) return;
  state.sharing = true;
  state.watchId = navigator.geolocation.watchPosition(
    pos => pushLocation(pos),
    err => {
      state.sharing = false;
      $('#share-switch').checked = false;
      if (state.watchId !== null) { navigator.geolocation.clearWatch(state.watchId); state.watchId = null; }
      toast(err.code === 1 ? '定位权限被拒绝，请在系统设置里允许' : '定位失败：' + err.message, 3200);
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
  );
  renderMapCard();
}
function e_uncheck() { $('#share-switch').checked = false; }

async function stopSharing() {
  state.sharing = false;
  if (state.watchId !== null) { navigator.geolocation.clearWatch(state.watchId); state.watchId = null; }
  delete state.locs[state.user.id];
  if (state.markers[state.user.id]) { state.map && state.map.removeLayer(state.markers[state.user.id]); delete state.markers[state.user.id]; }
  renderMapCard();
  await state.sb.from('locations').delete().eq('user_id', state.user.id);
}

async function pushLocation(pos) {
  const { latitude: lat, longitude: lng, accuracy } = pos.coords;
  const now = Date.now();
  const prev = state.lastLocPos;
  const moved = prev ? haversine({ lat: prev.lat, lng: prev.lng }, { lat, lng }) * 1000 : 1e9;
  if (now - state.lastLocPush < 8000 && moved < 25) return;
  state.lastLocPush = now;
  state.lastLocPos = { lat, lng };

  const row = { user_id: state.user.id, name: state.name, lat, lng, accuracy, updated_at: new Date().toISOString() };
  state.locs[state.user.id] = row;
  renderMapCard();
  drawMarkers();
  const { error } = await state.sb.from('locations').upsert(row, { onConflict: 'user_id' });
  if (error) console.warn(error.message);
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
    if (state.locs[state.user.id]) pushLocation({ coords: { latitude: state.locs[state.user.id].lat, longitude: state.locs[state.user.id].lng, accuracy: 0 } });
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
  // 每分钟刷新「x 分钟前」
  setInterval(() => { if ($('#view-map').classList.contains('active')) renderMapCard(); }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.channel) state.channel.track({ name: state.name, at: Date.now() }).catch(() => { });
  });
}

boot();
