const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  user: null,
  cameras: [],
  ships: [],
  events: [],
  page: 'dashboard',
  faceStream: null,
  registerToken: null,
};

const pages = {
  dashboard: ['Ringkasan', 'Ringkasan kondisi pemantauan keselamatan'],
  live: ['Pantauan Langsung', 'Pemantauan CCTV dan status kamera'],
  apd: ['Laporan APD', 'Rekap kejadian kepatuhan alat pelindung diri'],
  ship: ['Laporan Kapal', 'Rekap aktivitas dan deteksi kapal'],
  health: ['Pemeriksaan Kesehatan Harian', 'Pencatatan kondisi awak kapal sebelum aktivitas'],
};

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3200);
}

async function api(url, opt = {}) {
  const r = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) },
    ...opt,
  });
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) throw new Error(data.error || data.detail || `HTTP ${r.status}`);
  return data;
}

function esc(v) {
  return String(v ?? '').replace(/[&<>'"]/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[c]));
}

function navIcon(name) {
  const icons = {
    dashboard: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    cameraKpi: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="12.5" height="11" rx="2.2"/><circle cx="9.25" cy="12" r="2.5"/><path d="M15.5 10.2 21 7.4v9.2l-5.5-2.8z"/></svg>',
    live: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>',
    apd: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16v-4a7 7 0 0 1 14 0v4"/><path d="M3 16h18v4H3z"/><path d="M9 8V5.5M15 8V5.5"/></svg>',
    ship: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h16l-2.4 4H6.4L4 14z"/><path d="M8 14V9h8v5M10 9V5h4v4"/><path d="M3 20c1.5.8 3 .8 4.5 0 1.5.8 3 .8 4.5 0 1.5.8 3 .8 4.5 0 1.5.8 3 .8 4.5 0"/></svg>',
    shipEvent: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h16l-2.4 4H6.4L4 14z"/><path d="M8 14V9h8v5M10 9V5h4v4"/><path d="M3 20c1.5.8 3 .8 4.5 0 1.5.8 3 .8 4.5 0 1.5.8 3 .8 4.5 0 1.5.8 3 .8 4.5 0"/><circle cx="19" cy="5" r="2"/></svg>',
    health: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.4 5.4 0 0 0-7.6 0L12 5.8l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 21l8.8-8.8a5.4 5.4 0 0 0 0-7.6z"/><path d="M7.5 12h2l1.1-2.2 2 4.5 1.2-2.3h2.7"/></svg>',
    logout: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5"/><path d="M14 8l4 4-4 4"/><path d="M18 12H9"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5"/><path d="M19 12a7 7 0 1 1-2.1-5"/></svg>',
    trend: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5"/><path d="M4 19h16"/><path d="M7 15l4-4 3 3 5-6"/></svg>',
    activity: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l3 3v15H6z"/><path d="M15 3v4h4"/><path d="M9 11h6M9 15h6M9 19h4"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>'
  };
  return `<span class="icon icon-${name}">${icons[name] || ''}</span>`;
}

function brand(compact = false) {
  return `<div class="brand ${compact ? 'brand-compact' : ''}">
    <div class="brand-mark" aria-hidden="true">
      <img src="/assets/swatch-logo.png?v=6.6.5.20260925" alt="" />
    </div>
    <div class="brand-copy">
      <div class="brand-title">S-Watch</div>
      <div class="brand-sub">Pemantauan Keselamatan</div>
    </div>
  </div>`;
}

function authLayout(inner, opts = {}) {
  return `<div class="auth-shell">
    <section class="auth-visual">
      <div class="auth-visual-overlay"></div>
      <div class="visual-top">${brand()}</div>
      <div class="auth-photo-note">
        <span class="region-label">HSSE • REGION III</span>
        <h1>Pemantauan Keselamatan</h1>
        <p>Pemantauan CCTV, kepatuhan APD, aktivitas kapal, dan pemeriksaan kesehatan harian.</p>
      </div>
      <div class="visual-foot">Health, Safety, Security &amp; Environment</div>
    </section>

    <section class="auth-panel">
      <div class="auth-wrap">
        <div class="auth-mobile-brand">${brand(true)}</div>
        <div class="auth-card">${inner}</div>
        <div class="auth-footer">S-Watch • HSSE Region III</div>
      </div>
    </section>
  </div>`;
}

function renderLogin() {
  document.body.classList.add('auth');
  $('#app').innerHTML = authLayout(`
    <div class="auth-heading">
      <h2>Selamat datang</h2>
      <p>Silakan masuk ke sistem monitoring HSSE.</p>
    </div>

    <form id="loginForm" class="auth-form">
      <div class="field">
        <label for="username">Username</label>
        <input id="username" autocomplete="username" required placeholder="Masukkan username" />
      </div>
      <div class="field">
        <label for="password">Password</label>
        <div class="input-action-wrap">
          <input id="password" type="password" autocomplete="current-password" required placeholder="Masukkan password" />
          <button type="button" class="input-action" id="togglePassword" aria-label="Tampilkan password">Lihat</button>
        </div>
      </div>

      <button class="btn btn-primary btn-block btn-login">Masuk</button>
      <button type="button" class="btn btn-outline btn-block" id="faceQuick">
        <span class="face-symbol">◎</span> Login dengan Face ID
      </button>
    </form>

    <div class="auth-divider"><span></span><em>atau</em><span></span></div>
    <div class="auth-switch">Belum memiliki akun? <button class="text-link" id="goRegister">Daftar / Aktivasi</button></div>
  `);

  $('#goRegister').onclick = renderRegister;
  $('#loginForm').onsubmit = loginCredential;
  $('#faceQuick').onclick = () => toast('Masukkan username dan password terlebih dahulu untuk verifikasi Face ID.');
  $('#togglePassword').onclick = () => {
    const input = $('#password');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    $('#togglePassword').textContent = show ? 'Tutup' : 'Lihat';
  };
}

async function loginCredential(e) {
  e.preventDefault();
  const username = $('#username').value.trim();
  const password = $('#password').value;
  try {
    const d = await api('/api/login/check-credentials/', {
      method: 'POST', body: JSON.stringify({ username, password })
    });
    if (d.direct_dashboard) return enterApp();
    if (d.requires_verification) renderFaceLogin(username, password, d.requires_face_id !== false);
    else await enterApp();
  } catch (err) { toast(err.message); }
}

function renderFaceLogin(username, password, requiresFace = true) {
  $('#app').innerHTML = authLayout(`
    <div class="auth-heading">
      <h2>Verifikasi Identitas</h2>
      <p>${requiresFace ? 'Lengkapi data dan lakukan pemindaian wajah.' : 'Lengkapi data identitas untuk melanjutkan.'}</p>
    </div>

    <div class="identity-summary"><span>Akun</span><strong>${esc(username)}</strong></div>

    <div class="field"><label>Nama lengkap</label><input id="fullName" placeholder="Sesuai data pendaftaran" /></div>
    <div class="field"><label>Email</label><input id="email" type="email" placeholder="user@example.invalid" /></div>

    ${requiresFace ? `
      <div class="face-panel">
        <div class="camera-box">
          <video id="faceVideo" autoplay playsinline muted></video>
          <canvas id="faceCanvas" class="hidden"></canvas>
          <div class="camera-placeholder">Kamera Face ID</div>
        </div>
        <div class="camera-actions">
          <button class="btn btn-outline" id="openCam">Aktifkan Kamera</button>
          <button class="btn btn-primary" id="verifyFace">Verifikasi &amp; Masuk</button>
        </div>
      </div>` : `
      <button class="btn btn-primary btn-block" id="verifyFace">Masuk</button>`}

    <button class="back-link" id="backLogin">← Kembali ke login</button>
  `, { label: 'IDENTITY VERIFICATION' });

  $('#backLogin').onclick = () => { stopCamera(); renderLogin(); };
  if (requiresFace) $('#openCam').onclick = startCamera;
  $('#verifyFace').onclick = async () => {
    let face_image = '';
    if (requiresFace) {
      face_image = captureFace();
      if (!face_image) return toast('Aktifkan kamera terlebih dahulu.');
    }
    try {
      await api('/api/auth/face/verify/', {
        method: 'POST',
        body: JSON.stringify({
          username, password,
          full_name: $('#fullName').value.trim(),
          email: $('#email').value.trim(),
          face_image,
        }),
      });
      stopCamera();
      await enterApp();
    } catch (err) { toast(err.message); }
  };
}

async function startCamera() {
  try {
    stopCamera();
    state.faceStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    const v = $('#faceVideo');
    v.srcObject = state.faceStream;
    await v.play();
    $('.camera-placeholder')?.classList.add('hidden');
  } catch (e) { toast('Kamera tidak dapat diakses: ' + e.message); }
}

function stopCamera() {
  if (state.faceStream) {
    state.faceStream.getTracks().forEach(t => t.stop());
    state.faceStream = null;
  }
}

function captureFace() {
  const v = $('#faceVideo');
  if (!v || !v.videoWidth) return '';
  const c = $('#faceCanvas');
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  return c.toDataURL('image/jpeg', .88);
}

function renderRegister() {
  stopCamera();
  $('#app').innerHTML = authLayout(`
    <div class="auth-heading">
      <h2>Aktivasi Akses</h2>
      <p>Lengkapi identitas dan Face ID untuk mengaktifkan akun.</p>
    </div>

    <div class="info-strip">
      <strong>Telegram sementara dinonaktifkan.</strong>
      <span>Email dan Face ID tetap digunakan pada proses aktivasi.</span>
    </div>

    <form id="regForm" class="auth-form register-form">
      <div class="field-row">
        <div class="field"><label>Username dari admin</label><input id="rUser" required /></div>
        <div class="field"><label>Password dari admin</label><input id="rPass" type="password" required /></div>
      </div>
      <div class="field"><label>Nama lengkap</label><input id="rName" required /></div>
      <div class="field"><label>Email</label><input id="rEmail" type="email" required /></div>

      <div class="face-panel compact">
        <div class="camera-box">
          <video id="faceVideo" autoplay playsinline muted></video>
          <canvas id="faceCanvas" class="hidden"></canvas>
          <div class="camera-placeholder">Face ID belum aktif</div>
        </div>
        <button type="button" class="btn btn-outline btn-block" id="openCam">Aktifkan Kamera Face ID</button>
      </div>

      <button class="btn btn-primary btn-block">Kirim Aktivasi</button>
    </form>

    <button class="back-link" id="backLogin">← Kembali ke login</button>
  `, { label: 'ACCOUNT ACTIVATION' });

  $('#openCam').onclick = startCamera;
  $('#backLogin').onclick = () => { stopCamera(); renderLogin(); };
  $('#regForm').onsubmit = registerSubmit;
}

async function registerSubmit(e) {
  e.preventDefault();
  const face_image = captureFace();
  if (!face_image) return toast('Aktifkan kamera Face ID terlebih dahulu.');

  const payload = {
    username: $('#rUser').value.trim(),
    password: $('#rPass').value,
    full_name: $('#rName').value.trim(),
    email: $('#rEmail').value.trim(),
    face_image,
  };

  try {
    await api('/api/register/check-credentials/', {
      method: 'POST', body: JSON.stringify({ username: payload.username, password: payload.password })
    });
    const d = await api('/api/register/request-approval/', {
      method: 'POST', body: JSON.stringify(payload)
    });
    state.registerToken = d.token;
    stopCamera();
    renderRegisterPending(d);
  } catch (err) { toast(err.message); }
}

function renderRegisterPending(d) {
  $('#app').innerHTML = authLayout(`
    <div class="auth-heading">
      <h2>Aktivasi Terkirim</h2>
      <p>Data akun dan Face ID telah diterima oleh sistem.</p>
    </div>

    <div class="approval-status">
      <div>
        <span>Status Aktivasi</span>
        <strong>${esc(d.status || 'pending')}</strong>
      </div>
      <div class="status-indicator"></div>
    </div>

    <div class="info-strip neutral">
      <strong>Menunggu persetujuan.</strong>
      <span>Telegram sementara OFF; status masih dapat diperiksa dari sistem.</span>
    </div>

    <div class="auth-actions two">
      <button class="btn btn-outline" id="checkStatus">Cek Status</button>
      <button class="btn btn-primary" id="toLogin">Kembali ke Login</button>
    </div>
  `, { label: 'ACCOUNT ACTIVATION' });

  $('#toLogin').onclick = renderLogin;
  $('#checkStatus').onclick = async () => {
    try {
      const s = await api('/api/register/status/?token=' + encodeURIComponent(state.registerToken));
      toast('Status aktivasi: ' + s.status);
    } catch (e) { toast(e.message); }
  };
}

async function enterApp() {
  sessionStorage.setItem('swatch_ui_authenticated', '1');
  document.body.classList.remove('auth');
  try { state.user = await api('/api/auth/me/'); }
  catch { state.user = { username: 'user' }; }
  renderShell();
  await loadDashboard();
}

function username() {
  return state.user?.username || state.user?.user?.username || 'S-Watch User';
}

function renderShell() {
  const nav = [
    ['dashboard', 'dashboard', 'Ringkasan'],
    ['live', 'live', 'Pantauan Langsung'],
    ['apd', 'apd', 'Laporan APD'],
    ['ship', 'ship', 'Laporan Kapal'],
    ['health', 'health', 'Kesehatan Harian'],
  ];

  const initials = username().slice(0, 2).toUpperCase();
  const [title, subtitle] = pages[state.page];

  $('#app').innerHTML = `<div class="app-shell">
    <aside class="sidebar">
      <div class="sidebar-head">${brand()}</div>
      <div class="sidebar-section-label">MENU UTAMA</div>
      <nav class="nav">
        ${nav.map(([p, i, l]) => `<button data-page="${p}" class="${p === state.page ? 'active' : ''}">${navIcon(i)}<span class="nav-label">${l}</span></button>`).join('')}
      </nav>

      <div class="sidebar-bottom">
        <div class="side-system"><span class="side-system-dot"></span><span><strong>Sistem Aktif</strong><small>Semua layanan berjalan normal</small></span></div>
        <button id="logout" class="logout-btn">${navIcon('logout')}<span>Keluar</span></button>
        <div class="sidebar-version">S-Watch v6.6</div>
      </div>
    </aside>

    <main class="main">
      <header class="topbar">
        <div class="page-heading">
          <span class="top-kicker">S-WATCH PEMANTAUAN KESELAMATAN</span>
          <h1 id="pageTitle">${title}</h1>
          <p id="pageSubtitle">${subtitle}</p>
        </div>
        <div class="top-actions">
          <div class="system-clock">
            <span id="clockDate"></span>
            <strong id="clockTime"></strong>
            <small>WIB (Indonesia Barat)</small>
          </div>
          <button class="notification-btn" id="notificationBtn" type="button" aria-label="Notifikasi">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
            <i></i>
          </button>
          <div class="top-user">
            <div class="top-user-avatar">${esc(initials)}</div>
            <div><strong>${esc(username())}</strong><span>Pengguna</span></div>
          </div>
        </div>
      </header>
      <div class="content" id="content"></div>
    </main>
  </div>`;

  $$('[data-page]').forEach(b => b.onclick = () => navigate(b.dataset.page));
  $('#logout').onclick = logout;
  $('#notificationBtn').onclick = () => toast('Tidak ada notifikasi baru.');
  updateClock();
  clearInterval(window.__swatchClock);
  window.__swatchClock = setInterval(updateClock, 1000);
}

function updateClock() {
  const d = new Date();
  const date = $('#clockDate');
  const time = $('#clockTime');
  const dateText = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta'
  }).format(d);
  const timeText = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Jakarta'
  }).format(d).replaceAll('.', ':');
  if (date) date.textContent = dateText.charAt(0).toUpperCase() + dateText.slice(1);
  if (time) time.textContent = timeText;
}

async function logout() {
  try { await api('/api/auth/logout/', { method: 'POST', body: '{}' }); } catch {}
  sessionStorage.removeItem('swatch_ui_authenticated');
  clearInterval(window.__swatchClock);
  window.location.replace('/login/');
}

function navigate(p) {
  state.page = p;
  $$('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === p));
  const [title, subtitle] = pages[p];
  $('#pageTitle').textContent = title;
  $('#pageSubtitle').textContent = subtitle;
  if (p === 'dashboard') loadDashboard();
  if (p === 'live') loadLive();
  if (p === 'apd') loadReport('apd');
  if (p === 'ship') loadReport('kapal');
  if (p === 'health') loadHealth();
}

function normalizeList(v, ...keys) {
  if (Array.isArray(v)) return v;
  for (const k of keys) if (Array.isArray(v?.[k])) return v[k];
  return [];
}

function isShip(e) {
  const s = JSON.stringify(e).toLowerCase();
  return s.includes('kapal') || s.includes('ship') || s.includes('vessel');
}
function isApd(e) { return !isShip(e); }
function val(o, ...ks) { for (const k of ks) if (o && o[k] != null && o[k] !== '') return o[k]; return '-'; }
function formatConf(v) { const n = Number(v); if (!Number.isFinite(n)) return v; return (n <= 1 ? n * 100 : n).toLocaleString('id-ID', {minimumFractionDigits:1, maximumFractionDigits:1}) + '%'; }

function statusChip(text, type = 'ok') {
  return `<span class="status-chip ${type}"><i></i>${text}</span>`;
}

function metricCard(iconName, label, value, note, tone = 'ocean') {
  return `<article class="metric-card tone-${tone}">
    <span class="metric-icon">${navIcon(iconName)}</span>
    <div class="metric-copy">
      <div class="metric-label">${label}</div>
      <div class="metric-value">${value}</div>
      <div class="metric-note">${note}</div>
    </div>
    <span class="metric-chevron" aria-hidden="true">›</span>
  </article>`;
}

function greetingText() {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function iconSvg(type) {
  const icons = {
    api: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M8 7h.01M8 17h.01M12 7h5M12 17h5"/></svg>',
    db: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v6c0 1.7 3.1 3 7 3s7-1.3 7-3V5"/><path d="M5 11v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
    storage: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M7 9h10M8 15h.01M12 15h4"/></svg>',
    cctv: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>',
    apd: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16v-4a7 7 0 0 1 14 0v4"/><path d="M3 16h18v4H3z"/><path d="M9 8V5.5M15 8V5.5"/></svg>'
  };
  return `<span class="sys-icon sys-icon-${type}">${icons[type] || ''}</span>`;
}

function lastSevenDays() {
  const out = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    out.push({
      key,
      label: d.toLocaleDateString('id-ID', { day:'2-digit', month:'short' }).replace('.', '')
    });
  }
  return out;
}

function eventDateKey(e) {
  const raw = val(e, 'detected_at', 'timestamp', 'created_at');
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function renderTrendChart(events) {
  const days = lastSevenDays();
  const apd = days.map(d => events.filter(e => eventDateKey(e) === d.key && isApd(e)).length);
  const ship = days.map(d => events.filter(e => eventDateKey(e) === d.key && isShip(e)).length);
  const maxVal = Math.max(5, ...apd, ...ship);
  const chartMax = Math.ceil(maxVal / 5) * 5;
  const left = 48, right = 760, top = 18, bottom = 204;
  const w = right - left, h = bottom - top;
  const x = i => left + (w * i / 6);
  const y = v => bottom - (Math.min(v, chartMax) / chartMax) * h;
  const poly = vals => vals.map((v,i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = vals => `${left},${bottom} ${poly(vals)} ${right},${bottom}`;
  const grid = Array.from({length:5},(_,i) => {
    const val = chartMax - (chartMax * i / 4);
    const gy = top + (h * i / 4);
    return `<line x1="${left}" y1="${gy}" x2="${right}" y2="${gy}" class="chart-grid-line"/><text x="10" y="${gy+4}" class="chart-y-label">${Math.round(val)}</text>`;
  }).join('');
  const labels = days.map((d,i) => `<text x="${x(i)}" y="230" text-anchor="middle" class="chart-x-label">${d.label}</text>`).join('');
  const apdDots = apd.map((v,i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.4" class="chart-dot apd-dot"/>`).join('');
  const shipDots = ship.map((v,i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.4" class="chart-dot ship-dot"/>`).join('');
  return `<svg class="trend-chart" viewBox="0 0 780 240" role="img" aria-label="Tren aktivitas tujuh hari terakhir">
    ${grid}
    <polygon points="${area(apd)}" class="chart-area chart-area-apd"/>
    <polygon points="${area(ship)}" class="chart-area chart-area-ship"/>
    <polyline points="${poly(apd)}" class="chart-line chart-line-apd"/>
    <polyline points="${poly(ship)}" class="chart-line chart-line-ship"/>
    ${apdDots}${shipDots}${labels}
  </svg>`;
}

function systemRow(type, title, note, status, tone='ok') {
  return `<div class="system-row">
    <div class="system-row-main">${iconSvg(type)}<div><strong>${title}</strong><span>${note}</span></div></div>
    <span class="system-badge ${tone}"><i></i>${status}</span>
  </div>`;
}

function cameraTable(cameras) {
  if (!cameras.length) return `<div class="table-empty">
    <div class="table-empty-icon">${navIcon('live')}</div>
    <strong>Belum ada kamera terdaftar</strong>
    <span>Tambahkan kamera pada konfigurasi sistem untuk menampilkan status.</span>
    <button class="btn btn-primary btn-small" id="addCameraBtn">+ Tambah Kamera</button>
  </div>`;
  return `<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>No</th><th>Nama Kamera</th><th>Lokasi</th><th>Status</th><th>Terakhir Terhubung</th><th>Aksi</th></tr></thead><tbody>${(cameras.some(x=>x.capstone_registered) ? cameras : cameras.slice(0,6)).map((cam,i) => {
    const st = String(val(cam,'status','runtime_status')).toLowerCase();
    const online = st !== 'offline';
    return `<tr><td>${i+1}</td><td><strong>${esc(cameraName(cam))}</strong></td><td>${esc(val(cam,'location','area','ship_name'))}</td><td>${cam.capstone_registered ? statusChip('Terdaftar','neutral') : statusChip(online ? 'Terhubung':'Terputus', online ? 'ok':'danger')}</td><td>${esc(shortDate(val(cam,'last_online','updated_at','last_seen')))}</td><td><button class="table-link" data-camera-id="${esc(cameraId(cam))}">Lihat</button></td></tr>`;
  }).join('')}</tbody></table></div>`;
}

function activityTable(rows) {
  if (!rows.length) return `<div class="table-empty">
    <div class="table-empty-icon">${navIcon('activity')}</div>
    <strong>Belum ada aktivitas hari ini</strong>
    <span>Event terbaru akan ditampilkan secara otomatis.</span>
  </div>`;
  return `<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Waktu</th><th>Jenis</th><th>Deskripsi</th><th>Sumber</th><th>Status</th></tr></thead><tbody>${rows.slice(0,7).map(e => {
    const ship = isShip(e);
    return `<tr><td>${esc(shortDate(val(e,'detected_at','timestamp','created_at')))}</td><td><span class="event-kind ${ship?'ship':'apd'}">${ship?'Kapal':'APD'}</span></td><td><strong>${esc(val(e,'label','class_name','detection_class','object_name'))}</strong></td><td>${esc(val(e,'camera_name','camera','camera_id'))}</td><td>${statusChip('Tercatat','neutral')}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

async function loadDashboard() {
  const c = $('#content');
  c.innerHTML = `
    <div class="metric-grid" id="metricGrid">
      ${metricCard('cameraKpi', 'Kamera Terdaftar', '…', 'Perangkat CCTV pada sistem', 'ocean')}
      ${metricCard('ship', 'Kapal / Area', '…', 'Area pemantauan terdaftar', 'teal')}
      ${metricCard('apd', 'Kejadian APD', '…', 'Deteksi yang tercatat', 'sand')}
      ${metricCard('shipEvent', 'Kejadian Kapal', '…', 'Aktivitas yang tercatat', 'violet')}
    </div>

    <div class="dashboard-primary-grid">
      <section class="dashboard-card trend-card">
        <div class="dash-card-head">
          <div class="dash-card-title"><span class="dash-title-icon">${navIcon('trend')}</span><div><h3>Tren Aktivitas Harian</h3><p>Jumlah event APD dan event kapal dalam 7 hari terakhir</p></div></div>
          <div class="trend-actions"><div class="chart-legend"><span><i class="legend-apd"></i>Kejadian APD</span><span><i class="legend-ship"></i>Kejadian Kapal</span></div><button class="range-btn" type="button">7 Hari Terakhir⌄</button></div>
        </div>
        <div class="trend-chart-box" id="trendChart"><div class="loading-line"></div></div>
      </section>

      <section class="dashboard-card system-card">
        <div class="dash-card-head compact">
          <div class="dash-card-title"><span class="dash-title-icon">${navIcon('refresh')}</span><div><h3>Status Sistem</h3></div></div>
          <button class="btn btn-small btn-outline" type="button" id="refreshSystem">Lihat Detail</button>
        </div>
        <div class="system-list" id="systemList"><div class="loading-line"></div><div class="loading-line short"></div></div>
      </section>
    </div>

    <div class="dashboard-secondary-grid">
      <section class="dashboard-card table-card">
        <div class="dash-card-head compact">
          <div class="dash-card-title"><span class="dash-title-icon">${navIcon('live')}</span><div><h3>Status Kamera</h3></div></div>
          <button class="btn btn-small btn-outline" id="openLive">Buka Pantauan Langsung⌄</button>
        </div>
        <div id="cameraStatus" class="dashboard-table-area"><div class="loading-line"></div></div>
      </section>

      <section class="dashboard-card table-card">
        <div class="dash-card-head compact">
          <div class="dash-card-title"><span class="dash-title-icon">${navIcon('activity')}</span><div><h3>Aktivitas Terbaru</h3></div></div>
          <button class="btn btn-small btn-outline" id="openReport">Lihat Semua⌄</button>
        </div>
        <div id="recent" class="dashboard-table-area"><div class="loading-line"></div></div>
      </section>
    </div>`;

  $('#openLive').onclick = () => navigate('live');
  $('#openReport').onclick = () => navigate('apd');
  $('#refreshSystem').onclick = () => loadDashboard();

  const [cams, ships, events, health] = await Promise.allSettled([
    api('/api/capstone-live-cameras/'), api('/api/ships/'), api('/api/events/?limit=500'), api('/api/health/')
  ]);
  state.cameras = normalizeList(cams.value, 'cameras', 'results');
  state.ships = normalizeList(ships.value, 'ships', 'results');
  state.events = normalizeList(events.value, 'events', 'results');
  /* CAPSTONE_DASHBOARD_2KAPAL */
  const capstoneDashboard = cams.status === 'fulfilled' && cams.value?.capstone_live === true;
  let capstoneReportsOK = false;
  if (capstoneDashboard) {
    state.cameras = state.cameras.map(x => ({...x, capstone_registered:true}));
    state.ships = [...new Map(state.cameras.map(x => [x.ship_id,{id:x.ship_id,name:x.ship_name}])).values()];
    // Actual live ship reports only; video test runs are not operational events.
    const cameraIds = new Set(state.cameras.map(x => Number(x.id)));
    const apdRows = state.events.filter(e => String(e.event_type || e.type || '').toLowerCase() === 'apd' && cameraIds.has(Number(e.camera_id || e.camera?.id || e.camera)));
    // Avoid legacy event classification using the word 'kapal' in an APD location.
    state.events = apdRows.map(e => ({event_type:'apd',timestamp:e.detected_at || e.timestamp || e.created_at,camera_name:e.camera_name || e.camera_id,label:e.label || e.class_name || 'APD'}));
    try {
      const d = await api('/api/capstone-kapal/');
      const permitted = new Set(state.ships.map(x=>x.name.toLowerCase()));
      const shipRows = normalizeList(d,'events','results').filter(e=>e.mode==='CCTV langsung - sampel' && (permitted.has(String(e.camera_location || '').toLowerCase()) || (String(e.camera_location || '')==='Kapal Penelitian' && permitted.has('patra tunda 3153'))));
      state.events.push(...shipRows.map(e=>({event_type:'kapal',timestamp:e.timestamp,camera_name:(e.camera_location==='Kapal Penelitian'?'Patra Tunda 3153':e.camera_location)+' / '+e.camera_name,label:e.activity || 'Deteksi kapal'})));
      capstoneReportsOK = true;
    } catch (_) { capstoneReportsOK = false; }
    state.events.sort((a,b)=>new Date(b.timestamp)-new Date(a.timestamp));
  }
  const apd = state.events.filter(isApd);
  const kapal = state.events.filter(isShip);

  $('#metricGrid').innerHTML = [
    metricCard('cameraKpi', 'Kamera Terdaftar', state.cameras.length, 'Perangkat CCTV pada sistem', 'ocean'),
    metricCard('ship', 'Kapal / Area', state.ships.length, 'Area pemantauan terdaftar', 'teal'),
    metricCard('apd', 'Kejadian APD', apd.length, 'Deteksi yang tercatat', 'sand'),
    metricCard('shipEvent', 'Kejadian Kapal', (capstoneDashboard && !capstoneReportsOK ? 'Tidak tersedia' : kapal.length), 'Aktivitas yang tercatat', 'violet'),
  ].join('');

  $('#trendChart').innerHTML = renderTrendChart(state.events);
  $('#cameraStatus').innerHTML = cameraTable(state.cameras);
  $('#recent').innerHTML = activityTable(state.events);

  const apiOnline = health.status === 'fulfilled' && health.value?.ok !== false;
  const dbOnline = events.status === 'fulfilled';
  const storageOnline = apiOnline;
  const cctvReady = state.cameras.length > 0;
  const apdReady = apd.length > 0;
  $('#systemList').innerHTML = [
    systemRow('api','Layanan API', apiOnline ? 'Layanan berjalan normal':'Tidak dapat diakses', apiOnline ? 'Terhubung':'Gangguan', apiOnline ? 'ok':'danger'),
    systemRow('db','Basis Data', dbOnline ? 'Koneksi data tersedia':'Layanan data tidak tersedia', dbOnline ? 'Terhubung':'Gangguan', dbOnline ? 'ok':'danger'),
    systemRow('storage','Penyimpanan', storageOnline ? 'Layanan tersedia':'Status belum tersedia', storageOnline ? 'Terhubung':'Periksa', storageOnline ? 'ok':'warn'),
    systemRow('cctv','Integrasi CCTV', cctvReady ? `${state.cameras.length} kamera terdaftar`:'Tidak ada kamera aktif', cctvReady ? (capstoneDashboard ? 'Terdaftar' : 'Aktif'):'Belum ada kamera', cctvReady ? 'ok':'warn'),
    systemRow('apd','Integrasi APD', apdReady ? `${apd.length} event tercatat`:'Menunggu sumber data', apdReady ? 'Aktif':(capstoneDashboard ? 'Menunggu integrasi' : 'Menunggu data'), apdReady ? 'ok':'warn'),
  ].join('');

  $('#addCameraBtn')?.addEventListener('click', () => navigate('live'));
  $$('[data-camera-id]').forEach(btn => btn.onclick = () => navigate('live'));
}

function cameraName(cam) { return val(cam, 'name', 'camera_name', 'label'); }
function cameraId(cam) { return val(cam, 'id', 'camera_id'); }

function renderCameraStatus() {
  const box = $('#cameraStatus');
  if (box) box.innerHTML = cameraTable(state.cameras);
}

function recentActivity(rows) {
  return activityTable(rows);
}

function shortDate(v) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v || '-';
  return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replaceAll('.', ':');
}

function eventTable(rows) {
  if (!rows.length) return `<div class="empty-state"><div class="empty-symbol">—</div><strong>Belum ada data kejadian</strong><span>Data deteksi akan muncul di sini ketika sistem mencatat aktivitas.</span></div>`;
  return `<div class="table-wrap"><table class="table"><thead><tr><th>Waktu</th><th>Kamera</th><th>Deteksi</th><th>Tingkat Keyakinan</th><th>Status</th></tr></thead><tbody>${rows.map(e => `<tr>
    <td>${esc(shortDate(val(e, 'detected_at', 'timestamp', 'created_at')))}</td>
    <td>${esc(val(e, 'camera_name', 'camera', 'camera_id'))}</td>
    <td><strong>${esc(val(e, 'label', 'class_name', 'detection_class', 'object_name'))}</strong></td>
    <td>${esc(formatConf(val(e, 'confidence', 'score')))}</td>
    <td>${statusChip('Tercatat', 'neutral')}</td>
  </tr>`).join('')}</tbody></table></div>`;
}

// Hanya untuk satu sesi browser yang mengaktifkan pengujian.
const SW_TA_SESSION = (() => {
  try {
    const query = new URLSearchParams(location.search);

    if (query.get('ta_grid9') === '0') {
      localStorage.removeItem('swTaGrid9');
      sessionStorage.removeItem('swTaGrid9');
    }

    if (query.get('ta_grid9') === '1') {
      localStorage.setItem('swTaGrid9', '1');
    }

    return localStorage.getItem('swTaGrid9') === '1' ||
           sessionStorage.getItem('swTaGrid9') === '1';
  } catch (err) {
    return false;
  }
})();
const SW_TA_CAMERAS = [162, 163, 165, 164, 122, 123, 121, 149, 150].map((id, i) => ({
  id,
  name: `CCTV Penelitian ${i + 1} (${id})`,
  ship: 'NVR Penelitian',
  viewer_url: `/streams/stream.html?src=camera-${id}-live&mode=mse&media=video`
}));
const swLiveState = window.__swLiveState || (window.__swLiveState = {
  mode: 4,
  cameras: [],
  slots: [null, null, null, null],
});

function swLiveField(cam, ...keys) {
  for (const key of keys) {
    const value = cam?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value);
  }
  return '';
}

function swLiveShip(cam) {
  return swLiveField(cam,
    'ship', 'ship_name', 'shipName',
    'vessel', 'vessel_name', 'vesselName',
    'area', 'location'
  ) || 'Tanpa Kapal';
}

function swLiveStream(cam) {
  const direct = swLiveField(cam,
    'stream_url', 'streamUrl', 'mjpeg_url', 'mjpegUrl',
    'live_url', 'liveUrl', 'video_url', 'videoUrl'
  );
  if (direct) return direct;
  const id = cameraId(cam);
  return `/api/cameras/${encodeURIComponent(id)}/stream/mjpeg/`;
}

function swLiveById(id) {
  return swLiveState.cameras.find(cam => String(cameraId(cam)) === String(id));
}

function swLiveShips() {
  return [...new Set(swLiveState.cameras.map(swLiveShip))].sort((a, b) => a.localeCompare(b, 'id'));
}

function swLiveSeedSlots() {
  const valid = new Set(swLiveState.cameras.map(cam => String(cameraId(cam))));
  const preferred = swLiveState.cameras.filter(cam => /princess\s+naomi/i.test(swLiveShip(cam)));
  const seed = preferred.length >= 4 ? preferred : swLiveState.cameras;
  if (SW_TA_SESSION && swLiveState.slots.length < 9) swLiveState.slots.length = 9;

  for (let i = 0; i < (SW_TA_SESSION ? 9 : 4); i++) {
    if (!swLiveState.slots[i] || !valid.has(String(swLiveState.slots[i]))) {
      swLiveState.slots[i] = seed[i] ? cameraId(seed[i]) : (swLiveState.cameras[i] ? cameraId(swLiveState.cameras[i]) : null);
    }
  }
}

function swLiveIcon(name) {
  const icons = {
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
    one: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 22h8M12 20v2"/></svg>',
    full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg>',
    reload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6v5h-5M4 18v-5h5M6.5 8A7 7 0 0 1 18 6.5L20 11M4 13l2.5 4.5A7 7 0 0 0 17.5 16"/></svg>',
    camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg>',
    mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>',
  };
  return icons[name] || '';
}

function swLiveOption(value, label, selected) {
  return `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;
}

function swLiveTile(cam, slot, single = false) {
  if (!cam) {
    const shipOptions = [
      `<option value="">Pilih kapal</option>`,
      ...swLiveShips().map(s => swLiveOption(s, s, false))
    ].join('');

    const cameraOptions = [
      `<option value="">Pilih kamera</option>`,
      ...swLiveState.cameras.map(c =>
        swLiveOption(cameraId(c), `${cameraName(c)} - ${swLiveShip(c)}`, false)
      )
    ].join('');

    return `<article class="sw-camera-tile ${single ? 'is-single' : ''}" data-sw-slot="${slot}">
      <div class="sw-camera-view">
        <div class="sw-stream-fallback">
          <span class="sw-fallback-icon">${swLiveIcon('camera')}</span>
          <strong>Slot kamera kosong</strong>
          <span>Pilih kapal dan kamera dari daftar di bawah.</span>
        </div>
      </div>

      <div class="sw-camera-bottom">
        <select class="sw-camera-select" data-sw-ship-slot="${slot}" aria-label="Pilih kapal">
          ${shipOptions}
        </select>

        <select class="sw-camera-select" data-sw-camera-slot="${slot}" aria-label="Pilih kamera">
          ${cameraOptions}
        </select>

        <button class="sw-sound-btn" type="button" title="Audio">
          ${swLiveIcon('mute')}
        </button>
      </div>
    </article>`;
  }

  const id = cameraId(cam);
  const name = cameraName(cam);
  const ship = swLiveShip(cam);
  const src = swLiveStream(cam);

  const viewer =
    swLiveField(
      cam,
      'viewer_url',
      'viewerUrl',
      'iframe_url',
      'iframeUrl',
      'go2rtc_url',
      'go2rtcUrl'
    )
    ||
    (
      '/streams/stream.html'
      + '?src=camera-'
      + encodeURIComponent(id)
      + '-live'
      + '&mode=mse'
      + '&media=video'
    );

  const shipOptions = swLiveShips().map(s => swLiveOption(s, s, s === ship)).join('');
  const camerasInShip = swLiveState.cameras.filter(c => swLiveShip(c) === ship);
  const cameraOptions = camerasInShip.map(c => swLiveOption(cameraId(c), cameraName(c), String(cameraId(c)) === String(id))).join('');

  return `<article class="sw-camera-tile ${single ? 'is-single' : ''}" data-sw-slot="${slot}">
    <div class="sw-camera-view">
      <iframe
        class="sw-live-stream sw-live-frame"
        data-sw-stream="1"
        src="${esc(viewer)}"
        title="${esc(name)}"
        allow="autoplay; fullscreen"
        frameborder="0"
        scrolling="no"
      ></iframe>
      <div class="sw-stream-fallback">
        <span class="sw-fallback-icon">${swLiveIcon('camera')}</span>
        <strong>Menghubungkan kamera...</strong>
        <span>Periksa koneksi kamera atau kredensial RTSP jika stream terus gagal terbuka.</span>
      </div>
    </div>

    <div class="sw-camera-top">
      <div class="sw-camera-copy">
        <strong>${esc(name)}</strong>
        <span>${esc(ship)}</span>
      </div>
      <span class="sw-live-status" data-sw-status>MENGHUBUNGKAN</span>
    </div>

    <div class="sw-camera-bottom">
      <select class="sw-camera-select" data-sw-ship-slot="${slot}" aria-label="Pilih kapal">
        ${shipOptions}
      </select>
      <select class="sw-camera-select" data-sw-camera-slot="${slot}" aria-label="Pilih kamera">
        ${cameraOptions}
      </select>
      <button class="sw-sound-btn" type="button" title="Audio tidak digunakan pada stream MJPEG">${swLiveIcon('mute')}</button>
    </div>
  </article>`;
}

function swLiveBindStage() {
  const stage = $('#swLiveStage');
  if (!stage) return;

  $$('[data-sw-ship-slot]', stage).forEach(select => {
    select.onchange = () => {
      const slot = Number(select.dataset.swShipSlot || 0);
      if (!select.value) {
        swLiveState.slots[slot] = null;
        swRenderLive();
        return;
      }

      if (!select.value) {
        swLiveState.slots[slot] = null;
        swRenderLive();
        return;
      }

      const cams = swLiveState.cameras.filter(cam => swLiveShip(cam) === select.value);
      if (cams.length) swLiveState.slots[slot] = cameraId(cams[0]);
      swRenderLive();
    };
  });

  $$('[data-sw-camera-slot]', stage).forEach(select => {
    select.onchange = () => {
      const slot = Number(select.dataset.swCameraSlot || 0);
      swLiveState.slots[slot] = select.value || null;
      swRenderLive();
    };
  });

  $$('.sw-live-stream', stage).forEach(media => {
    const tile = media.closest('.sw-camera-tile');
    const fallback = tile?.querySelector('.sw-stream-fallback');
    const status = tile?.querySelector('[data-sw-status]');

    const online = () => {
      if (fallback) {
        fallback.classList.add('is-hidden');
      }

      if (status) {
        status.textContent = 'LIVE';
        status.classList.add('is-online');
      }
    };

    const offline = () => {
      if (fallback) {
        fallback.classList.remove('is-hidden');
      }

      if (status) {
        status.textContent = 'MENGHUBUNGKAN';
        status.classList.remove('is-online');
      }
    };

    if (media.tagName === 'IFRAME') {

      media.onload = online;

      /*
       * stream.html sendiri melakukan koneksi
       * MSE ke go2rtc.
       */
      setTimeout(() => {
        if (media.isConnected) {
          online();
        }
      }, 1200);

    } else {

      media.onload = online;
      media.onerror = offline;

      if (
        media.complete &&
        media.naturalWidth > 0
      ) {
        online();
      }

    }
  });

  const exit = $('#swFsExit', stage);
  if (exit) exit.onclick = () => document.exitFullscreen?.();
}

function swRenderLive() {
  const stage = $('#swLiveStage');
  if (!stage) return;

  swLiveSeedSlots();
  const isNine = SW_TA_SESSION && swLiveState.mode === 9;
  const isFour = swLiveState.mode === 4;
  const count = isNine ? 9 : (isFour ? 4 : 1);

  $('#swMode9')?.classList.toggle('active', isNine);
  $('#swMode4')?.classList.toggle('active', isFour);
  $('#swMode1')?.classList.toggle('active', count === 1);
  if ($('#swModeBadge')) $('#swModeBadge').textContent = `MODE: ${count} KAMERA`;
  if ($('#swCameraCount')) $('#swCameraCount').textContent = `KAMERA TERDAFTAR: ${swLiveState.cameras.length}`;

  stage.className = `sw-live-stage sw-mode-${count}`;
  const exitButton = `<button class="sw-fs-exit" id="swFsExit" type="button" title="Keluar Layar Penuh">${swLiveIcon('close')}</button>`;
  if (count === 1) {
    stage.innerHTML = `${exitButton}<div class="sw-live-single">${swLiveTile(swLiveById(swLiveState.slots[0]), 0, true)}</div>`;
  } else {
    stage.innerHTML = `${exitButton}<div class="sw-live-grid">${Array.from({length: count}, (_, slot) => swLiveTile(swLiveById(swLiveState.slots[slot]), slot, false)).join('')}</div>`;
  }
  swLiveBindStage();
}

function swSetLiveMode(mode) {
  swLiveState.mode = SW_TA_SESSION && mode === 9 ? 9 : (mode === 1 ? 1 : 4);
  swRenderLive();
}

async function swEnterFullscreen() {
  const stage = $('#swLiveStage');
  if (!stage) return;
  try {
    if (!document.fullscreenElement) await stage.requestFullscreen();
  } catch (err) {
    toast('Layar penuh tidak dapat dibuka: ' + err.message);
  }
}

async function loadLive() {
  if (SW_TA_SESSION && !document.getElementById('swTaGrid9Style')) {
    const style = document.createElement('style');
    style.id = 'swTaGrid9Style';
    style.textContent = `
      .sw-live-stage.sw-mode-9 .sw-live-grid {
        display: grid !important;
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
        grid-template-rows: repeat(3, minmax(0, 1fr)) !important;
        gap: 8px !important;
        width: 100%;
        height: min(78vh, 900px) !important;
      }
      .sw-live-stage.sw-mode-9 .sw-camera-tile {
        min-width: 0 !important;
        min-height: 0 !important;
        height: 100% !important;
        overflow: hidden;
      }
      .sw-live-stage.sw-mode-9 .sw-camera-view { min-width: 0; min-height: 0; }
      .sw-live-stage.sw-mode-9 iframe { display: block; width: 100%; height: 100%; }
      @media (max-width: 700px) {
        .sw-live-stage.sw-mode-9 .sw-live-grid {
          grid-template-columns: repeat(1, minmax(0, 1fr)) !important;
          grid-template-rows: repeat(9, minmax(220px, auto)) !important;
          height: auto !important;
        }
      }
    `;
    document.head.appendChild(style);
  }
  const c = $('#content');
  c.innerHTML = `
    <section class="sw-live-page">
      <div class="sw-live-toolbar">
        <div class="sw-live-heading">
          <span class="section-overline">PEMANTAUAN CCTV TERTIB</span>
          <h2>Pantauan Langsung</h2>
          <p>Pemantauan CCTV dan status kamera.</p>
          <div class="sw-live-badges">
            <span id="swModeBadge">MODE: ${swLiveState.mode === 4 ? '4 KAMERA' : '1 KAMERA'}</span>
            <span id="swCameraCount">KAMERA TERDAFTAR: ...</span>
          </div>
        </div>

        <div class="sw-live-actions">
          <button class="sw-live-action ${swLiveState.mode === 4 ? 'active' : ''}" id="swMode4" type="button">${swLiveIcon('grid')}<span>4 Kamera</span></button>
          <button class="sw-live-action ${swLiveState.mode === 1 ? 'active' : ''}" id="swMode1" type="button">${swLiveIcon('one')}<span>1 Kamera</span></button>
          <button class="sw-live-action" id="swFullscreen" type="button">${swLiveIcon('full')}<span>Layar Penuh</span></button>
          <button class="sw-live-action" id="swReload" type="button">${swLiveIcon('reload')}<span>Muat Ulang Kamera</span></button>
        </div>
      </div>

      <div id="swLiveStage" class="sw-live-stage">
        <div class="sw-live-loading"><strong>Memuat kamera...</strong><span>Mengambil daftar kamera dari sistem TERTIB.</span></div>
      </div>
    </section>`;

  if (SW_TA_SESSION) {
    const mode9 = document.createElement('button');
    mode9.id = 'swMode9';
    mode9.type = 'button';
    mode9.className = 'sw-live-action';
    mode9.innerHTML = `${swLiveIcon('grid')}<span>9 Kamera</span>`;
    const mode4 = $('#swMode4');
    mode4?.parentNode?.insertBefore(mode9, mode4);
    mode9.onclick = () => swSetLiveMode(9);
  }
  $('#swMode4').onclick = () => swSetLiveMode(4);
  $('#swMode1').onclick = () => swSetLiveMode(1);
  $('#swFullscreen').onclick = swEnterFullscreen;
  $('#swReload').onclick = loadLive;

  try {
    const d = await api('/api/capstone-live-cameras/');
    state.cameras = normalizeList(d, 'cameras', 'results');
    swLiveState.cameras = d.capstone_live === true ? state.cameras : (SW_TA_SESSION ? SW_TA_CAMERAS : state.cameras);

    if (!swLiveState.cameras.length) {
      $('#swCameraCount').textContent = 'KAMERA TERDAFTAR: 0';
      swLiveState.slots = [null, null, null, null];
      swRenderLive();
      return;
    }

    swLiveSeedSlots();
    swRenderLive();
  } catch (e) {
    $('#swLiveStage').innerHTML = `<div class="sw-live-loading"><strong>Gagal memuat kamera</strong><span>${esc(e.message)}</span></div>`;
  }
}

const SW_REPORT_ROWS = [
  { type:'apd', time:'2026-09-26T14:29:00+07:00', camera:'Area Kerja 2 Port', sub:'Port', detection:'Terdeteksi 1 orang memakai APD lengkap', evidence:'APD' },
  { type:'ship', time:'2026-09-26T14:26:00+07:00', camera:'Dermaga 1 Port', sub:'Port', detection:'Terdeteksi 1 kapal operasional', evidence:'KAPAL' },
  { type:'apd', time:'2026-09-26T14:25:00+07:00', camera:'Area Kerja 2 Port', sub:'Port', detection:'Terdeteksi 1 orang memakai APD lengkap', evidence:'APD' },
  { type:'ship', time:'2026-09-26T14:21:00+07:00', camera:'Monkey Island Depan Kapal', sub:'Kapal Princess Naomi', detection:'Terdeteksi 1 kapal di area pemantauan', evidence:'KAPAL' },
  { type:'apd', time:'2026-09-26T14:18:00+07:00', camera:'Anjungan Kapal Naomi', sub:'Kapal Princess Naomi', detection:'Terdeteksi 1 orang tanpa helm keselamatan', evidence:'APD' },
  { type:'ship', time:'2026-09-26T14:14:00+07:00', camera:'Buritan Kanan Kapal Naomi', sub:'Kapal Princess Naomi', detection:'Terdeteksi kapal melintas sisi kanan', evidence:'KAPAL' },
  { type:'apd', time:'2026-09-26T14:11:00+07:00', camera:'Ruang Kendali Muatan', sub:'Kapal Princess Naomi', detection:'Terdeteksi 2 orang memakai APD lengkap', evidence:'APD' },
  { type:'ship', time:'2026-09-26T14:07:00+07:00', camera:'Buritan Kiri Kapal Naomi', sub:'Kapal Princess Naomi', detection:'Terdeteksi kapal masuk radius pemantauan', evidence:'KAPAL' }
];

const swReportState = window.__swReportState || (window.__swReportState = {
  mode: 'all',
  rows: [...SW_REPORT_ROWS],
  auto: false,
});

function swReportDate(v) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v || '-';
  return d.toLocaleString('id-ID', {
    day:'2-digit', month:'short', year:'numeric',
    hour:'2-digit', minute:'2-digit'
  }).replaceAll('.', ':');
}

function swReportIcon(name) {
  const icons = {
    report: '<svg viewBox="0 0 24 24"><path d="M6 3h9l3 3v15H6z"/><path d="M15 3v4h4M9 11h6M9 15h6"/></svg>',
    ship: '<svg viewBox="0 0 24 24"><path d="M4 15l8 4 8-4-2-6H6zM9 9V4h6v5M3 21c2 1 4 1 6 0 2 1 4 1 6 0 2 1 4 1 6 0"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
    refresh: '<svg viewBox="0 0 24 24"><path d="M20 6v5h-5M4 18v-5h5M6.5 8a7 7 0 0 1 11-1.5L20 11M4 13l2.5 4.5A7 7 0 0 0 17.5 16"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/></svg>',
  };
  return `<span class="sw-r-icon">${icons[name] || ''}</span>`;
}

function swReportRowsForMode() {
  if (swReportState.mode === 'apd') return swReportState.rows.filter(r => r.type === 'apd');
  if (swReportState.mode === 'ship') return swReportState.rows.filter(r => r.type === 'ship');
  return swReportState.rows;
}

function swReportOptions(values, placeholder) {
  const uniq = [...new Set(values.filter(Boolean))];
  return `<option value="">${placeholder}</option>${uniq.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}`;
}

function swRenderReportTable() {
  const body = $('#swReportBody');
  if (!body) return;

  let rows = swReportRowsForMode();
  const q = ($('#swReportSearch')?.value || '').trim().toLowerCase();
  const camera = $('#swFilterCamera')?.value || '';
  const object = $('#swFilterObject')?.value || '';

  if (q) rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(q));
  if (camera) rows = rows.filter(r => r.camera === camera);
  if (object) rows = rows.filter(r => r.type === object);

  $('#swReportCount').textContent = `${rows.length} item`;

  body.innerHTML = rows.length ? rows.map((r, i) => `
    <tr>
      <td class="sw-r-no">${i + 1}</td>
      <td>
        <div class="sw-r-main">${esc(swReportDate(r.time))}</div>
        <div class="sw-r-sub">Bucket 10 detik</div>
      </td>
      <td>
        <div class="sw-r-main">${esc(r.camera)}</div>
        <div class="sw-r-sub">${esc(r.sub)}</div>
      </td>
      <td>
        <span class="sw-r-detection ${r.type === 'apd' ? 'is-apd' : 'is-ship'}">${esc(r.detection)}</span>
      </td>
      <td>
        <div class="sw-r-proof ${r.type}">
          <span>${esc(r.evidence)}</span>
          <button type="button" class="sw-r-proof-eye" title="Lihat bukti">${swReportIcon('eye')}</button>
        </div>
      </td>
    </tr>
  `).join('') : `<tr><td colspan="5"><div class="empty-state small"><strong>Data laporan tidak ditemukan</strong><span>Ubah filter lalu coba lagi.</span></div></td></tr>`;
}

function swSetReportMode(mode) {
  swReportState.mode = ['all','ship','apd'].includes(mode) ? mode : 'all';
  $$('.sw-report-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.reportMode === swReportState.mode));
  swRenderReportTable();
}

async function loadReport(type) {
  swReportState.mode = type === 'apd' ? 'apd' : type === 'kapal' ? 'ship' : 'all';
  swReportState.rows = [...SW_REPORT_ROWS];

  const c = $('#content');

  c.innerHTML = `
    <section class="sw-report-shell">
      <div class="sw-report-tabs">
        <button class="sw-report-tab ${swReportState.mode === 'all' ? 'active' : ''}" data-report-mode="all" type="button">${swReportIcon('report')}<span>Laporan Deteksi</span></button>
        <button class="sw-report-tab ${swReportState.mode === 'ship' ? 'active' : ''}" data-report-mode="ship" type="button">${swReportIcon('ship')}<span>Deteksi Kapal</span></button>
        <button class="sw-report-tab ${swReportState.mode === 'apd' ? 'active' : ''}" data-report-mode="apd" type="button">${swReportIcon('shield')}<span>Deteksi APD</span></button>
      </div>

      <div class="sw-report-filterbar">
        <label class="sw-r-field"><span>MULAI</span><input id="swFilterStart" type="datetime-local" value="2026-09-01T00:00" /></label>
        <label class="sw-r-field"><span>SAMPAI</span><input id="swFilterEnd" type="datetime-local" value="2026-09-28T18:30" /></label>
        <label class="sw-r-field"><span>KAMERA</span><select id="swFilterCamera">${swReportOptions(SW_REPORT_ROWS.map(r => r.camera), 'Semua kamera')}</select></label>
        <label class="sw-r-field"><span>KAPAL</span><select id="swFilterShip"><option value="">Semua akses kapal</option><option>Kapal Princess Naomi</option><option>Port</option></select></label>
        <label class="sw-r-field"><span>OBJEK</span><select id="swFilterObject"><option value="">Semua deteksi</option><option value="ship">Kapal</option><option value="apd">APD</option></select></label>
        <button class="sw-r-round" id="swAutoRefresh" type="button">${swReportIcon('refresh')}<span>Auto mati</span></button>
        <button class="sw-r-apply" id="swApplyFilter" type="button">Terapkan</button>
        <button class="sw-r-round" id="swExportReport" type="button">${swReportIcon('download')}<span>Unduh</span></button>
      </div>

      <section class="sw-report-card">
        <div class="sw-report-card-head">
          <div class="sw-report-card-title">DATA LAPORAN</div>
          <div class="sw-report-card-actions">
            <span id="swReportCount">0 item</span>
            <button class="sw-r-refresh" id="swRefreshReport" type="button">${swReportIcon('refresh')}<span>Refresh</span></button>
          </div>
        </div>

        <div class="sw-report-search-row">
          <div class="search-box">${navIcon('search')}<input id="swReportSearch" type="search" placeholder="Cari kamera atau deteksi..." /></div>
        </div>

        <div class="table-wrap sw-r-table-wrap">
          <table class="sw-r-table">
            <thead><tr><th>NO</th><th>WAKTU</th><th>KAMERA</th><th>DETEKSI</th><th>BUKTI</th></tr></thead>
            <tbody id="swReportBody"></tbody>
          </table>
        </div>
      </section>
    </section>`;

  $$('.sw-report-tab').forEach(btn => btn.onclick = () => swSetReportMode(btn.dataset.reportMode));
  $('#swApplyFilter').onclick = swRenderReportTable;
  $('#swRefreshReport').onclick = swRenderReportTable;
  $('#swReportSearch').oninput = swRenderReportTable;
  $('#swFilterCamera').onchange = swRenderReportTable;
  $('#swFilterObject').onchange = swRenderReportTable;

  $('#swAutoRefresh').onclick = () => {
    swReportState.auto = !swReportState.auto;
    $('#swAutoRefresh').classList.toggle('active', swReportState.auto);
    $('#swAutoRefresh').querySelector('span:last-child').textContent = swReportState.auto ? 'Auto hidup' : 'Auto mati';
  };

  $('#swExportReport').onclick = () => window.open('/api/reports/export/', '_blank');
  swRenderReportTable();
}

function loadHealth() {
  const c = $('#content');

  const SW_DCU_SHIPS = [
    'Kapal Princess Naomi',
    'Kapal Transko Andalas',
    'Kapal Transko Celebes',
    'Kapal Transko Moloko'
  ];

  const SW_DUMMY_DCU = [
    { ship:'Kapal Princess Naomi', name:'Ahmad Fauzan', position:'Deck Crew', weight:'68', temp:'36.5', spo2:'98', bp:'118/78', complaint:'Tidak Ada', medicine:'Vitamin C', location:'Kapal Princess Naomi', time:'28/09/2026 06:45', signature:'Ada' },
    { ship:'Kapal Princess Naomi', name:'Budi Santoso', position:'ABK', weight:'72', temp:'36.7', spo2:'97', bp:'124/82', complaint:'Tidak Ada', medicine:'-', location:'Kapal Princess Naomi', time:'28/09/2026 06:49', signature:'Ada' },
    { ship:'Kapal Transko Andalas', name:'Dimas Pratama', position:'Engine Crew', weight:'75', temp:'37.1', spo2:'96', bp:'132/86', complaint:'Pusing ringan', medicine:'Paracetamol', location:'Kapal Transko Andalas', time:'28/09/2026 06:53', signature:'Ada' },
    { ship:'Kapal Transko Celebes', name:'Rizky Maulana', position:'Officer', weight:'70', temp:'36.4', spo2:'99', bp:'120/80', complaint:'Tidak Ada', medicine:'Multivitamin', location:'Kapal Transko Celebes', time:'28/09/2026 06:57', signature:'Ada' },
    { ship:'Kapal Transko Moloko', name:'Fajar Nugroho', position:'Deck Crew', weight:'66', temp:'36.8', spo2:'98', bp:'126/84', complaint:'Tidak Ada', medicine:'-', location:'Kapal Transko Moloko', time:'28/09/2026 07:02', signature:'Ada' }
  ];

  let rows = [];
  try { rows = JSON.parse(localStorage.getItem('tertib_dcu_rows') || '[]'); } catch {}
  if (!Array.isArray(rows) || !rows.length) rows = [...SW_DUMMY_DCU];

  const dcuStatus = (r) => {
    const temp = Number(r.temp);
    const spo2 = Number(r.spo2);

    const bp = String(r.bp || '').match(/(\d+)\s*\/\s*(\d+)/);
    const sys = bp ? Number(bp[1]) : 0;
    const dia = bp ? Number(bp[2]) : 0;

    const complaint = String(r.complaint || '')
      .trim()
      .toLowerCase();

    const hasComplaint =
      complaint &&
      complaint !== '-' &&
      complaint !== 'tidak ada';

    // MERAH - BERBAHAYA
    if (
      temp >= 39 ||
      spo2 < 90 ||
      sys >= 180 ||
      dia >= 120
    ) {
      return {
        label: 'Berbahaya',
        level: 'danger'
      };
    }

    // ORANYE - PERLU OBSERVASI
    if (
      temp >= 38 ||
      spo2 <= 92 ||
      sys >= 160 ||
      dia >= 100
    ) {
      return {
        label: 'Perlu Observasi',
        level: 'observe'
      };
    }

    // KUNING - PERLU PERHATIAN
    if (
      temp >= 37.5 ||
      spo2 < 95 ||
      sys >= 140 ||
      dia >= 90 ||
      hasComplaint
    ) {
      return {
        label: 'Perlu Perhatian',
        level: 'warning'
      };
    }

    // HIJAU - NORMAL
    return {
      label: 'Layak Bekerja',
      level: 'safe'
    };
  };

  const dcuStatusBadge = (st) => `
    <span class="dcu-status dcu-status-${st.level}">
      <i></i>
      ${esc(st.label)}
    </span>
  `;

  const shipOptions = (selected = '') =>
    SW_DCU_SHIPS.map(ship =>
      `<option value="${esc(ship)}" ${ship === selected ? 'selected' : ''}>${esc(ship)}</option>`
    ).join('');

  const renderRows = () => {
    const q = ($('#dcuSearch')?.value || '').toLowerCase().trim();
    const shipFilter = $('#dcuShipFilter')?.value || '';

    let filtered = rows.filter(r =>
      JSON.stringify(r).toLowerCase().includes(q)
    );

    if (shipFilter) filtered = filtered.filter(r => r.ship === shipFilter);

    $('#healthRows').innerHTML = filtered.length ? `
      <div class="table-wrap">
        <table class="table sw-dcu-table">
          <thead>
            <tr>
              <th>No</th><th>Kapal</th><th>Nama</th><th>Jabatan</th>
              <th>Berat Badan</th><th>Suhu</th><th>SpO2</th><th>Tekanan Darah</th>
              <th>Keluhan</th><th>Obat / Vitamin</th><th>Lokasi</th><th>Waktu</th>
              <th>Paraf</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map((r, i) => {
              const st = dcuStatus(r);
              return `<tr>
                <td>${i + 1}</td>
                <td><strong>${esc(r.ship || '-')}</strong></td>
                <td><strong>${esc(r.name)}</strong></td>
                <td>${esc(r.position)}</td>
                <td>${esc(r.weight)} kg</td>
                <td>${esc(r.temp)} C</td>
                <td>${esc(r.spo2)}%</td>
                <td>${esc(r.bp)}</td>
                <td>${esc(r.complaint || '-')}</td>
                <td>${esc(r.medicine || '-')}</td>
                <td>${esc(r.location || '-')}</td>
                <td>${esc(r.time || '-')}</td>
                <td>${esc(r.signature || '-')}</td>
                <td>${dcuStatusBadge(st)}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`
      : `<div class="empty-state small">
          <strong>Data DCU tidak ditemukan</strong>
          <span>Ubah pilihan kapal atau pencarian.</span>
        </div>`;
  };

  c.innerHTML = `
    <section class="panel sw-ocr-panel">
      <div class="panel-head">
        <div>
          <span class="section-overline">AI OCR - DAILY CHECK UP</span>
          <h3>Digitalisasi Form DCU</h3>
        </div>
        <span class="status-chip neutral"><i></i>OCR Demo</span>
      </div>

      <div class="sw-ocr-layout">
        <div class="sw-ocr-upload">
          <div class="sw-ocr-icon">OCR</div>
          <strong>Unggah Formulir Pemeriksaan Kesehatan</strong>
          <span>Pilih kapal lebih dulu supaya hasil OCR tercatat ke kapal yang benar.</span>

          <label class="sw-dcu-ship-field">
            <span>KAPAL</span>
            <select id="dcuUploadShip">
              ${shipOptions('Kapal Princess Naomi')}
            </select>
          </label>

          <input id="dcuFile" type="file" accept="image/*,.pdf" hidden />

          <div class="sw-ocr-actions">
            <button class="btn btn-outline" id="pickDcu">Pilih Formulir Pemeriksaan</button>
            <button class="btn btn-primary" id="runDcuOcr">Proses OCR (Demo)</button>
          </div>

          <div id="dcuFileName" class="sw-ocr-file">Belum ada file dipilih.</div>
        </div>

        <div class="sw-ocr-result">
          <div class="sw-ocr-result-head">
            <div>
              <strong>Pratinjau Formulir Pemeriksaan</strong>
              <span>Gambar/PDF form yang dipilih tampil di area ini sebelum diproses.</span>
            </div>
            <span id="ocrState" class="sw-demo-chip">DUMMY</span>
          </div>

          <div class="sw-ocr-fields">
            ${['Nama','Jabatan','Berat Badan','Suhu','Saturasi Oksigen','Tekanan Darah','Keluhan','Obat / Vitamin','Lokasi Pemeriksaan','Waktu Pemeriksaan','Paraf'].map(x => `<span>${x}</span>`).join('')}
          </div>

          <div id="dcuPreview" class="sw-ocr-preview">
            Pilih gambar/PDF form DCU untuk menampilkan preview.
          </div>
        </div>
      </div>
    </section>

    <section class="panel sw-dcu-panel">
      <div class="panel-head sw-dcu-head">
        <div>
          <span class="section-overline">HASIL DAILY CHECK UP</span>
          <h3>Data Pemeriksaan Kesehatan</h3>
        </div>

        <div class="sw-dcu-filter-actions">
          <select id="dcuShipFilter" class="sw-dcu-filter-select">
            <option value="">Semua kapal</option>
            ${shipOptions()}
          </select>

          <div class="search-box">
            ${navIcon('search')}
            <input type="search" id="dcuSearch" placeholder="Cari nama, jabatan, lokasi..." />
          </div>
        </div>
      </div>

      <div id="healthRows"></div>
    </section>`;

  $('#dcuSearch').oninput = renderRows;
  $('#dcuShipFilter').onchange = renderRows;
  renderRows();

  $('#pickDcu').onclick = () => $('#dcuFile').click();

  $('#dcuFile').onchange = () => {
    const file = $('#dcuFile').files?.[0];
    if (!file) return;

    $('#dcuFileName').textContent = file.name;

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        $('#dcuPreview').innerHTML = `<img src="${reader.result}" alt="Pratinjau Formulir Pemeriksaan" />`;
      };
      reader.readAsDataURL(file);
    } else {
      $('#dcuPreview').innerHTML = `
        <div class="sw-pdf-preview">
          <strong>PDF dipilih</strong>
          <span>${esc(file.name)}</span>
        </div>`;
    }
  };

  $('#runDcuOcr').onclick = () => {
    const file = $('#dcuFile').files?.[0];
    if (!file) return toast('Pilih gambar atau PDF form DCU terlebih dahulu.');

    const selectedShip = $('#dcuUploadShip').value;
    if (!selectedShip) return toast('Pilih kapal terlebih dahulu.');

    const btn = $('#runDcuOcr');
    btn.disabled = true;
    btn.textContent = 'Membaca Formulir...';
    $('#ocrState').textContent = 'MEMPROSES';

    setTimeout(() => {
      const extracted = SW_DUMMY_DCU.filter(r => r.ship === selectedShip);

      rows = [
        ...rows.filter(r => r.ship !== selectedShip),
        ...extracted
      ];

      localStorage.setItem('tertib_dcu_rows', JSON.stringify(rows));
      $('#dcuShipFilter').value = selectedShip;
      renderRows();

      $('#ocrState').textContent = 'OCR DEMO SELESAI';
      btn.disabled = false;
      btn.textContent = 'Proses OCR (Demo)';
      toast(`Simulasi OCR ${selectedShip} selesai.`);
    }, 900);
  };
}

/* SWATCH_AUTH_SINGLE_BOOT_V26 */

(async function boot() {

  const sleep = (ms) =>
    new Promise(resolve => setTimeout(resolve, ms));

  async function getAuthenticatedUser() {

    // Sesudah standalone login redirect ke dashboard,
    // beri browser sedikit waktu memastikan signed-session
    // cookie sudah tersedia.
    const waits = [0, 150, 300, 600, 900];

    for (const wait of waits) {

      if (wait) {
        await sleep(wait);
      }

      try {

        const me = await api(
          '/api/auth/me/?_=' + Date.now()
        );

        console.log(
          '[S-Watch Auth] /api/auth/me/',
          me
        );

        if (
          me &&
          me.authenticated === true &&
          me.user
        ) {
          return me;
        }

      } catch (err) {

        console.warn(
          '[S-Watch Auth] auth check gagal:',
          err
        );

      }
    }

    return null;
  }


  const me = await getAuthenticatedUser();

  if (me) {

    state.user = me;

    sessionStorage.setItem(
      'swatch_ui_authenticated',
      '1'
    );

    document.body.classList.remove('auth');

    // Pilih halaman sebelum menggambar menu agar penanda aktif tepat.
    const hash = location.hash || '';
    state.page = hash.includes('/live-view') ? 'live' :
      hash.includes('/laporan-apd') ? 'apd' :
      hash.includes('/laporan-kapal') ? 'ship' :
      hash.includes('/kesehatan-harian') ? 'health' : 'dashboard';
    renderShell();

    if (hash.includes('/live-view')) {

      state.page = 'live';
      await loadLive();

    } else if (
      hash.includes('/laporan-apd')
    ) {

      state.page = 'apd';
      await loadReport('apd');

    } else if (
      hash.includes('/laporan-kapal')
    ) {

      state.page = 'ship';
      await loadReport('kapal');

    } else if (
      hash.includes('/kesehatan-harian')
    ) {

      state.page = 'health';
      await loadHealth();

    } else {

      state.page = 'dashboard';
      await loadDashboard();

    }

    return;
  }


  // Baru redirect kalau 5 pengecekan benar-benar
  // memastikan backend tidak mengenali sesi.
  sessionStorage.removeItem(
    'swatch_ui_authenticated'
  );

  sessionStorage.removeItem(
    'swatch_last_page'
  );

  sessionStorage.removeItem(
    'swatch_last_hash'
  );

  window.location.replace('/login/');

})();

/* END_SWATCH_AUTH_SINGLE_BOOT_V26 */


/* SW_LIVE_HIDE_DUPLICATE_HEADER_V1 */
(function () {
  if (window.__swLiveDupHeaderFixInit) return;
  window.__swLiveDupHeaderFixInit = true;

  const DUP_TEXTS = new Set([
    'PEMANTAUAN CCTV TERTIB',
    'S-WATCH PEMANTAUAN KESELAMATAN',
    'Pemantauan CCTV dan status kamera',
    'Pemantauan CCTV dan status kamera.'
  ]);

  function norm(v) {
    return String(v || '').replace(/\s+/g, ' ').trim();
  }

  function isVisible(el) {
    if (!(el instanceof Element)) return false;
    const cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function cleanupLiveDuplicateHeader() {
    const content = document.getElementById('content');
    if (!content) return;

    // cari blok Pantauan Langsung dalam content (bukan topbar global)
    const liveRoot = [...content.querySelectorAll('section, div, article')].find((el) => {
      const t = norm(el.textContent);
      return /4\s*Kamera/.test(t) &&
             /1\s*Kamera/.test(t) &&
             /Layar Penuh/i.test(t) &&
             /Muat Ulang Kamera/i.test(t);
    });

    if (!liveRoot) return;

    // sembunyikan judul/subjudul duplikat di dalam blok live
    [...liveRoot.querySelectorAll('*')].forEach((el) => {
      if (el.closest('.topbar')) return;
      if (el.matches('button, select, option')) return;

      const t = norm(el.textContent);
      if (!t) return;

      const isDupTitle = t === 'Pantauan Langsung';
      const isDupText  = DUP_TEXTS.has(t);

      if (isDupTitle || isDupText) {
        el.style.display = 'none';
        el.setAttribute('data-sw-hide-dup', '1');
      }
    });

    // rapikan wrapper kosong bekas judul yang dihapus
    [...liveRoot.querySelectorAll('div, section, article')].forEach((el) => {
      if (el.querySelector('button, select')) return;

      const visibleChildren = [...el.children].filter(isVisible);
      const text = norm(el.textContent);

      if (!visibleChildren.length && !text) {
        el.style.display = 'none';
      }
    });

    // cari area tombol mode, lalu rapikan ke atas supaya tidak ada ruang kosong besar
    const actionRow = [...liveRoot.querySelectorAll('div, section, article')].find((el) => {
      const t = norm(el.textContent);
      return /4\s*Kamera/.test(t) &&
             /1\s*Kamera/.test(t) &&
             /Layar Penuh/i.test(t) &&
             /Muat Ulang Kamera/i.test(t);
    });

    if (actionRow) {
      actionRow.style.marginTop = '0';
      actionRow.style.paddingTop = '0';
    }

    liveRoot.style.paddingTop = '18px';
  }

  const run = () => window.requestAnimationFrame(cleanupLiveDuplicateHeader);

  window.addEventListener('load', run);
  document.addEventListener('click', () => setTimeout(run, 0), true);

  const mo = new MutationObserver(() => run());
  const __moTarget = document.getElementById("content");
  if (__moTarget) {
    mo.observe(__moTarget, { childList: true });
  }
})();

/* ===== TERTIB DUMMY REPORTS + DCU OCR V1 ===== */
const SW_DUMMY_APD = [
  {detected_at:'2026-09-28T08:12:00+07:00',camera_name:'Anjungan Kapal Naomi',location:'Kapal Naomi',label:'Helm tidak terdeteksi',confidence:.964,status:'Perlu Tindak Lanjut'},
  {detected_at:'2026-09-28T08:34:00+07:00',camera_name:'Buritan Kanan Kapal Naomi',location:'Kapal Naomi',label:'Rompi keselamatan terdeteksi',confidence:.981,status:'Aman'},
  {detected_at:'2026-09-28T09:05:00+07:00',camera_name:'Buritan Kiri Kapal Naomi',location:'Kapal Naomi',label:'Helm dan rompi terdeteksi',confidence:.972,status:'Aman'},
  {detected_at:'2026-09-28T09:47:00+07:00',camera_name:'Ruang Kendali Muatan Kapal Naomi',location:'Kapal Naomi',label:'Rompi tidak terdeteksi',confidence:.943,status:'Perlu Tindak Lanjut'},
  {detected_at:'2026-09-28T10:18:00+07:00',camera_name:'Anjungan Kapal Naomi',location:'Kapal Naomi',label:'Kepatuhan APD lengkap',confidence:.989,status:'Aman'},
  {detected_at:'2026-09-28T11:02:00+07:00',camera_name:'Buritan Kanan Kapal Naomi',location:'Kapal Naomi',label:'Helm tidak terdeteksi',confidence:.951,status:'Perlu Tindak Lanjut'}
];

const SW_DUMMY_SHIP = [
  {detected_at:'2026-09-28T07:45:00+07:00',camera_name:'Anjungan Kapal Naomi',ship_name:'MT Princess Naomi',activity:'Kapal masuk area pantau',confidence:.987,status:'Terdeteksi'},
  {detected_at:'2026-09-28T08:22:00+07:00',camera_name:'Buritan Kanan Kapal Naomi',ship_name:'Tug Boat Borneo 08',activity:'Melintas sisi kanan',confidence:.961,status:'Terdeteksi'},
  {detected_at:'2026-09-28T09:16:00+07:00',camera_name:'Buritan Kiri Kapal Naomi',ship_name:'Supply Vessel SV-12',activity:'Mendekati area operasi',confidence:.954,status:'Pantau'},
  {detected_at:'2026-09-28T10:04:00+07:00',camera_name:'Anjungan Kapal Naomi',ship_name:'Cargo Vessel Nusantara',activity:'Melintas di depan kapal',confidence:.973,status:'Terdeteksi'},
  {detected_at:'2026-09-28T10:51:00+07:00',camera_name:'Buritan Kanan Kapal Naomi',ship_name:'Tug Boat Mahakam',activity:'Keluar area pantau',confidence:.948,status:'Selesai'},
  {detected_at:'2026-09-28T11:28:00+07:00',camera_name:'Anjungan Kapal Naomi',ship_name:'Patrol Boat PB-03',activity:'Masuk radius pemantauan',confidence:.982,status:'Pantau'}
];

const SW_DUMMY_DCU = [
  {name:'Ahmad Fauzan',position:'Deck Crew',weight:'68',temp:'36.5',spo2:'98',bp:'118/78',complaint:'Tidak Ada',medicine:'Vitamin C',location:'Kapal Princess Naomi',time:'28/09/2026 06:45',signature:'Ada'},
  {name:'Budi Santoso',position:'ABK',weight:'72',temp:'36.7',spo2:'97',bp:'124/82',complaint:'Tidak Ada',medicine:'-',location:'Kapal Princess Naomi',time:'28/09/2026 06:49',signature:'Ada'},
  {name:'Dimas Pratama',position:'Engine Crew',weight:'75',temp:'37.1',spo2:'96',bp:'132/86',complaint:'Pusing ringan',medicine:'Paracetamol',location:'Kapal Princess Naomi',time:'28/09/2026 06:53',signature:'Ada'},
  {name:'Rizky Maulana',position:'Officer',weight:'70',temp:'36.4',spo2:'99',bp:'120/80',complaint:'Tidak Ada',medicine:'Multivitamin',location:'Kapal Princess Naomi',time:'28/09/2026 06:57',signature:'Ada'},
  {name:'Fajar Nugroho',position:'Deck Crew',weight:'66',temp:'36.8',spo2:'98',bp:'126/84',complaint:'Tidak Ada',medicine:'-',location:'Kapal Princess Naomi',time:'28/09/2026 07:02',signature:'Ada'}
];

function swRepChip(text){
  const t=String(text||'');
  const typ=/aman|selesai|terdeteksi/i.test(t)?'ok':/pantau|observasi/i.test(t)?'warn':'danger';
  return statusChip(esc(t),typ);
}
function swApdTable(rows){
  return `<div class="table-wrap"><table class="table sw-report-table"><thead><tr><th>Waktu</th><th>Kamera</th><th>Lokasi</th><th>Deteksi APD</th><th>Tingkat Keyakinan</th><th>Status</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(shortDate(r.detected_at))}</td><td>${esc(r.camera_name)}</td><td><strong>${esc(r.location||r.camera_location||'Belum tersedia')}</strong></td><td>${esc(r.label||'-')}</td><td>${esc(formatConf(r.confidence))}</td><td>${swRepChip(r.status||'Aman')}</td></tr>`).join('')}</tbody></table></div>`;
}
function swShipTable(rows){
  return `<div class="table-wrap"><table class="table sw-report-table"><thead><tr><th>Waktu</th><th>Kamera</th><th>Kapal / Pelabuhan</th><th>Aktivitas</th><th>Tingkat Keyakinan</th><th>Status</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(shortDate(r.detected_at))}</td><td>${esc(r.camera_name)}</td><td><strong>${esc(r.ship_name||r.camera_location||'Belum tersedia')}</strong></td><td>${esc(r.activity||r.label||'-')}</td><td>${esc(formatConf(r.confidence))}</td><td>${swRepChip(r.status||'Terdeteksi')}</td></tr>`).join('')}</tbody></table></div>`;
}

loadReport = async function(type){
  const c=$('#content'), apd=type==='apd';
  c.innerHTML=`<section class="panel sw-report-tools"><div class="sw-report-tools-left"><span class="sw-demo-chip" id="swDataMode">DATA SIMULASI</span><span>Data sementara untuk pengembangan UI.</span></div><div class="toolbar-actions"><div class="search-box">${navIcon('search')}<input type="search" id="reportSearch" placeholder="Cari data laporan" /></div><button class="btn btn-primary" id="exportReport">Unduh Excel</button></div></section><section class="panel report-panel"><div id="reportBody"></div></section>`;
  $('#exportReport').onclick=()=>window.open('/api/reports/export/','_blank');
  let rows=[]; let dummy=true;
  try{const d=await api('/api/events/?limit=500');const all=normalizeList(d,'events','results');rows=all.filter(apd?isApd:isShip);dummy=!rows.length;}catch{}
  if(!rows.length) rows=apd?[...SW_DUMMY_APD]:[...SW_DUMMY_SHIP];
  $('#swDataMode').textContent=dummy?'DATA SIMULASI':'DATA SISTEM';
  const render=()=>{const q=($('#reportSearch').value||'').toLowerCase();const f=rows.filter(x=>JSON.stringify(x).toLowerCase().includes(q));$('#reportBody').innerHTML=apd?swApdTable(f):swShipTable(f)};
  $('#reportSearch').oninput=render; render();
};

function swDcuStatus(r){
  const bp=String(r.bp||'').match(/(\d+)\s*\/\s*(\d+)/), sys=bp?+bp[1]:999, dia=bp?+bp[2]:999;
  const okComplaint=/^(tidak ada|-)?$/i.test(String(r.complaint||'').trim());
  return +r.temp<37.5 && +r.spo2>=95 && +r.spo2<=100 && sys<140 && dia<90 && okComplaint ? 'Layak Bekerja' : 'Perlu Observasi';
}
function swDcuTable(rows){
  return `<div class="table-wrap"><table class="table sw-dcu-table"><thead><tr><th>No</th><th>Nama</th><th>Jabatan</th><th>Berat Badan</th><th>Suhu</th><th>SpO2</th><th>Tekanan Darah</th><th>Keluhan</th><th>Obat / Vitamin</th><th>Lokasi</th><th>Waktu</th><th>Paraf</th><th>Status</th></tr></thead><tbody>${rows.map((r,i)=>{const st=swDcuStatus(r);return `<tr><td>${i+1}</td><td><strong>${esc(r.name)}</strong></td><td>${esc(r.position)}</td><td>${esc(r.weight)} kg</td><td>${esc(r.temp)} C</td><td>${esc(r.spo2)}%</td><td>${esc(r.bp)}</td><td>${esc(r.complaint||'-')}</td><td>${esc(r.medicine||'-')}</td><td>${esc(r.location||'-')}</td><td>${esc(r.time||'-')}</td><td>${esc(r.signature||'-')}</td><td>${statusChip(st,st==='Layak Bekerja'?'ok':'warn')}</td></tr>`}).join('')}</tbody></table></div>`;
}

loadHealth = function(){
  const c=$('#content');
  let rows=[]; try{rows=JSON.parse(localStorage.getItem('tertib_dcu_rows')||'[]')}catch{}; if(!Array.isArray(rows)||!rows.length) rows=[...SW_DUMMY_DCU];
  c.innerHTML=`<section class="panel sw-ocr-panel"><div class="panel-head"><div><span class="section-overline">AI OCR - DAILY CHECK UP</span><h3>Digitalisasi Form DCU</h3></div><span class="status-chip neutral"><i></i>OCR Demo</span></div><div class="sw-ocr-layout"><div class="sw-ocr-upload"><div class="sw-ocr-icon">OCR</div><strong>Unggah Formulir Pemeriksaan Kesehatan</strong><span>Template OCR: Nama, Jabatan, Berat Badan, Suhu, Saturasi Oksigen, Tekanan Darah, Keluhan, Obat/Vitamin, Lokasi Pemeriksaan, Waktu Pemeriksaan, dan Paraf.</span><input id="dcuFile" type="file" accept="image/*,.pdf" hidden><div class="sw-ocr-actions"><button class="btn btn-outline" id="pickDcu">Pilih Formulir Pemeriksaan</button><button class="btn btn-primary" id="runDcuOcr">Proses OCR (Demo)</button></div><div id="dcuFileName" class="sw-ocr-file">Belum ada file dipilih.</div></div><div class="sw-ocr-result"><div class="sw-ocr-result-head"><div><strong>Hasil Ekstraksi OCR</strong><span>Preview struktur data hasil pembacaan form.</span></div><span id="ocrState" class="sw-demo-chip">DUMMY</span></div><div class="sw-ocr-fields">${['Nama','Jabatan','Berat Badan','Suhu','Saturasi Oksigen','Tekanan Darah','Keluhan','Obat / Vitamin','Lokasi Pemeriksaan','Waktu Pemeriksaan','Paraf'].map(x=>`<span>${x}</span>`).join('')}</div><div id="dcuPreview" class="sw-ocr-preview">Pilih gambar/PDF form DCU untuk menampilkan preview.</div></div></div></section><section class="panel sw-dcu-panel"><div class="panel-head sw-dcu-head"><div><span class="section-overline">HASIL DAILY CHECK UP</span><h3>Data Pemeriksaan Kesehatan</h3></div><div class="search-box">${navIcon('search')}<input type="search" id="dcuSearch" placeholder="Cari nama, jabatan, lokasi..." /></div></div><div id="healthRows"></div></section>`;
  const paint=()=>{const q=($('#dcuSearch').value||'').toLowerCase();$('#healthRows').innerHTML=swDcuTable(rows.filter(r=>JSON.stringify(r).toLowerCase().includes(q)))};
  $('#dcuSearch').oninput=paint; paint();
  $('#pickDcu').onclick=()=>$('#dcuFile').click();
  $('#dcuFile').onchange=()=>{const f=$('#dcuFile').files?.[0];if(!f)return;$('#dcuFileName').textContent=f.name;if(f.type.startsWith('image/')){const rd=new FileReader();rd.onload=()=>$('#dcuPreview').innerHTML=`<img src="${rd.result}" alt="Pratinjau Pemeriksaan">`;rd.readAsDataURL(f)}else{$('#dcuPreview').innerHTML=`<strong>PDF dipilih: ${esc(f.name)}</strong>`}};
  $('#runDcuOcr').onclick=()=>{const f=$('#dcuFile').files?.[0];if(!f)return toast('Pilih gambar atau PDF form DCU terlebih dahulu.');const b=$('#runDcuOcr');b.disabled=true;b.textContent='Membaca Formulir...';$('#ocrState').textContent='MEMPROSES';setTimeout(()=>{rows=[...SW_DUMMY_DCU];localStorage.setItem('tertib_dcu_rows',JSON.stringify(rows));paint();$('#ocrState').textContent='OCR DEMO SELESAI';b.disabled=false;b.textContent='Proses OCR (Demo)';toast('Simulasi OCR selesai. Data dummy DCU berhasil diekstrak.')},900)};
};
/* ===== END TERTIB DUMMY REPORTS + DCU OCR V1 ===== */



/* ===== TERTIB REPORT NO + MODAL V4 ===== */
(function () {
  if (window.__tertibReportNoModalV4) return;
  window.__tertibReportNoModalV4 = true;

  const APD_IMAGES = [
    '/assets/report-dummy/apd-01.svg',
    '/assets/report-dummy/apd-02.svg',
    '/assets/report-dummy/apd-03.svg',
    '/assets/report-dummy/apd-04.svg',
    '/assets/report-dummy/apd-05.svg',
    '/assets/report-dummy/apd-06.svg'
  ];

  const SHIP_IMAGES = [
    '/assets/report-dummy/kapal-01.svg',
    '/assets/report-dummy/kapal-02.svg',
    '/assets/report-dummy/kapal-03.svg',
    '/assets/report-dummy/kapal-04.svg',
    '/assets/report-dummy/kapal-05.svg',
    '/assets/report-dummy/kapal-06.svg'
  ];

  function norm(v) {
    return String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function ensureModal() {
    let modal = document.getElementById('swEvidenceModalV4');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'swEvidenceModalV4';
    modal.className = 'sw-evidence-modal';
    modal.innerHTML = `
      <div class="sw-evidence-backdrop" data-close-evidence="1"></div>

      <div class="sw-evidence-dialog" role="dialog" aria-modal="true" aria-label="Bukti Deteksi">
        <div class="sw-evidence-head">
          <div>
            <span class="sw-evidence-overline">PRATINJAU</span>
            <h3>Bukti Deteksi</h3>
          </div>

          <button
            type="button"
            class="sw-evidence-close"
            id="swEvidenceCloseV4"
            aria-label="Tutup"
          >×</button>
        </div>

        <div class="sw-evidence-body">
          <img id="swEvidenceImageV4" src="" alt="Bukti deteksi" />
        </div>
      </div>`;

    document.body.appendChild(modal);

    modal.querySelector('#swEvidenceCloseV4').onclick = closeModal;
    modal.querySelector('[data-close-evidence="1"]').onclick = closeModal;

    return modal;
  }

  function openModal(src) {
    const modal = ensureModal();
    const img = modal.querySelector('#swEvidenceImageV4');

    img.src = src;
    modal.classList.add('is-open');
    document.body.classList.add('sw-evidence-open');
  }

  function closeModal() {
    const modal = document.getElementById('swEvidenceModalV4');
    if (!modal) return;

    modal.classList.remove('is-open');
    document.body.classList.remove('sw-evidence-open');
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  function identifyTable(table) {
    const headers = [...table.querySelectorAll('thead th')]
      .map(th => norm(th.textContent));

    if (!headers.length) return null;

    const isApd =
      headers.some(h => h.includes('lokasi')) ||
      headers.some(h => h.includes('deteksi apd'));

    const isShip =
      headers.some(h => h.includes('kapal / pelabuhan')) ||
      headers.some(h => h === 'aktivitas');

    if (isApd) return 'apd';
    if (isShip) return 'ship';

    return null;
  }

  function ensureNoColumn(table) {
    const headerRow = table.querySelector('thead tr');
    if (!headerRow) return;

    const headers = [...headerRow.querySelectorAll('th')]
      .map(th => norm(th.textContent));

    if (!headers.includes('no')) {
      const th = document.createElement('th');
      th.className = 'sw-no-head';
      th.textContent = 'NO';
      headerRow.insertBefore(th, headerRow.firstElementChild);
    }

    [...table.querySelectorAll('tbody tr')].forEach((tr, index) => {
      if (tr.querySelector('.sw-no-cell')) return;

      const td = document.createElement('td');
      td.className = 'sw-no-cell';
      td.textContent = String(index + 1);
      tr.insertBefore(td, tr.firstElementChild);
    });
  }

  function ensureEvidenceColumn(table, type) {
    const headerRow = table.querySelector('thead tr');
    if (!headerRow) return;

    const headers = [...headerRow.querySelectorAll('th')]
      .map(th => norm(th.textContent));

    if (!headers.includes('bukti')) {
      const th = document.createElement('th');
      th.className = 'sw-proof-head';
      th.textContent = 'BUKTI';
      headerRow.appendChild(th);
    }

    const images = type === 'apd' ? APD_IMAGES : SHIP_IMAGES;
    const label = type === 'apd' ? 'Screenshot APD' : 'Screenshot Kapal';

    [...table.querySelectorAll('tbody tr')].forEach((tr, index) => {
      let cell = tr.querySelector('.sw-proof-cell-v4');

      if (!cell) {
        cell = document.createElement('td');
        cell.className = 'sw-proof-cell-v4';

        const src = images[index % images.length];

        cell.innerHTML = `
          <button
            type="button"
            class="sw-proof-thumb-v4"
            title="Lihat bukti deteksi"
            data-evidence-src="${src}"
          >
            <img src="${src}" alt="${label} ${index + 1}">
            <span class="sw-proof-eye-v4" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/>
                <circle cx="12" cy="12" r="2.5"/>
              </svg>
            </span>
          </button>`;

        tr.appendChild(cell);
      }

      const btn = cell.querySelector('.sw-proof-thumb-v4');
      if (btn && !btn.dataset.boundEvidence) {
        btn.dataset.boundEvidence = '1';
        btn.onclick = () => openModal(btn.dataset.evidenceSrc);
      }
    });
  }

  function renumber(table) {
    [...table.querySelectorAll('tbody tr')].forEach((tr, index) => {
      const no = tr.querySelector('.sw-no-cell');
      if (no) no.textContent = String(index + 1);
    });
  }

  function enhanceTable(table) {
    const type = identifyTable(table);
    if (!type) return;

    ensureNoColumn(table);
    ensureEvidenceColumn(table, type);
    renumber(table);

    table.classList.add('sw-report-enhanced-v4');
  }

  function run() {
    const content = document.getElementById('content');
    if (!content) return;

    content.querySelectorAll('table').forEach(enhanceTable);
  }

  const queue = () => requestAnimationFrame(run);

  window.addEventListener('load', queue);

  const observer = new MutationObserver(queue);
  const __observerTarget = document.getElementById("content");
  if (__observerTarget) {
    observer.observe(__observerTarget, { childList: true });
  }
})();
/* ===== END TERTIB REPORT NO + MODAL V4 ===== */


/* ===== TERTIB_CLEAN_PROOF_DCU_SHIP_V5 ===== */
(function () {
  if (window.__tertibCleanProofDcuV5) return;
  window.__tertibCleanProofDcuV5 = true;

  const DCU_SHIPS = [
    'Kapal Princess Naomi',
    'Kapal Transko Andalas',
    'Kapal Transko Celebes',
    'Kapal Transko Moloko'
  ];

  function norm(v) {
    return String(v || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  /* =========================================================
     1. RAPIIKAN BUKTI APD / KAPAL
     Buang thumbnail lama, pertahankan thumbnail V4 + modal.
  ========================================================= */

  function cleanReportProof() {
    const content = document.getElementById('content');
    if (!content) return;

    content.querySelectorAll('table').forEach(table => {
      const headers = [...table.querySelectorAll('thead th')]
        .map(th => norm(th.textContent));

      const isApd =
        headers.some(x => x.includes('lokasi')) ||
        headers.some(x => x.includes('deteksi apd'));

      const isShip =
        headers.some(x => x.includes('kapal / pelabuhan')) ||
        headers.some(x => x === 'aktivitas');

      if (!isApd && !isShip) return;

      /* Pastikan header BUKTI hanya satu */
      const proofHeaders = [...table.querySelectorAll('thead th')]
        .filter(th => norm(th.textContent) === 'bukti');

      proofHeaders.slice(1).forEach(th => th.remove());

      /* Pastikan NO hanya satu */
      const noHeaders = [...table.querySelectorAll('thead th')]
        .filter(th => norm(th.textContent) === 'no');

      noHeaders.slice(1).forEach(th => th.remove());

      table.querySelectorAll('tbody tr').forEach((tr, rowIndex) => {

        /*
          Cari semua cell yang mengandung bukti.
          Thumbnail V4 adalah yang ingin kita pertahankan.
        */
        const proofCells = [...tr.querySelectorAll('td')]
          .filter(td =>
            td.querySelector(
              '.sw-proof-thumb, ' +
              '.sw-proof-thumb-v4, ' +
              '.sw-r-proof, ' +
              '.sw-proof-thumb-v4 img, ' +
              'img[src*="/assets/report-dummy/"]'
            )
          );

        if (proofCells.length > 1) {
          /*
            Prioritas pertahankan cell V4,
            karena V4 sudah terhubung dengan modal preview.
          */
          let keep =
            proofCells.find(td =>
              td.classList.contains('sw-proof-cell-v4')
            );

          if (!keep) {
            keep = proofCells.find(td =>
              td.querySelector('.sw-proof-thumb-v4')
            );
          }

          if (!keep) {
            keep = proofCells[proofCells.length - 1];
          }

          proofCells.forEach(td => {
            if (td !== keep) td.remove();
          });
        }

        /* Nomor ulang */
        const noCell = tr.querySelector('.sw-no-cell');

        if (noCell) {
          noCell.textContent = String(rowIndex + 1);
        }
      });
    });
  }


  /* =========================================================
     2. PILIH KAPAL SEBELUM OCR DCU
  ========================================================= */

  function shipOptions(includeAll = false) {
    return `
      ${includeAll ? '<option value="">Semua kapal</option>' :
                     '<option value="">Pilih kapal</option>'}
      ${DCU_SHIPS.map(ship =>
        `<option value="${ship}">${ship}</option>`
      ).join('')}
    `;
  }


  function addDcuShipSelector() {
    const content = document.getElementById('content');
    if (!content) return;

    const text = norm(content.textContent);

    if (
      !text.includes('digitalisasi form dcu') &&
      !text.includes('pemeriksaan kesehatan')
    ) {
      return;
    }

    const upload = content.querySelector('.sw-ocr-upload');

    if (upload && !document.getElementById('dcuUploadShip')) {

      const field = document.createElement('label');

      field.className = 'sw-dcu-ship-field';

      field.innerHTML = `
        <span>PILIH KAPAL</span>

        <select id="dcuUploadShip">
          ${shipOptions(false)}
        </select>
      `;

      const actions = upload.querySelector('.sw-ocr-actions');

      if (actions) {
        upload.insertBefore(field, actions);
      } else {
        upload.appendChild(field);
      }
    }


    /* =====================================================
       FILTER KAPAL DI HASIL DCU
    ===================================================== */

    const dcuHead = content.querySelector('.sw-dcu-head');

    if (dcuHead && !document.getElementById('dcuShipFilter')) {

      const select = document.createElement('select');

      select.id = 'dcuShipFilter';
      select.className = 'sw-dcu-filter-select';

      select.innerHTML = shipOptions(true);

      const search = dcuHead.querySelector('.search-box');

      if (search) {
        search.parentElement.insertBefore(select, search);
      } else {
        dcuHead.appendChild(select);
      }

      select.addEventListener('change', filterDcuTable);
    }


    /* =====================================================
       WAJIB PILIH KAPAL SEBELUM PROSES OCR
    ===================================================== */

    const button = document.getElementById('runDcuOcr');

    if (button && !button.dataset.shipCheckV5) {

      button.dataset.shipCheckV5 = '1';

      button.addEventListener(
        'click',
        function (event) {

          const ship =
            document.getElementById('dcuUploadShip')?.value;

          if (!ship) {
            event.preventDefault();
            event.stopImmediatePropagation();

            if (typeof toast === 'function') {
              toast('Pilih kapal terlebih dahulu sebelum proses OCR.');
            } else {
              alert('Pilih kapal terlebih dahulu.');
            }

            return false;
          }

          localStorage.setItem(
            'tertib_dcu_selected_ship',
            ship
          );
        },
        true
      );
    }
  }


  /* =========================================================
     3. FILTER TABEL DCU BERDASARKAN KAPAL
  ========================================================= */

  function filterDcuTable() {

    const select =
      document.getElementById('dcuShipFilter');

    if (!select) return;

    const selected = norm(select.value);

    const table =
      document.querySelector('.sw-dcu-table');

    if (!table) return;

    const headers =
      [...table.querySelectorAll('thead th')]
        .map(th => norm(th.textContent));

    let locationIndex =
      headers.findIndex(h =>
        h === 'lokasi' ||
        h.includes('kapal')
      );

    table.querySelectorAll('tbody tr').forEach(tr => {

      if (!selected) {
        tr.style.display = '';
        return;
      }

      const cells = [...tr.querySelectorAll('td')];

      let text = '';

      if (
        locationIndex >= 0 &&
        cells[locationIndex]
      ) {
        text = norm(cells[locationIndex].textContent);
      } else {
        text = norm(tr.textContent);
      }

      tr.style.display =
        text.includes(selected) ? '' : 'none';
    });
  }


  /* =========================================================
     LOOP FIX
  ========================================================= */

  function run() {
    cleanReportProof();
    addDcuShipSelector();
  }

  const queue = () =>
    requestAnimationFrame(run);

  window.addEventListener('load', queue);

  const observer =
    new MutationObserver(queue);

  const __observerTarget = document.getElementById("content");
  if (__observerTarget) {
    observer.observe(__observerTarget, { childList: true });
  }

})();
 /* ===== END TERTIB_CLEAN_PROOF_DCU_SHIP_V5 ===== */



/* ===== TERTIB_REPORT_STATUS_COLOR_V1 ===== */
(function () {
  if (window.__tertibReportStatusColorV1) return;
  window.__tertibReportStatusColorV1 = true;

  function norm(v) {
    return String(v || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function severity(text) {
    const t = norm(text);

    /* MERAH */
    if (
      t.includes('berbahaya') ||
      t.includes('bahaya') ||
      t.includes('kritis') ||
      t.includes('perlu tindak lanjut') ||
      t.includes('tidak aman')
    ) {
      return 'danger';
    }

    /* ORANYE */
    if (
      t.includes('perlu observasi') ||
      t.includes('observasi')
    ) {
      return 'observe';
    }

    /* KUNING */
    if (
      t.includes('perlu perhatian') ||
      t.includes('pantau') ||
      t.includes('monitoring')
    ) {
      return 'warning';
    }

    /* HIJAU */
    if (
      t.includes('aman') ||
      t.includes('terdeteksi') ||
      t.includes('selesai') ||
      t.includes('layak bekerja') ||
      t.includes('normal')
    ) {
      return 'safe';
    }

    return 'neutral';
  }

  function applyReportStatus() {
    const content = document.getElementById('content');
    if (!content) return;

    content.querySelectorAll('table').forEach(table => {
      const headers = [...table.querySelectorAll('thead th')]
        .map(th => norm(th.textContent));

      const statusIndex = headers.findIndex(h => h === 'status');

      if (statusIndex < 0) return;

      table.querySelectorAll('tbody tr').forEach(tr => {
        const cells = [...tr.querySelectorAll('td')];
        const cell = cells[statusIndex];

        if (!cell) return;

        const text = norm(cell.textContent);
        if (!text) return;

        const level = severity(text);

        let badge =
          cell.querySelector(
            '.status-chip, .dcu-status, .report-status, span'
          );

        if (!badge) {
          const raw = cell.textContent.trim();

          cell.innerHTML = `
            <span class="report-status">
              <i></i>
              ${raw}
            </span>
          `;

          badge = cell.querySelector('.report-status');
        }

        badge.classList.remove(
          'report-status-safe',
          'report-status-warning',
          'report-status-observe',
          'report-status-danger',
          'report-status-neutral'
        );

        badge.classList.add(
          'report-status',
          `report-status-${level}`
        );

        if (!badge.querySelector('i')) {
          const dot = document.createElement('i');
          badge.insertBefore(dot, badge.firstChild);
        }
      });
    });
  }

  const run = () =>
    requestAnimationFrame(applyReportStatus);

  window.addEventListener('load', run);

  const observer =
    new MutationObserver(run);

  const __observerTarget = document.getElementById("content");
  if (__observerTarget) {
    observer.observe(__observerTarget, { childList: true });
  }

})();
/* ===== END TERTIB_REPORT_STATUS_COLOR_V1 ===== */




/* ===== TERTIB_HEALTH_PORTAL_V7 ===== */
(function () {
  if (window.__tertibHealthPortalV7) return;
  window.__tertibHealthPortalV7 = true;

  function norm(v) {
    return String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function statusLevel(text) {
    const t = norm(text);

    if (
      t.includes('berbahaya') ||
      t.includes('bahaya') ||
      t.includes('kritis') ||
      t.includes('perlu tindak lanjut')
    ) return 'danger';

    if (
      t.includes('perlu observasi') ||
      t.includes('observasi')
    ) return 'observe';

    if (
      t.includes('perlu perhatian') ||
      t.includes('pantau')
    ) return 'warning';

    if (
      t.includes('layak bekerja') ||
      t.includes('aman') ||
      t.includes('normal') ||
      t.includes('terdeteksi')
    ) return 'safe';

    return 'neutral';
  }

  function parseDateOnly(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;

    // dukung 28/09/2026 06:45 atau 28-09-2026
    const m = raw.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (!m) return null;

    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);

    const dt = new Date(y, mo - 1, d);
    if (Number.isNaN(dt.getTime())) return null;
    return dt;
  }

  function formatTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function healthContext() {
    const content = document.getElementById('content');
    if (!content) return null;

    const pageText = norm(content.textContent);
    if (
      !pageText.includes('pemeriksaan kesehatan harian') &&
      !pageText.includes('digitalisasi form dcu')
    ) return null;

    const ocrPanel = content.querySelector('.sw-ocr-panel');
    const dcuPanel = content.querySelector('.sw-dcu-panel');
    const dcuTable = content.querySelector('.sw-dcu-table');

    if (!ocrPanel || !dcuPanel || !dcuTable) return null;

    return { content, ocrPanel, dcuPanel, dcuTable };
  }

  function ensurePortalLayout(ctx) {
    let portal = ctx.content.querySelector('.sw-health-portal-v7');
    if (portal) return portal;

    portal = document.createElement('div');
    portal.className = 'sw-health-portal-v7';
    portal.innerHTML = `
      <section class="sw-health-hero">
        <div class="sw-health-hero-copy">
          <span class="sw-health-overline">KESEHATAN</span>
          <h2>Pemeriksaan Kesehatan Harian</h2>
          <p>
            Pantau hasil pemeriksaan normal, perlu perhatian, observasi,
            dan tindak lanjut dari seluruh kapal secara lebih ringkas.
          </p>
        </div>

        <div class="sw-health-hero-actions">
          <button type="button" class="sw-health-open-ocr">
            Buka Pemeriksaan Harian
          </button>
        </div>
      </section>

      <section class="sw-health-stats">
        <article class="sw-stat-card sw-stat-total">
          <span class="sw-stat-label">TOTAL PEMERIKSAAN</span>
          <strong id="swHealthStatTotal">0</strong>
          <small>Dalam rentang filter</small>
        </article>

        <article class="sw-stat-card sw-stat-safe">
          <span class="sw-stat-label">NORMAL</span>
          <strong id="swHealthStatSafe">0</strong>
          <small>Layak Bekerja</small>
        </article>

        <article class="sw-stat-card sw-stat-warning">
          <span class="sw-stat-label">PERLU PERHATIAN</span>
          <strong id="swHealthStatWarning">0</strong>
          <small>Pemantauan awal</small>
        </article>

        <article class="sw-stat-card sw-stat-danger">
          <span class="sw-stat-label">TINDAK LANJUT</span>
          <strong id="swHealthStatDanger">0</strong>
          <small>Prioritas merah</small>
        </article>

        <article class="sw-stat-card sw-stat-complaint">
          <span class="sw-stat-label">ADA KELUHAN</span>
          <strong id="swHealthStatComplaint">0</strong>
          <small>Keluhan tercatat</small>
        </article>
      </section>

      <section class="sw-health-filters">
        <div class="sw-health-filter-grid">
          <label class="sw-health-filter-item">
            <span>DARI TANGGAL</span>
            <input type="date" id="swHealthFromDate">
          </label>

          <label class="sw-health-filter-item">
            <span>SAMPAI TANGGAL</span>
            <input type="date" id="swHealthToDate">
          </label>

          <label class="sw-health-filter-item">
            <span>LOKASI / KAPAL</span>
            <select id="swHealthShipFilter">
              <option value="">Semua Lokasi</option>
            </select>
          </label>

          <label class="sw-health-filter-item">
            <span>STATUS</span>
            <select id="swHealthStatusFilter">
              <option value="">Semua Status</option>
              <option value="safe">Normal</option>
              <option value="warning">Perlu Perhatian</option>
              <option value="observe">Perlu Observasi</option>
              <option value="danger">Tindak Lanjut</option>
            </select>
          </label>

          <label class="sw-health-filter-item sw-health-filter-search">
            <span>CARI</span>
            <div class="sw-health-search-wrap">
              <input
                type="text"
                id="swHealthSearch"
                placeholder="Nama, jabatan, kapal..."
              >
              <button type="button" id="swHealthResetFilter">Atur Ulang</button>
            </div>
          </label>
        </div>
      </section>

      <section class="sw-health-ocr-wrap"></section>
      <section class="sw-health-results-wrap"></section>
    `;

    const firstPanel = ctx.ocrPanel;
    ctx.content.insertBefore(portal, firstPanel);

    portal.querySelector('.sw-health-ocr-wrap').appendChild(ctx.ocrPanel);
    portal.querySelector('.sw-health-results-wrap').appendChild(ctx.dcuPanel);

    const today = formatTodayISO();
    portal.querySelector('#swHealthFromDate').value = today;
    portal.querySelector('#swHealthToDate').value = today;

    portal.querySelector('.sw-health-open-ocr').onclick = () => {
      ctx.ocrPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    [
      '#swHealthFromDate',
      '#swHealthToDate',
      '#swHealthShipFilter',
      '#swHealthStatusFilter',
      '#swHealthSearch'
    ].forEach(sel => {
      const el = portal.querySelector(sel);
      if (el) {
        el.addEventListener('input', applyFilters);
        el.addEventListener('change', applyFilters);
      }
    });

    const resetBtn = portal.querySelector('#swHealthResetFilter');
    if (resetBtn) {
      resetBtn.onclick = () => {
        portal.querySelector('#swHealthFromDate').value = today;
        portal.querySelector('#swHealthToDate').value = today;
        portal.querySelector('#swHealthShipFilter').value = '';
        portal.querySelector('#swHealthStatusFilter').value = '';
        portal.querySelector('#swHealthSearch').value = '';
        applyFilters();
      };
    }

    return portal;
  }

  function syncShipOptions(ctx, portal) {
    const select = portal.querySelector('#swHealthShipFilter');
    if (!select) return;

    const rows = [...ctx.dcuTable.querySelectorAll('tbody tr')];
    const values = new Set();

    rows.forEach(tr => {
      const cells = tr.querySelectorAll('td');
      const ship = cells[9] ? cells[9].textContent.trim() : '';
      if (ship) values.add(ship);
    });

    const current = select.value;
    select.innerHTML =
      '<option value="">Semua Lokasi</option>' +
      [...values].sort().map(v =>
        `<option value="${v}">${v}</option>`
      ).join('');

    if ([...select.options].some(opt => opt.value === current)) {
      select.value = current;
    }
  }

  function healthRows(ctx) {
    return [...ctx.dcuTable.querySelectorAll('tbody tr')].map(tr => {
      const cells = [...tr.querySelectorAll('td')];

      return {
        tr,
        noCell: cells[0] || null,
        name: cells[1] ? cells[1].textContent.trim() : '',
        position: cells[2] ? cells[2].textContent.trim() : '',
        weight: cells[3] ? cells[3].textContent.trim() : '',
        temp: cells[4] ? cells[4].textContent.trim() : '',
        spo2: cells[5] ? cells[5].textContent.trim() : '',
        bp: cells[6] ? cells[6].textContent.trim() : '',
        complaint: cells[7] ? cells[7].textContent.trim() : '',
        medicine: cells[8] ? cells[8].textContent.trim() : '',
        ship: cells[9] ? cells[9].textContent.trim() : '',
        time: cells[10] ? cells[10].textContent.trim() : '',
        status: cells[12] ? cells[12].textContent.trim() :
                (cells[11] ? cells[11].textContent.trim() : '')
      };
    });
  }

  function applyFilters() {
    const ctx = healthContext();
    if (!ctx) return;

    const portal = ensurePortalLayout(ctx);
    syncShipOptions(ctx, portal);

    const fromVal = portal.querySelector('#swHealthFromDate')?.value || '';
    const toVal = portal.querySelector('#swHealthToDate')?.value || '';
    const shipVal = norm(portal.querySelector('#swHealthShipFilter')?.value || '');
    const statusVal = norm(portal.querySelector('#swHealthStatusFilter')?.value || '');
    const searchVal = norm(portal.querySelector('#swHealthSearch')?.value || '');

    const fromDate = fromVal ? new Date(fromVal + 'T00:00:00') : null;
    const toDate = toVal ? new Date(toVal + 'T23:59:59') : null;

    let total = 0;
    let safe = 0;
    let warning = 0;
    let danger = 0;
    let complaintCount = 0;

    const rows = healthRows(ctx);

    rows.forEach((row, idx) => {
      const rowDate = parseDateOnly(row.time);
      const rowShip = norm(row.ship);
      const rowStatusLevel = statusLevel(row.status);
      const rowComplaint = norm(row.complaint);
      const rowSearch = norm([
        row.name, row.position, row.ship, row.status,
        row.complaint, row.bp, row.spo2, row.temp
      ].join(' '));

      let visible = true;

      if (fromDate && rowDate && rowDate < fromDate) visible = false;
      if (toDate && rowDate && rowDate > toDate) visible = false;
      if (shipVal && rowShip !== shipVal) visible = false;
      if (statusVal && rowStatusLevel !== statusVal) visible = false;
      if (searchVal && !rowSearch.includes(searchVal)) visible = false;

      row.tr.style.display = visible ? '' : 'none';

      if (visible) {
        total += 1;

        if (rowStatusLevel === 'safe') safe += 1;
        if (rowStatusLevel === 'warning' || rowStatusLevel === 'observe') warning += 1;
        if (rowStatusLevel === 'danger') danger += 1;

        if (
          rowComplaint &&
          rowComplaint !== '-' &&
          rowComplaint !== 'tidak ada'
        ) {
          complaintCount += 1;
        }
      }
    });

    let no = 1;
    rows.forEach(row => {
      if (row.tr.style.display === 'none') return;
      const firstTd = row.tr.querySelector('td');
      if (firstTd) firstTd.textContent = String(no++);
    });

    const setText = (sel, val) => {
      const el = portal.querySelector(sel);
      if (el) el.textContent = String(val);
    };

    setText('#swHealthStatTotal', total);
    setText('#swHealthStatSafe', safe);
    setText('#swHealthStatWarning', warning);
    setText('#swHealthStatDanger', danger);
    setText('#swHealthStatComplaint', complaintCount);

    enhanceResultsHead(ctx, total);
  }

  function enhanceResultsHead(ctx, count) {
    const head = ctx.dcuPanel.querySelector('.panel-head');
    if (!head) return;

    if (!head.querySelector('.sw-health-head-copy')) {
      head.innerHTML = `
        <div class="sw-health-head-copy">
          <span class="section-overline">HASIL PEMERIKSAAN</span>
          <h3>Laporan Kesehatan Harian</h3>
          <p>Merah berarti perlu tindak lanjut. Kuning berarti perlu perhatian dan monitoring.</p>
        </div>
        <div class="sw-health-head-side">
          <span class="sw-health-result-badge">0 data</span>
        </div>
      `;
    }

    const badge = head.querySelector('.sw-health-result-badge');
    if (badge) badge.textContent = `${count} data`;
  }

  function cleanupOldHealthControls(ctx) {
    const oldActions = ctx.dcuPanel.querySelector('.sw-dcu-filter-actions');
    if (oldActions) oldActions.style.display = 'none';
  }

  function run() {
    const ctx = healthContext();
    if (!ctx) return;

    ensurePortalLayout(ctx);
    cleanupOldHealthControls(ctx);
    applyFilters();
  }

  const queue = () => requestAnimationFrame(run);

  window.addEventListener('load', queue);

  const observer = new MutationObserver(queue);
  const __observerTarget = document.getElementById("content");
  if (__observerTarget) {
    observer.observe(__observerTarget, { childList: true });
  }
})();
 /* ===== END TERTIB_HEALTH_PORTAL_V7 ===== */





/* ===== TERTIB_HEALTH_TWO_SCREEN_V8 ===== */
(function () {
  if (window.__tertibHealthTwoScreenV8) return;
  window.__tertibHealthTwoScreenV8 = true;

  let healthMode = 'report';

  function norm(v) {
    return String(v || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function getHealthParts() {
    const content = document.getElementById('content');
    if (!content) return null;

    const text = norm(content.textContent);

    if (
      !text.includes('pemeriksaan kesehatan harian') &&
      !text.includes('digitalisasi form dcu')
    ) return null;

    const portal = content.querySelector('.sw-health-portal-v7');
    if (!portal) return null;

    const hero = portal.querySelector('.sw-health-hero');
    const stats = portal.querySelector('.sw-health-stats');
    const filters = portal.querySelector('.sw-health-filters');
    const ocrWrap = portal.querySelector('.sw-health-ocr-wrap');
    const resultWrap = portal.querySelector('.sw-health-results-wrap');

    if (!hero || !stats || !filters || !ocrWrap || !resultWrap) {
      return null;
    }

    return {
      content,
      portal,
      hero,
      stats,
      filters,
      ocrWrap,
      resultWrap
    };
  }

  function ensureInputHeader(parts) {
    let header = parts.portal.querySelector('.sw-health-input-header');

    if (header) return header;

    header = document.createElement('section');
    header.className = 'sw-health-input-header';

    header.innerHTML = `
      <div>
        <span class="sw-health-input-overline">
          DAILY CHECK UP
        </span>

        <h2>Pemeriksaan Kesehatan Harian</h2>

        <p>
          Pilih kapal, unggah form DCU, lalu proses OCR
          untuk mengubah hasil pemeriksaan menjadi data digital.
        </p>
      </div>

      <button
        type="button"
        class="sw-health-back-report"
      >
        ← Kembali ke Laporan
      </button>
    `;

    parts.portal.insertBefore(
      header,
      parts.ocrWrap
    );

    header
      .querySelector('.sw-health-back-report')
      .onclick = () => {
        healthMode = 'report';
        applyMode();
        window.scrollTo({
          top: 0,
          behavior: 'smooth'
        });
      };

    return header;
  }


  function reportMode(parts) {
    const inputHeader =
      ensureInputHeader(parts);

    parts.hero.style.display = '';
    parts.stats.style.display = '';
    parts.filters.style.display = '';
    parts.resultWrap.style.display = '';

    parts.ocrWrap.style.display = 'none';
    inputHeader.style.display = 'none';

    const openBtn =
      parts.hero.querySelector(
        '.sw-health-open-ocr'
      );

    if (openBtn) {
      openBtn.textContent =
        'Buka Pemeriksaan Harian';

      openBtn.onclick = () => {
        healthMode = 'input';
        applyMode();

        window.scrollTo({
          top: 0,
          behavior: 'smooth'
        });
      };
    }
  }


  function inputMode(parts) {
    const inputHeader =
      ensureInputHeader(parts);

    parts.hero.style.display = 'none';
    parts.stats.style.display = 'none';
    parts.filters.style.display = 'none';
    parts.resultWrap.style.display = 'none';

    inputHeader.style.display = '';
    parts.ocrWrap.style.display = '';
  }


  function applyMode() {
    const parts = getHealthParts();
    if (!parts) return;

    if (healthMode === 'input') {
      inputMode(parts);
    } else {
      reportMode(parts);
    }
  }


  function run() {
    const parts = getHealthParts();
    if (!parts) return;

    applyMode();
  }

  window.addEventListener(
    'load',
    () => requestAnimationFrame(run)
  );

  const observer =
    new MutationObserver(
      () => requestAnimationFrame(run)
    );

  const __observerTarget = document.getElementById("content");
  if (__observerTarget) {
    observer.observe(__observerTarget, { childList: true });
  }

})();
/* ===== END TERTIB_HEALTH_TWO_SCREEN_V8 ===== */


/* ===== HEALTH SPLIT SCREEN LIGHT V10 ===== */
(function () {
  if (window.__healthSplitLightV10) return;
  window.__healthSplitLightV10 = true;

  let healthScreen = 'report';

  function norm(v) {
    return String(v || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function isHealthPage() {
    const content = document.getElementById('content');
    if (!content) return false;

    const t = norm(content.textContent);

    return (
      t.includes('pemeriksaan kesehatan harian') ||
      t.includes('digitalisasi form dcu')
    );
  }

  function getParts() {
    const content = document.getElementById('content');
    if (!content || !isHealthPage()) return null;

    const ocr = content.querySelector('.sw-ocr-panel');
    const result = content.querySelector('.sw-dcu-panel');

    if (!ocr || !result) return null;

    return { content, ocr, result };
  }

  function ensureLayout() {
    const parts = getParts();
    if (!parts) return null;

    let shell = parts.content.querySelector('.health-v10-shell');

    if (!shell) {
      shell = document.createElement('div');
      shell.className = 'health-v10-shell';

      shell.innerHTML = `
        <section class="health-v10-report-top">

          <section class="health-v10-hero">
            <div>
              <span class="health-v10-overline">KESEHATAN</span>

              <h2>Laporan Kesehatan Harian</h2>

              <p>
                Pantau kondisi kesehatan awak kapal dari seluruh kapal,
                termasuk hasil normal, perhatian, observasi,
                dan tindak lanjut.
              </p>
            </div>

            <button
              type="button"
              class="health-v10-open-input">
              Buka Pemeriksaan Harian
            </button>
          </section>

          <section class="health-v10-stats">
            <article class="health-v10-stat total">
              <span>TOTAL PEMERIKSAAN</span>
              <strong data-hstat="total">0</strong>
              <small>Data pemeriksaan</small>
            </article>

            <article class="health-v10-stat safe">
              <span>NORMAL</span>
              <strong data-hstat="safe">0</strong>
              <small>Layak Bekerja</small>
            </article>

            <article class="health-v10-stat warning">
              <span>PERLU PERHATIAN</span>
              <strong data-hstat="warning">0</strong>
              <small>Pemantauan</small>
            </article>

            <article class="health-v10-stat danger">
              <span>TINDAK LANJUT</span>
              <strong data-hstat="danger">0</strong>
              <small>Prioritas</small>
            </article>

            <article class="health-v10-stat complaint">
              <span>ADA KELUHAN</span>
              <strong data-hstat="complaint">0</strong>
              <small>Keluhan tercatat</small>
            </article>
          </section>

          <section class="health-v10-filter">
            <label>
              <span>DARI TANGGAL</span>
              <input type="date" data-hfilter="from">
            </label>

            <label>
              <span>SAMPAI TANGGAL</span>
              <input type="date" data-hfilter="to">
            </label>

            <label>
              <span>KAPAL</span>
              <select data-hfilter="ship">
                <option value="">Semua kapal</option>
              </select>
            </label>

            <label>
              <span>STATUS</span>
              <select data-hfilter="status">
                <option value="">Semua status</option>
                <option value="safe">Normal</option>
                <option value="warning">Perlu Perhatian</option>
                <option value="observe">Perlu Observasi</option>
                <option value="danger">Tindak Lanjut</option>
              </select>
            </label>

            <label class="health-v10-search">
              <span>CARI</span>

              <input
                type="search"
                data-hfilter="search"
                placeholder="Nama, jabatan, kapal...">
            </label>
          </section>

        </section>

        <section class="health-v10-input-top">
          <div>
            <span class="health-v10-overline">
              DAILY CHECK UP
            </span>

            <h2>Pemeriksaan Kesehatan Harian</h2>

            <p>
              Pilih kapal dan unggah form DCU untuk proses OCR.
            </p>
          </div>

          <button
            type="button"
            class="health-v10-back">
            ← Kembali ke Laporan
          </button>
        </section>

        <section class="health-v10-input"></section>

        <section class="health-v10-report"></section>
      `;

      parts.content.insertBefore(shell, parts.ocr);

      shell
        .querySelector('.health-v10-input')
        .appendChild(parts.ocr);

      shell
        .querySelector('.health-v10-report')
        .appendChild(parts.result);

      shell
        .querySelector('.health-v10-open-input')
        .onclick = function () {
          healthScreen = 'input';
          applyScreen();

          window.scrollTo({
            top: 0,
            behavior: 'smooth'
          });
        };

      shell
        .querySelector('.health-v10-back')
        .onclick = function () {
          healthScreen = 'report';
          applyScreen();

          window.scrollTo({
            top: 0,
            behavior: 'smooth'
          });
        };

      shell
        .querySelectorAll('[data-hfilter]')
        .forEach(el => {
          el.addEventListener(
            'input',
            updateReport
          );

          el.addEventListener(
            'change',
            updateReport
          );
        });

      /* hide filter/search lama dari card tabel */
      const oldActions =
        parts.result.querySelector(
          '.sw-dcu-filter-actions'
        );

      if (oldActions) {
        oldActions.style.display = 'none';
      }
    }

    return shell;
  }


  function level(text) {
    const t = norm(text);

    if (
      t.includes('berbahaya') ||
      t.includes('tindak lanjut') ||
      t.includes('kritis')
    ) return 'danger';

    if (
      t.includes('observasi')
    ) return 'observe';

    if (
      t.includes('perlu perhatian') ||
      t.includes('pantau')
    ) return 'warning';

    if (
      t.includes('layak bekerja') ||
      t.includes('normal') ||
      t.includes('aman')
    ) return 'safe';

    return 'neutral';
  }


  function updateReport() {
    const shell =
      document.querySelector('.health-v10-shell');

    if (!shell) return;

    const table =
      shell.querySelector('.sw-dcu-table');

    if (!table) return;

    const headers =
      [...table.querySelectorAll('thead th')]
        .map(x => norm(x.textContent));

    const find = (...keys) =>
      headers.findIndex(h =>
        keys.some(k =>
          h === k || h.includes(k)
        )
      );

    const ixName = find('nama');
    const ixJob = find('jabatan');
    const ixShip = find('kapal', 'lokasi');
    const ixComplaint = find('keluhan');
    const ixStatus = find('status');

    const shipSelect =
      shell.querySelector(
        '[data-hfilter="ship"]'
      );

    const oldShip =
      shipSelect?.value || '';

    const ships = new Set();

    [...table.querySelectorAll('tbody tr')]
      .forEach(tr => {
        const td = tr.querySelectorAll('td');

        if (
          ixShip >= 0 &&
          td[ixShip]
        ) {
          const ship =
            td[ixShip].textContent.trim();

          if (ship) ships.add(ship);
        }
      });

    if (shipSelect) {
      shipSelect.innerHTML =
        `<option value="">Semua kapal</option>` +
        [...ships]
          .sort()
          .map(v =>
            `<option value="${v}">${v}</option>`
          )
          .join('');

      if (
        [...shipSelect.options]
          .some(o => o.value === oldShip)
      ) {
        shipSelect.value = oldShip;
      }
    }

    const selectedShip =
      norm(
        shell.querySelector(
          '[data-hfilter="ship"]'
        )?.value
      );

    const selectedStatus =
      shell.querySelector(
        '[data-hfilter="status"]'
      )?.value || '';

    const q =
      norm(
        shell.querySelector(
          '[data-hfilter="search"]'
        )?.value
      );

    const stats = {
      total: 0,
      safe: 0,
      warning: 0,
      danger: 0,
      complaint: 0
    };

    let number = 1;

    [...table.querySelectorAll('tbody tr')]
      .forEach(tr => {
        const td =
          [...tr.querySelectorAll('td')];

        if (!td.length) return;

        const get = i =>
          i >= 0 && td[i]
            ? td[i].textContent.trim()
            : '';

        const ship =
          get(ixShip);

        const status =
          get(ixStatus);

        const complaint =
          get(ixComplaint);

        const rowLevel =
          level(status);

        const searchable =
          norm([
            get(ixName),
            get(ixJob),
            ship,
            status,
            complaint
          ].join(' '));

        let visible = true;

        if (
          selectedShip &&
          norm(ship) !== selectedShip
        ) visible = false;

        if (
          selectedStatus &&
          rowLevel !== selectedStatus
        ) visible = false;

        if (
          q &&
          !searchable.includes(q)
        ) visible = false;

        tr.style.display =
          visible ? '' : 'none';

        if (!visible) return;

        if (
          headers[0] === 'no' &&
          td[0]
        ) {
          td[0].textContent =
            String(number++);
        }

        stats.total++;

        if (rowLevel === 'safe')
          stats.safe++;

        if (
          rowLevel === 'warning' ||
          rowLevel === 'observe'
        )
          stats.warning++;

        if (rowLevel === 'danger')
          stats.danger++;

        const c = norm(complaint);

        if (
          c &&
          c !== '-' &&
          c !== 'tidak ada'
        ) {
          stats.complaint++;
        }
      });

    Object.entries(stats)
      .forEach(([key, value]) => {
        const el =
          shell.querySelector(
            `[data-hstat="${key}"]`
          );

        if (el)
          el.textContent = value;
      });
  }


  function applyScreen() {
    const shell =
      ensureLayout();

    if (!shell) return;

    const reportTop =
      shell.querySelector(
        '.health-v10-report-top'
      );

    const report =
      shell.querySelector(
        '.health-v10-report'
      );

    const inputTop =
      shell.querySelector(
        '.health-v10-input-top'
      );

    const input =
      shell.querySelector(
        '.health-v10-input'
      );

    const reportMode =
      healthScreen === 'report';

    reportTop.style.display =
      reportMode ? '' : 'none';

    report.style.display =
      reportMode ? '' : 'none';

    inputTop.style.display =
      reportMode ? 'none' : '';

    input.style.display =
      reportMode ? 'none' : '';

    if (reportMode)
      updateReport();
  }


  function initHealthV10() {
    if (!isHealthPage())
      return;

    ensureLayout();
    applyScreen();
  }


  /*
   * TANPA observer dan TANPA interval.
   * Hanya jalankan saat load / navigasi klik.
   */
  window.addEventListener(
    'load',
    () =>
      setTimeout(initHealthV10, 80)
  );

  document.addEventListener(
    'click',
    () => {
      setTimeout(initHealthV10, 80);
      setTimeout(initHealthV10, 220);
    }
  );

  initHealthV10();

})();
 /* ===== END HEALTH SPLIT SCREEN LIGHT V10 ===== */


/* ===== TERTIB UI V23 ===== */
(() => {
  if (window.__tertibV23Loaded) return;
  window.__tertibV23Loaded = true;

  const V23_APD_IMAGES = [
    '/assets/report-dummy/apd-01.svg',
    '/assets/report-dummy/apd-02.svg',
    '/assets/report-dummy/apd-03.svg',
    '/assets/report-dummy/apd-04.svg',
    '/assets/report-dummy/apd-05.svg',
    '/assets/report-dummy/apd-06.svg'
  ];

  const V23_SHIP_IMAGES = [
    '/assets/report-dummy/kapal-01.svg',
    '/assets/report-dummy/kapal-02.svg',
    '/assets/report-dummy/kapal-03.svg',
    '/assets/report-dummy/kapal-04.svg',
    '/assets/report-dummy/kapal-05.svg',
    '/assets/report-dummy/kapal-06.svg'
  ];

  const V23_ROUTE = {
    dashboard: '#/dashboard',
    live: '#/live-view',
    apd: '#/laporan-apd',
    ship: '#/laporan-kapal',
    health: '#/kesehatan-harian'
  };

  function v23Esc(v) {
    return String(v ?? '').replace(/[&<>'"]/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[c]));
  }

  function v23Norm(v) {
    return String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function v23SetUrl(page, sub = '') {
    const base = V23_ROUTE[page] || '#/dashboard';
    const hash = sub ? `${base}/${sub}` : base;

    try {
      history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
    } catch {}

    sessionStorage.setItem('swatch_last_page', page);
    sessionStorage.setItem('swatch_last_hash', hash);
  }

  function v23ClearTopAction() {
    document.querySelector('.v23-health-top-action')?.remove();
  }

  function v23HealthTopAction(label, handler) {
    v23ClearTopAction();

    const topbar = document.querySelector('.topbar');
    const actions = document.querySelector('.top-actions');
    if (!topbar || !actions) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'v23-health-top-action';
    btn.textContent = label;
    btn.onclick = handler;

    topbar.insertBefore(btn, actions);
  }

  function v23SetHeading(title, subtitle) {
    const t = document.getElementById('pageTitle');
    const s = document.getElementById('pageSubtitle');
    if (t) t.textContent = title;
    if (s) s.textContent = subtitle;
  }

  function v23StatusChip(text, kind = 'ok') {
    return `<span class="v23-status ${kind}"><i></i>${v23Esc(text)}</span>`;
  }

  function v23ReportStatus(text) {
    const t = v23Norm(text);
    if (/tindak|bahaya|gagal|tidak terdeteksi/.test(t)) return 'danger';
    if (/pantau|observasi|perhatian/.test(t)) return 'warn';
    return 'ok';
  }

  function v23ShortDate(v) {
    try {
      if (typeof shortDate === 'function') return shortDate(v);
    } catch {}
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v ?? '-');
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta'
    }).format(d).replace('.', ':');
  }

  function v23Conf(v) {
    try {
      if (typeof formatConf === 'function') return formatConf(v);
    } catch {}
    const n = Number(v);
    if (!Number.isFinite(n)) return String(v ?? '-');
    return `${(n <= 1 ? n * 100 : n).toFixed(1)}%`;
  }

  function v23DateOnly(v) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
  }

  function v23Unique(rows, getter) {
    return [...new Set(rows.map(getter).filter(Boolean))];
  }

  function v23Options(values, firstLabel) {
    return `<option value="">${v23Esc(firstLabel)}</option>` +
      values.map(v => `<option value="${v23Esc(v)}">${v23Esc(v)}</option>`).join('');
  }

  function v23EvidenceModal() {
    let modal = document.getElementById('v23EvidenceModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'v23EvidenceModal';
    modal.className = 'v23-evidence-modal';
    modal.innerHTML = `
      <div class="v23-evidence-dialog">
        <div class="v23-evidence-head">
          <div>
            <span>PRATINJAU</span>
            <strong id="v23EvidenceTitle">Bukti Deteksi</strong>
          </div>
          <button id="v23EvidenceClose" type="button">×</button>
        </div>
        <div class="v23-evidence-body">
          <img id="v23EvidenceImage" alt="Bukti deteksi">
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const close = () => modal.classList.remove('open');
    modal.querySelector('#v23EvidenceClose').onclick = close;
    modal.addEventListener('click', e => {
      if (e.target === modal) close();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') close();
    });

    return modal;
  }

  function v23OpenEvidence(src, title) {
    const modal = v23EvidenceModal();
    modal.querySelector('#v23EvidenceImage').src = src;
    modal.querySelector('#v23EvidenceTitle').textContent = title || 'Bukti Deteksi';
    modal.classList.add('open');
  }

  function v23EvidenceCell(src, alt, title) {
    return `
      <button class="v23-proof" type="button"
        data-proof="${v23Esc(src)}"
        data-proof-title="${v23Esc(title)}"
        aria-label="Lihat bukti">
        <img src="${v23Esc(src)}" alt="${v23Esc(alt)}">
        <span>👁</span>
      </button>
    `;
  }

  function v23BindEvidence(root) {
    root.querySelectorAll('[data-proof]').forEach(btn => {
      btn.onclick = () => v23OpenEvidence(
        btn.dataset.proof,
        btn.dataset.proofTitle || 'Bukti Deteksi'
      );
    });
  }

  function capstoneReportLocation(r) {
    const values = [r.camera_location, r.location, r.port_name,
      r.ship_name, r.area, r.camera?.location, r.camera?.ship_name];
    return values.find(v => typeof v === 'string' && v.trim() && v.trim() !== '-') || 'Belum tersedia';
  }

  function v23RenderReportTable(type, rows) {
    const apd = type === 'apd';

    if (apd) {
      return `
        <div class="v23-table-wrap">
          <table class="v23-table">
            <thead>
              <tr>
                <th>NO</th>
                <th>WAKTU</th>
                <th>KAMERA</th>
                <th>LOKASI</th>
                <th>DETEKSI APD</th>
                <th>TINGKAT KEYAKINAN</th>
                <th>STATUS</th>
                <th>BUKTI</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r, i) => {
                const proof = r._proof || '';
                const st = r.status || 'Aman';
                return `
                  <tr>
                    <td class="v23-no">${i + 1}</td>
                    <td>${v23Esc(v23ShortDate(r.detected_at || r.timestamp || r.created_at))}</td>
                    <td>${v23Esc(r.camera_name || r.camera || '-')}</td>
                    <td><strong>${v23Esc(capstoneReportLocation(r))}</strong></td>
                    <td>${v23Esc(r.label || r.detection || '-')}</td>
                    <td>${v23Esc(v23Conf(r.confidence))}</td>
                    <td>${v23StatusChip(st, v23ReportStatus(st))}</td>
                    <td>${proof ? v23EvidenceCell(proof, 'Bukti APD', `Bukti APD ${i + 1}`) : 'Tidak tersedia'}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    return `
      <div class="v23-table-wrap">
        <table class="v23-table">
          <thead>
            <tr>
              <th>NO</th>
              <th>WAKTU</th>
              <th>KAMERA</th>
              <th>KAPAL / PELABUHAN</th>
              <th>PERTAMINA</th>
              <th>NON-PERTAMINA</th>
              <th>TOTAL KAPAL</th>
              <th>STATUS</th>
              <th>BUKTI</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, i) => {
              const proof = r._proof || '';
              const st = r.status || 'Terdeteksi';
              return `
                <tr>
                  <td class="v23-no">${i + 1}</td>
                  <td>${v23Esc(v23ShortDate(r.detected_at || r.timestamp || r.created_at))}</td>
                  <td>${v23Esc(r.camera_name || r.camera || '-')}</td>
                  <td><strong>${v23Esc(capstoneReportLocation(r))}</strong></td>
                  <td>${Number(r.pertamina)||0} kapal</td>
                  <td>${Number(r.non_pertamina)||0} kapal</td>
                  <td><strong>${Number(r.total)||0} kapal</strong>${r.unknown ? `<small> (${Number(r.unknown)} belum terklasifikasi)</small>` : ''}</td>
                  <td>${v23StatusChip(st, v23ReportStatus(st))}</td>
                  <td>${(Array.isArray(r.proof_urls) && r.proof_urls.length) ? `<div style="display:flex;gap:4px;flex-wrap:wrap;max-width:240px">${r.proof_urls.map((u,j)=>v23EvidenceCell(u,'Bukti kapal',`Bukti deteksi ${j+1} / ${r.proof_urls.length}`)).join('')}</div>` : 'Tidak tersedia'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  loadReport = async function(type) {
    v23ClearTopAction();

    const apd = type === 'apd';
    const c = document.getElementById('content');
    if (!c) return;

    v23SetHeading(
      apd ? 'Laporan APD' : 'Laporan Kapal',
      apd
        ? 'Rekap kejadian kepatuhan alat pelindung diri.'
        : 'Rekap satu gambar per kamera. Setelah laporan tersimpan, deteksi kamera tersebut dijeda 5 menit.'
    );

    let rows = [];
    let dummy = false;
    let runs = [], error = '';

    try {
      const d = await api(apd ? '/api/events/?limit=500' : '/api/capstone-kapal/');
      if (!apd) runs = d.runs || [];
      const all = normalizeList(d, 'events', 'results');
      rows = all.filter(apd ? isApd : isShip);
      dummy = false;
    } catch (e) { error = e.message; }


    rows = rows.map((r, i) => ({
      ...r,
      _proof: r.thumbnail_url || ''
    }));

    const cameras = v23Unique(rows, r => r.camera_name || r.camera);
    const statuses = v23Unique(rows, r => r.status);

    c.innerHTML = `
      <section class="v23-report-card">
        <div class="v23-card-head">
          <div>
            <span>${apd ? 'DATA LAPORAN APD' : 'DATA LAPORAN KAPAL'}</span>
            <h2>${apd ? 'Data Laporan APD' : 'Data Laporan Kapal'}</h2>
          </div>

          <div class="v23-card-head-actions">
            <span class="v23-mode">${error ? 'GAGAL MEMUAT' : !rows.length ? 'BELUM ADA DATA' : apd ? 'DATA SISTEM' : 'REKAP CCTV LANGSUNG'}</span>
            <span class="v23-count" id="v23ReportCount">${rows.length} data</span>
            <button class="v23-export" id="v23ExportReport" type="button">Unduh Excel</button>
          </div>
        </div>

        <div class="v23-filter-grid">
          <label><span>DARI TANGGAL</span><input id="v23From" type="date"></label>
          <label><span>SAMPAI TANGGAL</span><input id="v23To" type="date"></label>
          <label><span>KAMERA</span><select id="v23Camera">${v23Options(cameras, 'Semua kamera')}</select></label>
          <label><span>STATUS</span><select id="v23Status">${v23Options(statuses, 'Semua status')}</select></label>
          <label class="v23-search">
            <span>CARI</span>
            <input id="v23Search" type="search"
              placeholder="${apd ? 'Nama lokasi, kamera...' : 'Nama kapal, pelabuhan, kamera...'}">
          </label>
          <div class="v23-filter-buttons">
            <button id="v23SearchBtn" class="primary" type="button">Cari</button>
            <button id="v23ResetBtn" type="button">Atur Ulang</button>
          </div>
        </div>

        <div id="v23ReportTable"></div>
      </section>
    `;

    const tableBox = document.getElementById('v23ReportTable');
    const count = document.getElementById('v23ReportCount');
    const from = document.getElementById('v23From');
    const to = document.getElementById('v23To');
    const camera = document.getElementById('v23Camera');
    const status = document.getElementById('v23Status');
    const search = document.getElementById('v23Search');

    const paint = () => {
      const q = v23Norm(search.value);
      const f = rows.filter(r => {
        const d = v23DateOnly(r.detected_at || r.timestamp || r.created_at);
        const okFrom = !from.value || !d || d >= from.value;
        const okTo = !to.value || !d || d <= to.value;
        const okCamera = !camera.value || String(r.camera_name || r.camera || '') === camera.value;
        const okStatus = !status.value || String(r.status || '') === status.value;
        const okSearch = !q || v23Norm(JSON.stringify(r) + " " + capstoneReportLocation(r)).includes(q);
        return okFrom && okTo && okCamera && okStatus && okSearch;
      });

      count.textContent = `${f.length} data`;
      tableBox.innerHTML = !f.length ? '<p style="padding:20px">'+v23Esc(error ? 'Gagal memuat hasil: '+error : 'Belum ada hasil deteksi pada filter ini.')+'</p>' : v23RenderReportTable(type, f);
      v23BindEvidence(tableBox);
    };

    document.getElementById('v23SearchBtn').onclick = paint;
    search.addEventListener('keydown', e => {
      if (e.key === 'Enter') paint();
    });

    document.getElementById('v23ResetBtn').onclick = () => {
      from.value = '';
      to.value = '';
      camera.value = '';
      status.value = '';
      search.value = '';
      paint();
    };

    camera.onchange = paint;
    status.onchange = paint;
    document.getElementById('v23ExportReport').onclick =
      () => window.open(apd ? '/api/reports/export/' : '/api/capstone-kapal/export/', '_blank');

    paint();
  };

  function capstoneVideoPanel(panel, runs, error) {
    if (!panel) return;
    panel.innerHTML = '<h2>Uji Deteksi Kapal — Pemutaran MSE</h2><p>Video rekaman uji, bukan kamera langsung. Interval laporan 5 menit per ID pelacakan.</p>';
    if(error || !runs.length) { const p=document.createElement('p'); p.textContent=error ? 'Gagal memuat: '+error : 'Belum ada video hasil uji.'; panel.append(p); return; }
    const select=document.createElement('select'); select.setAttribute('aria-label','Pilih video uji'); select.style.cssText='max-width:100%;padding:10px;margin:8px 8px 8px 0';
    for(const r of runs) { const o=document.createElement('option'); o.value=r.run; o.textContent=r.position+' | '+r.location+' | '+new Date(r.start).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}); select.append(o); }
    const play=document.createElement('button'); play.textContent='Putar hasil AI (MSE)'; play.className='v23-export';
    const info=document.createElement('p'); info.setAttribute('role','status');
    const video=document.createElement('video'); video.controls=true; video.playsInline=true; video.style.cssText='display:block;width:100%;max-width:960px;background:#111;max-height:540px';
    panel.append(select,play,info,video); let current=null;
    const stop=()=>{ if(current){current.controller.abort(); URL.revokeObjectURL(current.url); current=null;} video.pause(); video.removeAttribute('src'); video.load(); };
    const observer=new MutationObserver(()=>{if(!panel.isConnected){stop();observer.disconnect();}}); observer.observe(document.body,{childList:true,subtree:true});
    play.onclick=async()=>{
      stop(); const r=runs.find(x=>x.run===select.value); const mime='video/mp4; codecs="'+r.codec+'"';
      if(!window.MediaSource || !MediaSource.isTypeSupported(mime)){info.textContent='Browser tidak mendukung MSE '+r.codec;return;}
      const ms=new MediaSource(), controller=new AbortController(), url=URL.createObjectURL(ms); const session={controller,url}; current=session; video.src=url;
      info.textContent='Puncak '+r.peak+' kapal bersamaan | '+r.track_ids+' ID | '+r.processed+' frame AI | '+r.fps+' FPS | '+r.time_basis;
      try {
        await new Promise((ok,fail)=>{ms.addEventListener('sourceopen',ok,{once:true});controller.signal.addEventListener('abort',()=>fail(new Error('Dibatalkan')),{once:true});});
        const sb=ms.addSourceBuffer(mime); const append=buf=>new Promise((ok,fail)=>{const clean=()=>{sb.removeEventListener('updateend',done);sb.removeEventListener('error',bad);controller.signal.removeEventListener('abort',bad);};const done=()=>{clean();ok();};const bad=()=>{clean();fail(new Error('Fragmen tidak dapat diputar'));};sb.addEventListener('updateend',done,{once:true});sb.addEventListener('error',bad,{once:true});controller.signal.addEventListener('abort',bad,{once:true});try{sb.appendBuffer(buf);}catch(e){clean();fail(e);}});
        for(const name of ['init.mp4',...r.segments]) {if(controller.signal.aborted) return;const res=await fetch('/api/capstone-kapal/media/'+r.run+'/'+name+'/',{credentials:'same-origin',signal:controller.signal}); if(!res.ok) throw new Error('HTTP '+res.status); await append(await res.arrayBuffer());}
        if(ms.readyState==='open') ms.endOfStream(); if(current===session) video.play().catch(()=>{});
      } catch(e){if(current===session&&!controller.signal.aborted) info.textContent='Pemutaran MSE gagal: '+e.message;}
    };
  }

  /* CAPSTONE_APD_REPORT_V1: override APD only; original ship report remains intact. */
  const capstonePreviousReport = loadReport;
  loadReport = async function(type) {
    if (type !== 'apd') return capstonePreviousReport(type);
    v23ClearTopAction();
    const c = document.getElementById('content'); if (!c) return;
    v23SetHeading('Laporan APD','Rekap deteksi aktual person, safety helmet dan wearpack.');
    c.innerHTML = `<section class="v23-report-card" id="capApdReport"><div class="v23-card-head"><div><span>DATA SISTEM</span><h2>Data Laporan APD</h2></div><div class="v23-card-head-actions"><span class="v23-count" id="capApdCount">-</span><button class="v23-export" id="capApdReload" type="button">Muat ulang</button><button class="v23-export" id="capApdExport" type="button" disabled>Unduh CSV</button></div></div>
    <p style="padding:0 16px">Confidence minimum 50%. ID pekerja hanya lokal per sesi ByteTrack. Status hanya mencakup helm dan wearpack, bukan seluruh APD.</p>
    <div class="v23-filter-grid"><label><span>KAPAL</span><select id="capApdShip"><option value="">Semua kapal</option><option value="2">Patra Tunda 3153</option><option value="3">Patra Tunda 3001</option></select></label><label><span>KAMERA</span><select id="capApdCamera"><option value="">Semua kamera</option><option>Haluan</option><option>Buritan</option><option>Lambung Kiri</option><option>Lambung Kanan</option></select></label><label><span>STATUS</span><select id="capApdStatus"><option value="">Semua status</option><option>Perlu Tindak Lanjut</option><option>Helm dan wearpack terdeteksi</option><option>Belum terkonfirmasi</option></select></label><label><span>DARI TANGGAL</span><input type="date" id="capApdFrom"></label><label><span>SAMPAI TANGGAL</span><input type="date" id="capApdTo"></label></div>
    <p id="capApdMessage" role="status" style="padding:12px 16px">Memuat laporan aktual...</p><div class="v23-table-wrap"><table class="v23-table"><thead><tr><th>No</th><th>Waktu (WIB)</th><th>Kapal</th><th>Kamera</th><th>ID Lokal</th><th>Safety Helmet</th><th>Wearpack</th><th>Confidence</th><th>Status</th><th>Bukti</th></tr></thead><tbody id="capApdBody"></tbody></table></div></section>`;
    const panel=c.querySelector('#capApdReport'), el=id=>panel.querySelector('#'+id);
    let rows=[], filtered=[], ready=false, note='';
    const dateOnly=s=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(s)).filter(p=>['year','month','day'].includes(p.type)).sort((a,b)=>['year','month','day'].indexOf(a.type)-['year','month','day'].indexOf(b.type)).map(p=>p.value).join('-');
    const stamp=s=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'});
    const pct=n=>typeof n==='number'?(n*100).toFixed(1)+'%':'-';
    const cells=(r,i)=>[i+1,stamp(r.detected_at),r.ship_name,r.camera_name,'ID '+r.track_id,r.helmet+' ('+pct(r.helmet_confidence)+')',r.wearpack+' ('+pct(r.wearpack_confidence)+')',pct(r.confidence),r.status];
    function paint(){
      if (!panel.isConnected || !ready) return;
      filtered=rows.filter(r=>(!el('capApdShip').value||String(r.ship_id)===el('capApdShip').value)&&(!el('capApdCamera').value||r.camera_name===el('capApdCamera').value)&&(!el('capApdStatus').value||r.status===el('capApdStatus').value)&&(!el('capApdFrom').value||dateOnly(r.detected_at)>=el('capApdFrom').value)&&(!el('capApdTo').value||dateOnly(r.detected_at)<=el('capApdTo').value));
      el('capApdCount').textContent=filtered.length+' data'; el('capApdBody').replaceChildren();
      el('capApdMessage').textContent=(filtered.length?'Data aktual dari worker APD.':rows.length?'Tidak ada data pada filter ini.':'Belum ada laporan APD terkonfirmasi dari worker. Bukan berarti seluruh pekerja patuh atau tidak ada pekerja.')+note;
      filtered.forEach((r,i)=>{const tr=document.createElement('tr'); for(const value of cells(r,i)){const td=document.createElement('td');td.textContent=value;tr.append(td);}const td=document.createElement('td');if(/^\/api\/capstone-apd\/proof\/[a-f0-9]{32}\/frame-[0-4]\.jpg\/$/.test(r.proof)){const link=document.createElement('a');link.href=r.proof;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Lihat foto';td.append(link);}else td.textContent='Tidak tersedia';tr.append(td);el('capApdBody').append(tr);});
      el('capApdExport').disabled=!filtered.length;
    }
    for(const id of ['capApdShip','capApdCamera','capApdStatus','capApdFrom','capApdTo']) el(id).onchange=paint;
    el('capApdExport').onclick=()=>{const cell=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';const data=[['No','Waktu WIB','Kapal','Kamera','ID lokal','Safety Helmet','Wearpack','Confidence minimum','Status'],...filtered.map(cells)].map(r=>r.map(cell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',data],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='laporan-apd-capstone.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    async function reload(){el('capApdReload').disabled=true;ready=false;el('capApdExport').disabled=true;el('capApdCount').textContent='-';el('capApdBody').replaceChildren();el('capApdMessage').textContent='Memuat laporan aktual...';try{const d=await api('/api/capstone-apd/');if(!panel.isConnected)return;if(d.ok!==true||!Array.isArray(d.events))throw Error('Invalid');rows=d.events;note=(d.truncated?' Menampilkan maksimum 2.000 laporan terbaru.':'')+(d.unreadable?' Ada berkas yang tidak dapat dibaca: '+d.unreadable+'.':'');ready=true;paint();}catch(_){if(panel.isConnected)el('capApdMessage').textContent='Gagal memuat laporan APD. Cek login, API, dan akses penyimpanan.';}finally{if(panel.isConnected)el('capApdReload').disabled=false;}}
    el('capApdReload').onclick=reload; await reload();
  };

  function v23DcuStatus(r) {
    const temp = Number(r.temp);
    const spo2 = Number(r.spo2);
    const bp = String(r.bp || '').match(/(\d+)\s*\/\s*(\d+)/);
    const sys = bp ? Number(bp[1]) : 0;
    const dia = bp ? Number(bp[2]) : 0;
    const complaint = v23Norm(r.complaint);
    const hasComplaint = complaint && complaint !== '-' && complaint !== 'tidak ada';

    if (
      (Number.isFinite(temp) && temp >= 38) ||
      (Number.isFinite(spo2) && spo2 > 0 && spo2 < 92) ||
      sys >= 160 ||
      dia >= 100
    ) return 'Tindak Lanjut';

    if (
      (Number.isFinite(temp) && temp >= 37.5) ||
      (Number.isFinite(spo2) && spo2 > 0 && spo2 < 95) ||
      sys >= 140 ||
      dia >= 90
    ) return 'Perlu Observasi';

    if (hasComplaint) return 'Perlu Perhatian';
    return 'Layak Bekerja';
  }

  function v23HealthStatusChip(status) {
    if (status === 'Layak Bekerja') return v23StatusChip(status, 'ok');
    if (status === 'Tindak Lanjut') return v23StatusChip(status, 'danger');
    return v23StatusChip(status, 'warn');
  }

  function v23HealthRows() {
    let rows = [];
    try {
      rows = JSON.parse(localStorage.getItem('tertib_dcu_rows') || '[]');
    } catch {}
    if (!Array.isArray(rows)) return [];
    return rows.filter(r => r && !SW_DUMMY_DCU.some(d => Object.keys(d).every(k => String(r[k] ?? '') === String(d[k] ?? ''))));
  }

  function v23HealthTable(rows) {
    return `
      <div class="v23-table-wrap">
        <table class="v23-table v23-health-table">
          <thead>
            <tr>
              <th>NO</th><th>NAMA</th><th>JABATAN</th><th>BERAT BADAN</th>
              <th>SUHU</th><th>SpO2</th><th>TEKANAN DARAH</th><th>KELUHAN</th>
              <th>OBAT / VITAMIN</th><th>LOKASI / KAPAL</th><th>WAKTU</th>
              <th>PARAF</th><th>STATUS</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, i) => {
              const st = v23DcuStatus(r);
              return `
                <tr>
                  <td class="v23-no">${i + 1}</td>
                  <td><strong>${v23Esc(r.name || '-')}</strong></td>
                  <td>${v23Esc(r.position || '-')}</td>
                  <td>${v23Esc(r.weight || '-')} kg</td>
                  <td>${v23Esc(r.temp || '-')} °C</td>
                  <td>${v23Esc(r.spo2 || '-')}%</td>
                  <td>${v23Esc(r.bp || '-')}</td>
                  <td>${v23Esc(r.complaint || '-')}</td>
                  <td>${v23Esc(r.medicine || '-')}</td>
                  <td>${v23Esc(r.location || '-')}</td>
                  <td>${v23Esc(r.time || '-')}</td>
                  <td>${v23Esc(r.signature || '-')}</td>
                  <td>${v23HealthStatusChip(st)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function v23RenderHealthReport() {
    const rows = v23HealthRows();
    const c = document.getElementById('content');
    if (!c) return;

    v23SetHeading(
      'Laporan Kesehatan Harian',
      'Rekap kondisi kesehatan awak kapal sebelum aktivitas.'
    );

    v23HealthTopAction(
      '+ Tambahkan Laporan Pemeriksaan Kesehatan Harian',
      () => {
        v23SetUrl('health', 'pemeriksaan');
        v23RenderHealthInput();
      }
    );

    const statuses = rows.map(v23DcuStatus);
    const total = rows.length;
    const normal = statuses.filter(s => s === 'Layak Bekerja').length;
    const attention = statuses.filter(s => s === 'Perlu Perhatian' || s === 'Perlu Observasi').length;
    const danger = statuses.filter(s => s === 'Tindak Lanjut').length;
    const complaints = rows.filter(r => {
      const t = v23Norm(r.complaint);
      return t && t !== '-' && t !== 'tidak ada';
    }).length;

    const ships = v23Unique(rows, r => r.location);
    const healthStatuses = v23Unique(rows, r => v23DcuStatus(r));

    c.innerHTML = `
      <section class="v23-health-stats">
        <article class="total"><span>TOTAL PEMERIKSAAN</span><strong>${total}</strong><small>Data pemeriksaan</small></article>
        <article class="normal"><span>NORMAL</span><strong>${normal}</strong><small>Layak Bekerja</small></article>
        <article class="attention"><span>PERLU PERHATIAN</span><strong>${attention}</strong><small>Pemantauan</small></article>
        <article class="danger"><span>TINDAK LANJUT</span><strong>${danger}</strong><small>Prioritas</small></article>
        <article class="complaint"><span>ADA KELUHAN</span><strong>${complaints}</strong><small>Keluhan tercatat</small></article>
      </section>

      <section class="v23-report-card v23-health-card">
        <div class="v23-card-head">
          <div>
            <span>DATA KESEHATAN AWAK KAPAL</span>
            <h2>Data Kesehatan Awak Kapal</h2>
          </div>
          <span id="v23HealthCount" class="v23-count">${rows.length} data</span>
        </div>

        <div class="v23-filter-grid health">
          <label><span>DARI TANGGAL</span><input id="v23HealthFrom" type="date"></label>
          <label><span>SAMPAI TANGGAL</span><input id="v23HealthTo" type="date"></label>
          <label><span>KAPAL</span><select id="v23HealthShip">${v23Options(ships, 'Semua kapal')}</select></label>
          <label><span>STATUS</span><select id="v23HealthStatus">${v23Options(healthStatuses, 'Semua status')}</select></label>
          <label class="v23-search"><span>CARI</span><input id="v23HealthSearch" type="search" placeholder="Nama, jabatan, kapal..."></label>
          <div class="v23-filter-buttons">
            <button id="v23HealthSearchBtn" class="primary" type="button">Cari</button>
            <button id="v23HealthResetBtn" type="button">Atur Ulang</button>
          </div>
        </div>

        <div id="v23HealthTable"></div>
      </section>
    `;

    const box = document.getElementById('v23HealthTable');
    const count = document.getElementById('v23HealthCount');
    const from = document.getElementById('v23HealthFrom');
    const to = document.getElementById('v23HealthTo');
    const ship = document.getElementById('v23HealthShip');
    const status = document.getElementById('v23HealthStatus');
    const search = document.getElementById('v23HealthSearch');

    const rowDate = r => {
      const m = String(r.time || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
      return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
    };

    const paint = () => {
      const q = v23Norm(search.value);
      const f = rows.filter(r => {
        const d = rowDate(r);
        const st = v23DcuStatus(r);
        const okFrom = !from.value || !d || d >= from.value;
        const okTo = !to.value || !d || d <= to.value;
        const okShip = !ship.value || String(r.location || '') === ship.value;
        const okStatus = !status.value || st === status.value;
        const okSearch = !q || v23Norm(JSON.stringify(r)).includes(q);
        return okFrom && okTo && okShip && okStatus && okSearch;
      });

      count.textContent = `${f.length} data`;
      box.innerHTML = f.length ? v23HealthTable(f) : '<p style="padding:20px">Belum ada data pemeriksaan kesehatan.</p>';
    };

    document.getElementById('v23HealthSearchBtn').onclick = paint;
    search.addEventListener('keydown', e => {
      if (e.key === 'Enter') paint();
    });

    document.getElementById('v23HealthResetBtn').onclick = () => {
      from.value = '';
      to.value = '';
      ship.value = '';
      status.value = '';
      search.value = '';
      paint();
    };

    ship.onchange = paint;
    status.onchange = paint;
    paint();
  }

  function v23OCRFields() {
    return [
      ['name', 'Nama'], ['position', 'Jabatan'], ['weight', 'Berat Badan'],
      ['temp', 'Suhu'], ['spo2', 'SpO2'], ['bp', 'Tekanan Darah'],
      ['complaint', 'Keluhan'], ['medicine', 'Obat / Vitamin'],
      ['location', 'Lokasi Pemeriksaan'], ['time', 'Waktu Pemeriksaan'],
      ['signature', 'Paraf']
    ];
  }

  function v23RenderHealthInput() {
    const c = document.getElementById('content');
    if (!c) return;

    v23ClearTopAction();

    v23SetHeading(
      'Pemeriksaan Kesehatan Harian',
      'Isi data pemeriksaan atau baca dokumen DCU dengan AI.'
    );

    const existingRows = v23HealthRows();
    const shipList = v23Unique(existingRows, r => r.location).filter(Boolean);


    let selectedShip = localStorage.getItem('tertib_health_selected_ship') || '';

    const blankRow = () => ({
      name: '',
      position: '',
      weight: '',
      temp: '',
      spo2: '',
      bp: '',
      complaint: 'Tidak ada keluhan',
      medicine: '',
      location: selectedShip || '',
      time: '',
      signature: '-'
    });

    let formRows = Array.from({ length: 5 }, () => blankRow());

    const escapeAttr = v => v23Esc(v).replace(/"/g, '&quot;');

    const isComplete = r => {
      return Boolean(
        selectedShip &&
        String(r.name || '').trim() &&
        String(r.position || '').trim() &&
        String(r.weight || '').trim() &&
        String(r.temp || '').trim() &&
        String(r.spo2 || '').trim() &&
        String(r.bp || '').trim() &&
        String(r.location || '').trim() &&
        String(r.time || '').trim()
      );
    };

    c.innerHTML = `
      <section class="v24-health-entry">
        <div class="v24-entry-head">
          <div class="v25-entry-title">
            <span>PEMERIKSAAN KESEHATAN HARIAN</span>
            <h2>Daftar Pemeriksaan</h2>
            <small>Satu form pemeriksaan untuk satu kapal.</small>
          </div>

          <div class="v25-ship-context">
            <label for="v25ShipSelect">KAPAL</label>
            <input id="v25ShipSelect" list="v25ShipOptions" value="${escapeAttr(selectedShip)}" placeholder="Masukkan nama kapal">
            <datalist id="v25ShipOptions">${shipList.map(ship => `<option value="${escapeAttr(ship)}"></option>`).join('')}</datalist>
          </div>

          <div class="v24-entry-actions">
            <button id="v24AddRow" class="v24-btn secondary" type="button">
              + Tambah Baris
            </button>

            <button id="v24AiRead" class="v24-btn primary" type="button">
              AI Baca Dokumen
            </button>

            <input id="v24AiFile" type="file" accept="image/*,.pdf" hidden>
          </div>
        </div>

        <div class="v25-ship-note" id="v25ShipNote">
          ${
            selectedShip
              ? `Pemeriksaan untuk <strong>${v23Esc(selectedShip)}</strong>`
              : 'Pilih kapal terlebih dahulu sebelum mengisi atau membaca dokumen DCU.'
          }
        </div>

        <div class="v24-health-table-scroll">
          <table class="v24-health-entry-table">
            <colgroup>
              <col class="col-name">
              <col class="col-position">
              <col class="col-weight">
              <col class="col-temp">
              <col class="col-spo2">
              <col class="col-bp">
              <col class="col-complaint">
              <col class="col-medicine">
              <col class="col-location">
              <col class="col-time">
              <col class="col-action">
            </colgroup>

            <thead>
              <tr>
                <th>NAMA</th>
                <th>JABATAN</th>
                <th>BERAT BADAN</th>
                <th>SUHU</th>
                <th>SATURASI OKSIGEN</th>
                <th>TEKANAN DARAH</th>
                <th>KELUHAN</th>
                <th>OBAT / VITAMIN</th>
                <th>LOKASI PEMERIKSAAN</th>
                <th>WAKTU</th>
                <th></th>
              </tr>
            </thead>

            <tbody id="v24HealthRows"></tbody>
          </table>
        </div>

        <div class="v24-health-footer">
          <button id="v24BackSummary" class="v24-back-btn" type="button">
            ← Kembali ke Ringkasan
          </button>

          <div class="v24-progress-box">
            <div class="v24-progress-icon">✓</div>
            <div>
              <strong id="v24CompleteText">0 dari 5 pemeriksaan lengkap</strong>
              <span id="v25ProgressHint">
                ${
                  selectedShip
                    ? 'Isi data pemeriksaan atau unggah dokumen DCU'
                    : 'Pilih kapal sebelum menyimpan pemeriksaan'
                }
              </span>
            </div>
          </div>

          <button id="v24Save" class="v24-save-btn" type="button" disabled>
            Simpan 0 Pemeriksaan
          </button>
        </div>
      </section>
    `;

    const tbody = document.getElementById('v24HealthRows');
    const completeText = document.getElementById('v24CompleteText');
    const saveBtn = document.getElementById('v24Save');
    const shipSelect = document.getElementById('v25ShipSelect');
    const shipNote = document.getElementById('v25ShipNote');
    const progressHint = document.getElementById('v25ProgressHint');

    const fieldInput = (i, field, placeholder, type = 'text') => {
      const value = formRows[i]?.[field] ?? '';
      return `
        <input
          class="v24-cell-input"
          type="${type}"
          data-row="${i}"
          data-field="${field}"
          value="${escapeAttr(value)}"
          placeholder="${escapeAttr(placeholder)}"
          autocomplete="off"
        >
      `;
    };

    const complaintSelect = i => {
      const value = formRows[i]?.complaint || 'Tidak ada keluhan';
      const opts = [
        'Tidak ada keluhan',
        'Pusing',
        'Demam',
        'Mual',
        'Sesak napas',
        'Nyeri',
        'Keluhan lain'
      ];

      return `
        <select class="v24-cell-input" data-row="${i}" data-field="complaint">
          ${opts.map(o => `
            <option value="${escapeAttr(o)}" ${o === value ? 'selected' : ''}>
              ${v23Esc(o)}
            </option>
          `).join('')}
        </select>
      `;
    };

    const rowHtml = (r, i) => {
      const complete = isComplete(r);

      const initials = (r.name || 'PK')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(x => x[0])
        .join('')
        .toUpperCase() || 'PK';

      return `
        <tr data-row-wrap="${i}">
          <td class="v24-name-cell">
            <div class="v24-person">
              <div class="v24-avatar">${v23Esc(initials)}</div>

              <div class="v24-person-main">
                ${fieldInput(i, 'name', 'Nama dari dokumen atau isi manual')}

                <div class="v24-row-meta">
                  <span class="${complete ? 'done' : ''}">
                    ${complete ? 'Lengkap' : 'Belum diisi'}
                  </span>
                  <b>#${i + 1}</b>
                </div>
              </div>
            </div>
          </td>

          <td>${fieldInput(i, 'position', 'Jabatan dari dokumen')}</td>
          <td>${fieldInput(i, 'weight', 'Isi manual', 'number')}</td>
          <td>${fieldInput(i, 'temp', 'Isi manual', 'number')}</td>
          <td>${fieldInput(i, 'spo2', 'Isi manual', 'number')}</td>
          <td>${fieldInput(i, 'bp', 'Contoh 120/80')}</td>
          <td>${complaintSelect(i)}</td>

          <td>
            <textarea
              class="v24-cell-input v24-textarea"
              data-row="${i}"
              data-field="medicine"
              placeholder="Isi sesuai dokumen"
            >${v23Esc(r.medicine || '')}</textarea>
          </td>

          <td>${fieldInput(i, 'location', selectedShip || 'Lokasi pemeriksaan')}</td>
          <td>${fieldInput(i, 'time', 'Waktu', 'time')}</td>

          <td class="v24-remove-cell">
            <button
              class="v24-remove-row"
              type="button"
              data-remove-row="${i}"
              title="Hapus baris"
              ${formRows.length <= 1 ? 'disabled' : ''}
            >×</button>
          </td>
        </tr>
      `;
    };

    const syncFooter = () => {
      const complete = formRows.filter(isComplete).length;

      completeText.textContent =
        `${complete} dari ${formRows.length} pemeriksaan lengkap`;

      saveBtn.textContent = `Simpan ${complete} Pemeriksaan`;
      saveBtn.disabled = !selectedShip || complete === 0;

      progressHint.textContent = selectedShip
        ? 'Isi data pemeriksaan atau unggah dokumen DCU'
        : 'Pilih kapal sebelum menyimpan pemeriksaan';
    };

    const bindRowEvents = () => {
      tbody.querySelectorAll('[data-row][data-field]').forEach(el => {
        const eventName = el.tagName === 'SELECT' ? 'change' : 'input';

        el.addEventListener(eventName, () => {
          const i = Number(el.dataset.row);
          const field = el.dataset.field;

          if (!formRows[i]) return;

          formRows[i][field] = el.value;

          const wrap = tbody.querySelector(`[data-row-wrap="${i}"]`);

          if (wrap) {
            const meta = wrap.querySelector('.v24-row-meta span');

            if (meta) {
              const complete = isComplete(formRows[i]);
              meta.textContent = complete ? 'Lengkap' : 'Belum diisi';
              meta.classList.toggle('done', complete);
            }

            if (field === 'name') {
              const avatar = wrap.querySelector('.v24-avatar');

              if (avatar) {
                const initials = (el.value || 'PK')
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map(x => x[0])
                  .join('')
                  .toUpperCase() || 'PK';

                avatar.textContent = initials;
              }
            }
          }

          syncFooter();
        });
      });

      tbody.querySelectorAll('[data-remove-row]').forEach(btn => {
        btn.onclick = () => {
          if (formRows.length <= 1) return;

          const i = Number(btn.dataset.removeRow);
          formRows.splice(i, 1);
          paintRows();
        };
      });
    };

    const paintRows = () => {
      tbody.innerHTML = formRows.map(rowHtml).join('');
      bindRowEvents();
      syncFooter();
    };

    shipSelect.onchange = () => {
      selectedShip = shipSelect.value;

      if (selectedShip) {
        localStorage.setItem('tertib_health_selected_ship', selectedShip);

        formRows = formRows.map(r => ({
          ...r,
          location: !String(r.location || '').trim()
            ? selectedShip
            : r.location
        }));

        shipNote.innerHTML =
          `Pemeriksaan untuk <strong>${v23Esc(selectedShip)}</strong>`;
      } else {
        localStorage.removeItem('tertib_health_selected_ship');
        shipNote.textContent =
          'Pilih kapal terlebih dahulu sebelum mengisi atau membaca dokumen DCU.';
      }

      paintRows();
    };

    document.getElementById('v24AddRow').onclick = () => {
      if (!selectedShip) {
        toast('Pilih kapal terlebih dahulu.');
        shipSelect.focus();
        return;
      }

      formRows.push(blankRow());
      paintRows();

      requestAnimationFrame(() => {
        const last = tbody.querySelector(
          `[data-row="${formRows.length - 1}"][data-field="name"]`
        );
        last?.focus();
      });
    };

    const aiFile = document.getElementById('v24AiFile');

    document.getElementById('v24AiRead').onclick = () => toast('OCR aktual belum terintegrasi. Silakan isi pemeriksaan secara manual.');
    aiFile.onchange = () => { aiFile.value = ''; };

    document.getElementById('v24BackSummary').onclick = () => {
      v23SetUrl('health');
      v23RenderHealthReport();
    };

    saveBtn.onclick = () => {
      if (!selectedShip) {
        toast('Pilih kapal terlebih dahulu.');
        return;
      }

      const completeRows = formRows
        .filter(isComplete)
        .map(r => ({
          ...r,
          ship: selectedShip,
          weight: String(r.weight || '').trim(),
          temp: String(r.temp || '').trim(),
          spo2: String(r.spo2 || '').trim(),
          location: String(r.location || '').trim() || selectedShip,
          time: (() => {
            const today = new Intl.DateTimeFormat('en-CA', {
              timeZone: 'Asia/Jakarta',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit'
            }).format(new Date());

            const [yyyy, mm, dd] = today.split('-');

            return r.time
              ? `${dd}/${mm}/${yyyy} ${r.time}`
              : `${dd}/${mm}/${yyyy}`;
          })(),
          complaint:
            r.complaint === 'Tidak ada keluhan'
              ? 'Tidak Ada'
              : r.complaint,
          signature: r.signature || '-'
        }));

      if (!completeRows.length) {
        toast('Belum ada pemeriksaan yang lengkap.');
        return;
      }

      localStorage.setItem(
        'tertib_dcu_rows',
        JSON.stringify([...existingRows, ...completeRows])
      );

      toast(
        `${completeRows.length} pemeriksaan ${selectedShip} berhasil disimpan.`
      );

      v23SetUrl('health');
      v23RenderHealthReport();
    };

    paintRows();
  }

  loadHealth = function() {
    v23RenderHealthReport();
  };

  if (typeof pages === 'object' && pages) {
    pages.health = [
      'Laporan Kesehatan Harian',
      'Rekap kondisi kesehatan awak kapal sebelum aktivitas.'
    ];
  }

  const v23OriginalNavigate = navigate;

  navigate = function(page) {
    v23ClearTopAction();
    sessionStorage.setItem('swatch_last_page', page);
    v23SetUrl(page);
    return v23OriginalNavigate(page);
  };

  async function v23RestoreAuthenticatedUi() {
    if (window.__tertibV23Restoring) return;
    if (sessionStorage.getItem('swatch_ui_authenticated') !== '1') return;
    if (sessionStorage.getItem('swatch_ui_authenticated') !== '1') return;
    if (sessionStorage.getItem('swatch_ui_authenticated') !== '1') return;

    window.__tertibV23Restoring = true;

    try {
      state.user = await api('/api/auth/me/');
      sessionStorage.setItem('swatch_ui_authenticated', '1');
      document.body.classList.remove('auth');
      renderShell();

      let page = sessionStorage.getItem('swatch_last_page') || 'dashboard';
      const hash = location.hash || sessionStorage.getItem('swatch_last_hash') || '';

      if (hash.includes('/laporan-apd')) page = 'apd';
      else if (hash.includes('/laporan-kapal')) page = 'ship';
      else if (hash.includes('/kesehatan-harian')) page = 'health';
      else if (hash.includes('/live-view')) page = 'live';
      else if (hash.includes('/dashboard')) page = 'dashboard';

      navigate(page);

      if (page === 'health' && hash.includes('/kesehatan-harian/pemeriksaan')) {
        setTimeout(() => {
          v23SetUrl('health', 'pemeriksaan');
          v23RenderHealthInput();
        }, 0);
      }
    } catch (err) {
      console.warn('[TERTIB] restore session gagal:', err);
    } finally {
      window.__tertibV23Restoring = false;
    }
  }
  /* V23 automatic auth restore disabled by AUTH_SINGLE_BOOT_V26 */

})();
/* ===== END TERTIB UI V23 ===== */





