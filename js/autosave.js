// ☁️ 自動存檔：
//  - 每次改積木就存在這台裝置的瀏覽器裡，下次打開自動接回來
//  - 學生可以連接「自己的」Google 雲端硬碟，另外存一份在那裡；別台裝置登入同一個帳號就能接回來
//    （瀏覽器直接和 Google 連線，檔案和登入資料都不會經過老師的 Firebase；權限 drive.file 只碰得到這個網頁自己建立的檔案）
//  - 積木要被整份換掉以前（載入範例、開檔、換成雲端的），先留一份在「舊的紀錄」，不會弄丟
(function () {
  const ws = window.KiboWS, App = window.KiboApp;
  if (!ws || !App) return;
  const $ = (id) => document.getElementById(id);
  const REC = 'kibo-autosave', HIST = 'kibo-autosave-history', MAX_HIST = 8;
  const TAB = Math.random().toString(36).slice(2);
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
  const current = () => JSON.stringify(Blockly.serialization.workspaces.save(ws));
  const count = (json) => (json.match(/"type":/g) || []).length;
  const when = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };

  // rec：目前的存檔。base = 這份積木對應的雲端版本，last = 最後一次送出的版本，dirty = 還沒存到雲端
  let rec = null, pristine = '', edited = false, failed = false, quiet = false, timer = null;
  const hist = () => { const h = read(HIST); return Array.isArray(h) ? h.filter((x) => x && typeof x.json === 'string') : []; };
  function keepOld(json, name, t) {
    if (!json || json === pristine) return;
    let h = [{ t: t || Date.now(), name: name || '', json }, ...hist().filter((x) => x.json !== json)].slice(0, MAX_HIST);
    for (; h.length; h.pop()) try { localStorage.setItem(HIST, JSON.stringify(h)); return; } catch (_) {} // 放不下：丟掉最舊的
  }
  function store() {
    for (;;) {
      try { localStorage.setItem(REC, JSON.stringify(rec)); failed = false; return; }
      catch (_) {
        const h = hist(); if (!h.length) { failed = true; return; }
        h.pop(); try { localStorage.setItem(HIST, JSON.stringify(h)); } catch (_) { localStorage.removeItem(HIST); }
      }
    }
  }
  function save() {
    clearTimeout(timer); timer = null;
    if (ws.isDragging()) { timer = setTimeout(save, 500); return; }
    const json = current();
    if (rec ? rec.json === json && rec.name === App.name : json === pristine) { window.KiboDirty = failed; show(); return; }
    const old = read(REC); // 同一台開了兩個分頁：不要默默蓋掉另一個分頁存的
    if (old && old.tab !== TAB && typeof old.json === 'string' && (!rec || old.t > rec.t) && old.json !== json) keepOld(old.json, old.name, old.t);
    rec = Object.assign({}, rec, { t: Date.now(), name: App.name, json, tab: TAB, dirty: true }); edited = true;
    store(); window.KiboDirty = failed; show(); if (token) pushSoon();
  }
  const touch = () => { edited = true; clearTimeout(timer); timer = setTimeout(save, 400); show(); };
  ws.addChangeListener((e) => { if (!e.isUiEvent && !quiet) touch(); });
  // 關掉、切走、重新整理以前先存好
  const flush = () => { if (!quiet) save(); }; // 沒改過的話 save() 什麼都不做
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', flush, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); if (pushT) sync(false); } else if (linked() && token && !edited && !(rec && rec.dirty)) sync(true); });

  App.beforeLoad = () => { if (!quiet) keepOld(current(), App.name); };
  App.afterLoad = (isExample) => { if (quiet) return; if (isExample) pristine = current(); touch(); };
  App.renamed = () => { if (rec) touch(); };
  function put(json, name) { // 換成某一份存檔，不算「學生改的」
    quiet = true;
    try { App.load(JSON.parse(json)); App.name = name || '我的程式'; App.viewTopLeft(); } finally { setTimeout(() => { quiet = false; }, 60); }
  }

  // ---------------- 雲端：自己的 Google 雲端硬碟 ----------------
  // cloud：none = 沒連接，login = 要再登入一次，wait = 連不到（等一下再試），ok = 正常
  const CLIENT = window.KIBO_GOOGLE_CLIENT || '', LINK = 'kibo-drive-linked', TOK = 'kibo-drive-token';
  const FILE = 'Kibo 積木自動存檔.json', API = 'https://www.googleapis.com/', META = 'fields=id,description,modifiedTime,appProperties';
  let cloud = 'none', token = null, fileId = null, pushT = null, clash = null, busy = false, session = 0;
  const linked = () => localStorage.getItem(LINK) === '1';
  async function api(path, opt) {
    let r; try { r = await fetch(API + path, Object.assign({}, opt, { headers: Object.assign({ Authorization: 'Bearer ' + token }, opt && opt.headers) })); }
    catch (_) { throw Object.assign(new Error('現在連不到雲端，請檢查網路'), { kind: 'wait' }); }
    if (r.ok) return r;
    const body = await r.text().catch(() => ''); console.warn('Google 雲端硬碟', r.status, body.slice(0, 300));
    if (r.status === 401) { token = null; sessionStorage.removeItem(TOK); throw Object.assign(new Error('登入過期了，請再連接一次'), { kind: 'login' }); }
    if (r.status === 404) throw Object.assign(new Error('找不到雲端的檔案'), { kind: 'gone' });
    throw Object.assign(new Error(/insufficient|scope/i.test(body) ? '沒有存檔的權限：請再連接一次，並勾選 Google 雲端硬碟那一項' : /storageQuota/i.test(body) ? '你的 Google 雲端硬碟滿了' : 'Google 雲端硬碟現在不能用（' + r.status + '）'), { kind: /insufficient|scope/i.test(body) ? 'login' : 'wait' });
  }
  async function head() { // 雲端現在是哪一版；沒有檔案就是 null
    if (fileId) try {
      const f = await (await api('drive/v3/files/' + fileId + '?' + META + ',trashed')).json(); if (!f.trashed) return f;
    } catch (e) { if (e.kind !== 'gone') throw e; }
    fileId = null;
    const q = encodeURIComponent("appProperties has { key='kibo' and value='autosave' } and trashed=false");
    const f = (await (await api('drive/v3/files?q=' + q + '&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,description,modifiedTime,appProperties)')).json()).files[0];
    if (!f) return null;
    fileId = f.id; return f;
  }
  const revOf = (f) => (f.appProperties && f.appProperties.rev) || '';
  async function upload(json, name, rev) {
    const b = 'kibo' + Math.random().toString(36).slice(2), meta = { description: name, appProperties: { kibo: 'autosave', rev } };
    if (!fileId) Object.assign(meta, { name: FILE, mimeType: 'application/json' });
    const part = (t, x) => '--' + b + '\r\nContent-Type: ' + t + '; charset=UTF-8\r\n\r\n' + x + '\r\n';
    const f = await (await api('upload/drive/v3/files' + (fileId ? '/' + fileId : '') + '?uploadType=multipart&fields=id', { method: fileId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: part('application/json', JSON.stringify(meta)) + part('application/json', json) + '--' + b + '--' })).json();
    fileId = f.id;
  }
  function pushSoon(ms) { clearTimeout(pushT); pushT = setTimeout(() => sync(false), ms || 2500); }
  // 先看雲端有沒有被別台改過，沒有才存上去
  async function sync(first) {
    if (!token || clash || busy) return;
    flush(); clearTimeout(pushT); pushT = null; // 直接看畫面上的積木，不等 Blockly 通知
    if (!first && cloud === 'ok' && (!rec || !rec.dirty)) return;
    const me = session; busy = true; show();
    try {
      const f = await head(); if (me !== session) return;
      if (f && !(rec && revOf(f) && (revOf(f) === rec.base || revOf(f) === rec.last))) {
        const json = await (await api('drive/v3/files/' + f.id + '?alt=media')).text(); if (me !== session) return;
        const v = { rev: revOf(f), json, name: f.description || '', t: Date.parse(f.modifiedTime) };
        if (rec && rec.json === json) { rec.base = v.rev; rec.dirty = false; store(); }
        else if (flush(), !edited && (!rec || !rec.dirty)) take(v);
        else { cloud = 'ok'; askClash(v); return; }
      } else if (rec && !f) rec.dirty = true;
      if (rec && rec.dirty && !failed) {
        const json = rec.json, name = rec.name, rev = Math.random().toString(36).slice(2, 12);
        rec.last = rev; store(); await upload(json, name, rev); if (me !== session) return;
        rec.base = rev; rec.dirty = rec.json !== json || rec.name !== name; store();
      }
      cloud = 'ok'; if (rec && !rec.dirty) edited = false;
    } catch (e) { if (me !== session) return; cloud = e.kind === 'login' ? 'login' : 'wait'; cloudErr = e.message; }
    finally { if (me === session) { busy = false; show(); } }
    if (cloud === 'wait') pushSoon(20000); else if (cloud === 'ok' && rec && rec.dirty) pushSoon();
  }
  let cloudErr = '', gsi = null;
  const loadGsi = () => gsi || (gsi = new Promise((ok, no) => {
    if (window.google && window.google.accounts) return ok();
    const e = document.createElement('script'); e.src = 'https://accounts.google.com/gsi/client'; e.onload = ok;
    e.onerror = () => { gsi = null; e.remove(); no(new Error('現在連不到 Google，請檢查網路')); }; document.head.appendChild(e);
  }));
  function connect() { // 要在按按鈕的當下叫，不然瀏覽器會擋登入視窗
    return new Promise((ok, no) => {
      window.google.accounts.oauth2.initTokenClient({ client_id: CLIENT, scope: 'https://www.googleapis.com/auth/drive.file',
        callback: (r) => {
          if (r.error) return no(new Error('沒有連接成功（' + r.error + '）'));
          if (!/drive\.file/.test(r.scope || '')) return no(new Error('沒有存檔的權限：請再連接一次，並勾選 Google 雲端硬碟那一項'));
          token = r.access_token; localStorage.setItem(LINK, '1');
          sessionStorage.setItem(TOK, JSON.stringify({ token, end: Date.now() + (r.expires_in - 60) * 1000 })); ok();
        },
        error_callback: (e) => no(new Error(e && e.type === 'popup_failed_to_open' ? '瀏覽器擋住了登入視窗，請允許彈出視窗再試一次' : '登入視窗關掉了，還沒連接')) }).requestAccessToken({ prompt: '' });
    });
  }
  function unlink() { // 換人用這台時：忘掉這個帳號。雲端硬碟裡的檔案還在
    if (token && window.google && window.google.accounts) window.google.accounts.oauth2.revoke(token, () => {});
    session++; busy = false; token = null; fileId = null; cloud = 'none'; clearTimeout(pushT); pushT = null; hideClash();
    localStorage.removeItem(LINK); sessionStorage.removeItem(TOK);
    if (rec) { delete rec.base; delete rec.last; rec.dirty = true; store(); }
  }
  function take(v) {
    if (edited || rec) keepOld(current(), App.name);
    try { put(v.json, v.name); } catch (e) { alert('雲端的存檔打不開：' + e.message); return false; }
    rec = { t: Date.now(), name: App.name, json: current(), tab: TAB, base: v.rev, dirty: false };
    edited = false; clearTimeout(timer); timer = null; store(); window.KiboDirty = failed; hideClash(); show();
    return true;
  }
  function hideClash() { clash = null; const b = $('clashBar'); if (b) b.remove(); }
  function askClash(v) { // 兩邊都改過：讓他自己選，沒選的那份留在舊的紀錄
    hideClash(); clash = v;
    const d = document.createElement('div'); d.id = 'clashBar'; d.className = 'notebar';
    d.innerHTML = '☁️ 別的地方（另一台裝置或分頁）也改了這份積木。要用哪一份？沒選的會留在「舊的紀錄」。<br><button id="clNew">換成那一份</button> <button id="clMine">留著這一份</button>';
    document.body.prepend(d);
    $('clNew').onclick = () => { flush(); take(v); };
    $('clMine').onclick = () => { keepOld(v.json, v.name, v.t); hideClash(); flush(); if (!rec) rec = { t: Date.now(), name: App.name, json: current(), tab: TAB }; rec.base = v.rev; rec.dirty = true; store(); sync(true); };
  }
  // ---------------- 畫面 ----------------
  const chip = document.createElement('button'); chip.id = 'autoChip'; chip.className = 'namechip'; chip.title = '自動存檔：按一下可以看舊的紀錄、連接自己的雲端';
  $('more').appendChild(chip);
  const dlg = document.createElement('dialog'); dlg.id = 'autoDlg';
  dlg.innerHTML = '<h3>☁️ 自動存檔</h3><p id="auState"></p>' +
    (CLIENT ? '<h4>存到我自己的 Google 雲端硬碟</h4><p class="n">連接以後，在另一台裝置登入同一個 Google 帳號，就能接著做。檔案「' + FILE + '」只在你自己的雲端硬碟裡。</p>' +
    '<div class="row"><button id="auLink"></button><button id="auUnlink">中斷連接</button></div>' : '') + '<p id="auErr"></p>' +
    '<h4>舊的紀錄</h4><div id="auHist"></div><div class="btns"><button id="auClose">關閉</button></div>';
  document.body.appendChild(dlg);
  function show() {
    const saving = timer || busy || (rec && rec.dirty && cloud === 'ok' && !clash);
    chip.textContent = failed ? '⚠️ 沒存到' : clash ? '⚠️ 選一份' : saving ? '⏳ 存檔中' : cloud === 'login' ? '🔑 再連接雲端' : rec && !rec.dirty && cloud === 'ok' ? '☁️ 已存雲端' : rec ? '💾 已存這台' : '☁️ 自動存檔';
    if (!dlg.open) return;
    $('auState').textContent = failed ? '這個瀏覽器不讓網頁存東西（可能是無痕模式），請用「💾 存檔」。' : !rec ? '改了積木就會自動存在這台裝置，不用按任何按鈕。'
      : '上次存檔：' + when(rec.t) + (cloud === 'ok' ? (rec.dirty ? '，正在存到雲端' : '，你的雲端硬碟也有一份') : cloud === 'login' ? '，只存在這台。登入過期了，請再連接一次' : cloud === 'wait' ? '，只存在這台。' + cloudErr + '，等一下會自動再試' : '，存在這台裝置');
    if (CLIENT) { $('auLink').textContent = linked() ? '🔑 再連接一次' : '☁️ 連接我的 Google 雲端'; $('auLink').hidden = cloud === 'ok' || cloud === 'wait'; $('auUnlink').hidden = !linked(); }
  }
  function showHist() {
    const box = $('auHist'), h = hist(); box.textContent = h.length ? '' : '還沒有。載入範例或開啟檔案時，原本的積木會留在這裡。';
    h.forEach((x) => {
      const r = document.createElement('div'), s = document.createElement('span'), b = document.createElement('button'); r.className = 'row';
      s.textContent = when(x.t) + '　' + (x.name || '我的程式') + '（' + count(x.json) + ' 塊）'; b.textContent = '拿回來';
      b.onclick = () => { flush(); try { App.load(JSON.parse(x.json)); App.name = x.name || '我的程式'; App.viewTopLeft(); save(); dlg.close(); } catch (e) { $('auErr').textContent = e.message; } };
      r.append(s, b); box.appendChild(r);
    });
  }
  chip.onclick = () => { flush(); $('auErr').textContent = ''; if (CLIENT) loadGsi().catch(() => {}); dlg.showModal(); show(); showHist(); };
  $('auClose').onclick = () => dlg.close();
  dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
  if (CLIENT) {
    $('auLink').onclick = async () => {
      const b = $('auLink'); b.disabled = true; $('auErr').textContent = '';
      try { if (!(window.google && window.google.accounts)) await loadGsi(); await connect(); flush(); session++; busy = false; fileId = null; await sync(true); if (clash) dlg.close(); else if (cloud !== 'ok') $('auErr').textContent = cloudErr; }
      catch (e) { $('auErr').textContent = e.message; }
      b.disabled = false; show();
    };
    $('auUnlink').onclick = () => { unlink(); show(); };
  }

  // ---------------- 啟動：接回上次的積木 ----------------
  pristine = current();
  const old = read(REC);
  if (old && typeof old.json === 'string') {
    try { put(old.json, old.name); rec = old; rec.json = current(); } catch (e) { console.warn(e); keepOld(old.json, old.name, old.t); }
  }
  if (CLIENT && linked()) { // 登入大約一小時有效；過期就要再按一次
    let t = null; try { t = JSON.parse(sessionStorage.getItem(TOK)); } catch (_) {}
    if (t && t.end > Date.now()) { token = t.token; sync(true); } else cloud = 'login';
  }
  show();
})();
