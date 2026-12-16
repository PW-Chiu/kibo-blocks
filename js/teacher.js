// 👀 老師頁（teacher.html）：開啟次數、學生名單、看某個學生現在的積木（唯讀）和機器人位置。
// 有 Firebase 設定時（GitHub 網頁版）：老師用 Google 登入讀雲端資料；沒有時：讀老師電腦伺服器（server.js）。
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hm = (t) => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const theme = Blockly.Theme.defineTheme('kiboT', { base: Blockly.Themes.Zelos || Blockly.Themes.Classic,
    fontStyle: { family: '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif', size: 12 }, componentStyles: { workspaceBackgroundColour: '#f9f9fb' } });
  const view = Blockly.inject('ws', { readOnly: true, renderer: 'zelos', theme, media: 'vendor/blockly/media/',
    zoom: { controls: true, wheel: true, startScale: 0.7, maxScale: 2, minScale: 0.2 }, move: { scrollbars: true, drag: true, wheel: true } });
  // 在不在積木畫面：here 在｜away 開著但跑去別的地方｜off 關掉或斷線。背景分頁會被瀏覽器放慢，所以離開的人等久一點才算離線
  const stateOf = (c, ago) => { const s = c.status || {}; return c.closed || ago >= (s.away ? 90 : 15) ? 'off' : s.away === undefined ? 'old' : s.away ? 'away' : s.side ? 'side' : 'here'; };
  const dur = (s) => { s = Math.max(0, Math.round(s || 0)); return s < 60 ? s + ' 秒' : s < 3600 ? Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' : Math.floor(s / 3600) + ' 小時 ' + Math.floor(s % 3600 / 60) + ' 分'; };
  // 手動移除離線的人（只是這個瀏覽器不顯示；他再打開網頁就會回來）
  const HIDE = 'kibo-hidden', hidden = () => { try { return JSON.parse(localStorage.getItem(HIDE)) || {}; } catch (_) { return {}; } };
  // 有新版就自動重新整理（登入會記得）
  if (window.KIBO_VERSION) setInterval(async () => {
    try { const d = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json(); if (d.v && d.v !== window.KIBO_VERSION) location.reload(); } catch (_) {}
  }, 60000);
  let sel = null, have = null, firstLoad = true, busy = false, src = null;

  // ---------------- 資料來源 1：老師電腦伺服器 ----------------
  const local = {
    async list() { const d = await (await fetch('api/live/list', { cache: 'no-store' })).json(); if (d.error) throw new Error(d.error); return d; },
    async get(cid, hv) { const d = await (await fetch('api/live/get?cid=' + encodeURIComponent(cid) + (hv ? '&have=' + encodeURIComponent(hv) : ''), { cache: 'no-store' })).json(); if (d.error) throw new Error(d.error); return d; },
    select() {},
  };

  // ---------------- 資料來源 2：Firebase（GitHub 網頁版） ----------------
  async function cloud(CFG) {
    const V = 'https://www.gstatic.com/firebasejs/13.5.1/';
    const [{ initializeApp }, A, D] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-auth.js'), import(V + 'firebase-database.js')]);
    // 用自己的名字存登入：同一個瀏覽器同時開積木頁（匿名登入）時，才不會把老師的登入蓋掉
    const app = initializeApp(CFG, 'teacher'), auth = A.getAuth(app), db = D.getDatabase(app);
    let user = await new Promise((r) => { const off = A.onAuthStateChanged(auth, (u) => { off(); r(u); }); });
    if (!user || user.isAnonymous) {
      $('stats').innerHTML = '<button id="login">🔑 用 Google 登入（老師）</button>';
      await new Promise((r) => { $('login').onclick = async () => {
        try { const res = await A.signInWithPopup(auth, new A.GoogleAuthProvider()); user = res.user; r(); } catch (e) { alert('登入失敗：' + e.message); }
      }; });
    }
    let off = 0, live = {}, stats = {}, visits = [], wsCache = {}, denied = null;
    const fail = (e) => { localStorage.removeItem('kibo-teacher'); denied = '這個 Google 帳號（' + (user.email || '') + '）不是老師帳號，看不到資料。'; console.warn(e); };
    D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { off = s.val() || 0; });
    D.onValue(D.ref(db, 'live'), (s) => { live = s.val() || {}; localStorage.setItem('kibo-teacher', '1'); }, fail); // 讀得到 = 真的是老師，積木頁就不再問名字
    D.onValue(D.ref(db, 'stats'), (s) => { stats = s.val() || {}; }, fail);
    D.onValue(D.query(D.ref(db, 'visits'), D.orderByChild('t'), D.limitToLast(300)), (s) => { const a = []; s.forEach((c) => { a.push(c.val()); }); visits = a; }, fail);
    let wsOff = null, watchRef = null;
    const day = () => { const d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };
    return {
      user,
      async list() {
        if (denied) throw new Error(denied);
        const now = Date.now() + off, d0 = new Date(); d0.setHours(0, 0, 0, 0);
        const ago = (c) => Math.max(0, Math.round((now - (c.lastSeen || 0)) / 1000));
        const list = Object.entries(live).map(([cid, c]) => ({ cid, name: c.name, device: c.device, state: stateOf(c, ago(c)), online: stateOf(c, ago(c)) === 'here',
          ago: ago(c), awaySec: ((c.status && c.status.awaySec) || 0) + ago(c), sideSec: ((c.status && c.status.sideSec) || 0) + ago(c), awayN: c.status && c.status.awayN, awayTotal: ((c.status && c.status.awayTotal) || 0) + (stateOf(c, ago(c)) === 'away' ? ago(c) : 0), running: !!(c.status && c.status.running), blocks: c.status && c.status.blocks, lastSeen: c.lastSeen || 0 }))
          .filter((c) => c.ago < 3 * 3600 && (c.name || c.state !== 'off')) // 沒名字又關掉的不顯示
          .sort((a, b) => b.lastSeen - a.lastSeen);
        const vt = visits.filter((v) => v.t >= d0.getTime());
        return { list, visits: { total: stats.total || 0, today: (stats.days && stats.days[day()]) || 0, devicesToday: new Set(vt.map((v) => v.uid)).size,
          recent: visits.filter((v) => v.name).slice(-30).reverse().map((v) => ({ t: v.t, name: v.name, device: v.device })) } };
      },
      async get(cid, hv) {
        if (denied) throw new Error(denied);
        const c = live[cid]; if (!c) throw new Error('找不到這個學生');
        const w = wsCache[cid], st = c.status || {};
        if (st.results) st.results = Object.fromEntries(Object.entries(st.results).map(([k, v]) => [k.replace(/^c/, ''), v]));
        return { cid, name: c.name, device: c.device, online: stateOf(c, (Date.now() + off - (c.lastSeen || 0)) / 1000) === 'here', state: stateOf(c, (Date.now() + off - (c.lastSeen || 0)) / 1000), status: st,
          wsHash: w && w.hash, ws: w && w.hash !== hv ? JSON.parse(w.json) : undefined };
      },
      select(cid) {
        if (wsOff) wsOff();
        if (watchRef) { D.remove(watchRef).catch(() => {}); }
        watchRef = D.ref(db, 'watch/' + cid);
        D.set(watchRef, true).catch(() => {}); D.onDisconnect(watchRef).remove();
        wsOff = D.onValue(D.ref(db, 'ws/' + cid), (s) => { wsCache[cid] = s.val(); }, () => {});
      },
    };
  }

  // ---------------- 畫面 ----------------
  async function list() {
    if (!src) return;
    try {
      const d = await src.list(), v = d.visits;
      $('stats').textContent = '今天開啟 ' + v.today + ' 次（' + v.devicesToday + ' 台裝置）｜總共 ' + v.total + ' 次' + (src.user ? '｜' + src.user.email : '');
      const hid = hidden(); d.list = d.list.filter((c) => !(c.state === 'off' && hid[c.cid] >= c.lastSeen));
      $('list').innerHTML = d.list.length ? d.list.map((c) => '<div class="stu' + (c.cid === sel ? ' sel' : '') + '" data-cid="' + esc(c.cid) + '">' + (c.state === 'off' ? '<button class="x" title="從名單移除">✕</button>' : '') + '<span class="dot' + (c.online ? ' on' : c.state === 'away' ? ' away' : c.state === 'side' || c.state === 'old' ? ' side' : '') + '"></span><b>' +
        esc(c.name || '（沒有名字）') + '</b>' + (c.running ? '<span class="run">執行中</span>' : '') + '<div class="s">' + esc(c.device) + '｜' + (c.blocks || 0) + ' 個積木｜' +
        (c.online ? '在畫面上' : c.state === 'side' ? '<b class="sidet">看得到積木，但在用別的視窗 ' + dur(c.sideSec) + '</b>' : c.state === 'old' ? '<b class="sidet">舊版網頁，請他重新整理</b>' : c.state === 'away' ? '<b class="awayt">離開畫面 ' + dur(c.awaySec) + '</b>' : '離線（' + (c.ago < 120 ? c.ago + ' 秒前' : Math.round(c.ago / 60) + ' 分鐘前') + '）') +
        (c.awayN ? '<br>今天離開 ' + c.awayN + ' 次，共 ' + dur(c.awayTotal) : '') + '</div></div>').join('') : '<div class="s">還沒有學生打開網頁</div>';
      $('list').querySelectorAll('.stu').forEach((el) => { 
        el.onclick = () => pick(el.dataset.cid);
        const x = el.querySelector('.x'); if (x) x.onclick = (e) => { e.stopPropagation(); const h = hidden(); h[el.dataset.cid] = d.list.find((c) => c.cid === el.dataset.cid).lastSeen; localStorage.setItem(HIDE, JSON.stringify(h)); list(); };
      });
      $('visits').innerHTML = v.recent.map((x) => '<div>' + hm(x.t) + '　' + esc(x.name || '（沒有名字）') + '　' + esc(x.device) + '</div>').join('');
    } catch (e) { $('stats').textContent = e.message || '連不到資料'; $('list').innerHTML = '<div class="s">現在讀不到學生資料，請重新整理這一頁、再登入一次</div>'; }
  }
  function pick(cid) { sel = cid; have = null; firstLoad = true; view.clear(); src.select(cid); list(); watch(); }

  async function watch() {
    if (!sel || busy || !src) return; busy = true;
    try {
      const d = await src.get(sel, have), s = d.status || {};
      $('vhead').innerHTML = '<h2>' + esc(d.name || '（沒有名字）') + '</h2><span>' + esc(d.device) + (d.online ? '' : d.state === 'side' ? ' <b class="sidet">在用別的視窗</b>' : d.state === 'old' ? ' <b class="sidet">舊版網頁，請他重新整理</b>' : d.state === 'away' ? ' <b class="awayt">🚪 離開畫面了</b>' : '（離線）') + '</span>' +
        '<span>' + (s.running ? '▶ <b>執行中</b>' : '✏️ 編輯中') + '</span><span>任務：' + esc(s.missionLabel || '') + '</span>' +
        '<span>⏱ ' + esc(s.time || '') + '</span><span>🏆 ' + esc(s.score || '') + '</span><button id="fit">🔍 全部積木放進畫面</button>';
      $('fit').onclick = () => view.zoomToFit();
      if (d.ws) {
        const sx = view.scrollX, sy = view.scrollY, sc = view.scale;
        Blockly.Events.disable();
        try { view.clear(); Blockly.serialization.workspaces.load(d.ws, view); } catch (e) { console.error(e); } finally { Blockly.Events.enable(); }
        if (firstLoad) { view.zoomToFit(); firstLoad = false; } else { view.setScale(sc); view.scroll(sx, sy); }
        have = d.wsHash;
      }
      $('log').textContent = (s.log || []).join('\n'); $('log').scrollTop = 1e9;
      drawMap(s);
    } catch (e) { $('vhead').textContent = e.message || ''; } finally { busy = false; }
  }

  // 由上往下看（x 向右、y 向下）的小地圖
  function drawMap(s) {
    const cv = $('map'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H); g.fillStyle = '#0f1a2e'; g.fillRect(0, 0, W, H);
    const M = s.mission && window.kiboMission(s.mission);
    if (!M) { g.fillStyle = '#9ab'; g.font = '24px sans-serif'; g.fillText('還沒有執行', 20, 40); return; }
    const pts = [M.start, ...M.mission.checkpoints.map((c) => c.position), ...(s.trail || []), ...(s.p ? [s.p] : [])];
    let x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    const pad = 0.4; x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
    const k = Math.min(W / (x1 - x0), H / (y1 - y0)), ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
    const P = (p) => [ox + (p[0] - x0) * k, oy + (p[1] - y0) * k];
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
    for (let x = Math.ceil(x0); x <= x1; x++) { const a = P([x, y0]); g.beginPath(); g.moveTo(a[0], 0); g.lineTo(a[0], H); g.stroke(); }
    for (let y = Math.ceil(y0); y <= y1; y++) { const a = P([x0, y]); g.beginPath(); g.moveTo(0, a[1]); g.lineTo(W, a[1]); g.stroke(); }
    if (s.trail && s.trail.length > 1) { g.strokeStyle = '#4c97ff'; g.lineWidth = 3; g.beginPath(); s.trail.forEach((p, i) => { const a = P(p); i ? g.lineTo(a[0], a[1]) : g.moveTo(a[0], a[1]); }); g.stroke(); }
    const col = { 3: '#4cbf56', 2: '#ffb400', 1: '#ff8a3d', 0: '#ec5959' }, gid = M.mission.goalpoint_id;
    for (const c of M.mission.checkpoints) {
      const a = P(c.position), b = s.results ? s.results[c.checkpoint_id] : undefined;
      g.fillStyle = b == null ? '#8894a8' : col[b]; g.beginPath(); g.arc(a[0], a[1], 13, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(c.checkpoint_id === gid ? '🏁' : String(c.checkpoint_id), a[0], a[1]);
    }
    const st = P(M.start); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(st[0] - 8, st[1] - 8, 16, 16);
    if (s.p) { const a = P(s.p); g.fillStyle = '#ff4d6d'; g.beginPath(); g.arc(a[0], a[1], 9, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.stroke(); }
    g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = '#9ab'; g.font = '16px sans-serif';
    g.fillText('由上往下看｜□ 起點｜紅點 = 機器人｜綠 Lv3 黃 Lv2 橘 Lv1', 10, 8);
  }

  (async () => {
    if (window.KIBO_FIREBASE) { try { src = await cloud(window.KIBO_FIREBASE); } catch (e) { $('stats').textContent = '連不上 Firebase：' + e.message; return; } }
    else src = local;
    list(); setInterval(list, 3000); setInterval(watch, 1000);
  })();
})();
