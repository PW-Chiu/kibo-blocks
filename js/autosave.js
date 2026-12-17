// ☁️ 自動存檔：
//  - 新的作品第一次改積木時先請他取檔名，取好才開始自動存檔；還沒取名以前只在這台暫存，免得不小心關掉就不見
//  - 每次改積木就存在這台裝置的瀏覽器裡，下次打開自動接回來
//  - 學生可以連接「自己的」Google 雲端硬碟，另外存一份在那裡，一個作品一個檔案，檔名就是作品的名字；別台裝置登入同一個帳號就能接回來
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

  // rec：目前的存檔。named = 取過檔名了，fileId = 雲端的哪個檔案，base = 這份積木對應的雲端版本，last = 最後一次送出的版本，dirty = 還沒存到雲端
  let rec = null, pristine = '', edited = false, failed = false, quiet = false, timer = null, named = false, asked = false, fresh = true; // fresh：剛打開，什麼都還沒動
  const hist = () => { const h = read(HIST); return Array.isArray(h) ? h.filter((x) => x && typeof x.json === 'string') : []; };
  function keepOld(json, name, t, r) {
    r = r || {};
    if (!json || json === pristine) return;
    let h = [{ t: t || Date.now(), name: name || '', json, named: r.named, fileId: r.fileId, base: r.base, last: r.last }, ...hist().filter((x) => x.json !== json)].slice(0, MAX_HIST);
    for (; h.length; h.pop()) try { localStorage.setItem(HIST, JSON.stringify(h)); return; } catch (_) {} // 放不下：丟掉最舊的
  }
  function store() {
    if (!rec) { localStorage.removeItem(REC); return; }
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
    if (rec ? rec.json === json && rec.name === App.name && !!rec.named === named : json === pristine) { window.KiboDirty = failed; show(); return; }
    const old = read(REC); // 同一台開了兩個分頁：不要默默蓋掉另一個分頁存的
    if (old && old.tab !== TAB && typeof old.json === 'string' && (!rec || old.t > rec.t) && old.json !== json) keepOld(old.json, old.name, old.t, old);
    if (!rec) rec = {};
    Object.assign(rec, { t: Date.now(), name: App.name, json, tab: TAB, named, dirty: true }); edited = true; fresh = false;
    store(); window.KiboDirty = failed; show(); if (token) pushSoon();
    if (!named && !asked) askSoon();
  }
  const touch = () => { edited = true; clearTimeout(timer); timer = setTimeout(save, 400); show(); };
  ws.addChangeListener((e) => { if (!e.isUiEvent && !quiet) touch(); });
  // 關掉、切走、重新整理以前先存好
  const flush = () => { if (!quiet) save(); }; // 沒改過的話 save() 什麼都不做
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', flush, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); if (pushT) sync(false); } else if (linked() && token && !edited && !(rec && rec.dirty)) sync(true); });

  let next = null; // 從「舊的紀錄」拿回來時，接回原本的雲端檔案
  App.beforeLoad = () => { // 要換成另一個作品了
    if (quiet) return;
    flush(); const r = rec; pushOld(r);
    keepOld(current(), App.name, 0, r);
    session++; busy = false; hideClash(); clearTimeout(pushT); pushT = null; clearTimeout(askT);
    rec = next ? Object.assign({}, next, { json: '', dirty: true }) : null; named = !!(next && next.named); asked = false; fresh = false; edited = false;
    if (!rec) store();
  };
  App.afterLoad = (isExample) => { if (quiet) return; if (isExample) pristine = current(); else if (!next) named = true; next = null; touch(); };
  App.renamed = () => { named = true; touch(); };
  function put(json, name) { // 換成某一份存檔，不算「學生改的」
    quiet = true;
    try { App.load(JSON.parse(json)); App.name = name || '我的程式'; App.viewTopLeft(); fresh = false; } finally { setTimeout(() => { quiet = false; }, 60); }
  }

  // ---------------- 雲端：自己的 Google 雲端硬碟 ----------------
  // cloud：none = 沒連接，login = 要再登入一次，wait = 連不到（等一下再試），ok = 正常
  const CLIENT = window.KIBO_GOOGLE_CLIENT || '', LINK = 'kibo-drive-linked', TOK = 'kibo-drive-token';
  const API = 'https://www.googleapis.com/', META = 'id,name,modifiedTime,appProperties';
  let cloud = 'none', token = null, files = [], pushT = null, clash = null, busy = false, session = 0;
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
  async function list() { // 這個網頁存過的檔案，新的在前面
    const q = encodeURIComponent("appProperties has { key='kibo' and value='autosave' } and trashed=false");
    return (files = (await (await api('drive/v3/files?q=' + q + '&orderBy=modifiedTime%20desc&pageSize=100&fields=files(' + META + ')')).json()).files || []);
  }
  const revOf = (f) => (f.appProperties && f.appProperties.rev) || '';
  const known = (r, f) => !!revOf(f) && (revOf(f) === r.base || revOf(f) === r.last);
  const titleOf = (f) => App.cleanName(f.name || '') || '我的程式';
  async function head(r) { // 這個作品在雲端的檔案；沒有就是 null
    if (r.fileId) try {
      const f = await (await api('drive/v3/files/' + r.fileId + '?fields=' + META + ',trashed')).json(); if (!f.trashed) return f;
    } catch (e) { if (e.kind !== 'gone') throw e; }
    delete r.fileId;
    const f = (await list()).find((x) => known(r, x)); if (f) r.fileId = f.id;
    return f || null;
  }
  const fetchFile = async (f) => ({ id: f.id, rev: revOf(f), name: titleOf(f), t: Date.parse(f.modifiedTime), json: await (await api('drive/v3/files/' + f.id + '?alt=media')).text() });
  async function upload(r, json, name, rev) {
    const b = 'kibo' + Math.random().toString(36).slice(2), meta = { name: name + '.json', appProperties: { kibo: 'autosave', rev } };
    if (!r.fileId) meta.mimeType = 'application/json';
    const part = (t, x) => '--' + b + '\r\nContent-Type: ' + t + '; charset=UTF-8\r\n\r\n' + x + '\r\n';
    const f = await (await api('upload/drive/v3/files' + (r.fileId ? '/' + r.fileId : '') + '?uploadType=multipart&fields=id', { method: r.fileId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: part('application/json', JSON.stringify(meta)) + part('application/json', json) + '--' + b + '--' })).json();
    r.fileId = f.id;
  }
  const newRev = () => Math.random().toString(36).slice(2, 12);
  async function pushOld(r) { // 換作品以前，把上一個還沒送出的改動送上去
    if (!r || !r.named || !r.dirty || !r.fileId || !token || busy || clash) return;
    const base = { base: r.base, last: r.last }, rev = r.last = newRev();
    try { const f = await head(r); if (f && known(base, f)) await upload(r, r.json, r.name, rev); } catch (e) { console.warn(e.message); }
  }
  function note(text) {
    const d = document.createElement('div'); d.className = 'notebar'; d.textContent = text; document.body.prepend(d); setTimeout(() => d.remove(), 7000);
  }
  // 停手 0.8 秒就上傳；一直改的話，最多 3 秒也會先上傳一次。失敗時 3、6、12、20 秒後再試
  let since = 0, fails = 0;
  function pushSoon(ms) {
    if (!pushT) since = Date.now();
    if (ms == null) ms = Math.min(800, Math.max(0, since + 3000 - Date.now()));
    clearTimeout(pushT); pushT = setTimeout(() => { pushT = null; sync(false); }, ms);
  }
  // 先看雲端有沒有被別台改過，沒有才存上去
  async function sync(first) {
    if (!token || clash || busy) return;
    flush(); clearTimeout(pushT); pushT = null; // 直接看畫面上的積木，不等 Blockly 通知
    if (!first && cloud === 'ok' && (!rec || !rec.named || !rec.dirty)) return;
    const me = session, r = rec; busy = true; show();
    try {
      if (!r || !r.named) { // 還沒有作品：剛打開就接回雲端最新的那個
        const f = (await list())[0], v = !r && fresh && f ? await fetchFile(f) : null; if (me !== session) return;
        flush(); if (v && !rec && fresh) take(v);
      } else {
        const f = await head(r); if (me !== session) return;
        if (f && !known(r, f)) {
          const v = await fetchFile(f); if (me !== session) return;
          if (r.json === v.json) { r.base = v.rev; r.dirty = r.name !== v.name; store(); }
          else if (flush(), !edited && !r.dirty) { take(v); }
          else { cloud = 'ok'; askClash(v); return; }
        }
        if (!f) { // 新檔案：雲端已經有同名的別的作品，就換個名字，不要蓋掉它
          r.dirty = true; const has = (n) => files.some((x) => titleOf(x) === n);
          if (has(App.name)) { const a = App.name; let i = 2; while (has(a + '-' + i)) i++; App.name = a + '-' + i; r.name = App.name; store(); note('你的雲端已經有「' + a + '」，這個作品改叫「' + App.name + '」'); }
        }
        if (rec === r && r.dirty && !failed) {
          const json = r.json, name = r.name, rev = newRev();
          r.last = rev; store(); await upload(r, json, name, rev); if (me !== session) return;
          r.base = rev; r.dirty = r.json !== json || r.name !== name; store();
        }
      }
      cloud = 'ok'; if (rec && !rec.dirty) edited = false;
    } catch (e) { if (me !== session) return; cloud = e.kind === 'login' ? 'login' : 'wait'; cloudErr = e.message; }
    finally { if (me === session) { busy = false; show(); } }
    if (cloud === 'wait') pushSoon(Math.min(20000, 3000 * 2 ** fails++)); else fails = 0;
    if (cloud === 'ok' && rec && rec.named && rec.dirty) pushSoon();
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
    session++; busy = false; token = null; files = []; cloud = 'none'; clearTimeout(pushT); pushT = null; hideClash();
    localStorage.removeItem(LINK); sessionStorage.removeItem(TOK);
    if (rec) { delete rec.base; delete rec.last; delete rec.fileId; rec.dirty = true; store(); }
  }
  function take(v) {
    if (edited || rec) keepOld(current(), App.name, 0, rec);
    try { put(v.json, v.name); } catch (e) { alert('雲端的存檔打不開：' + e.message); return false; }
    rec = { t: Date.now(), name: App.name, json: current(), tab: TAB, named: true, fileId: v.id, base: v.rev, dirty: false }; named = true;
    edited = false; clearTimeout(timer); timer = null; store(); window.KiboDirty = failed; hideClash(); show();
    return true;
  }
  function hideClash() { clash = null; const b = $('clashBar'); if (b) b.remove(); }
  function askClash(v) { // 兩邊都改過：讓他自己選，沒選的那份留在舊的紀錄
    hideClash(); clash = v;
    const d = document.createElement('div'); d.id = 'clashBar'; d.className = 'notebar';
    d.innerHTML = '☁️ 雲端的這個作品和這裡的不一樣（可能在別台改過）。要用哪一份？沒選的會留在「舊的紀錄」。<br><button id="clNew">用雲端的</button> <button id="clMine">用這裡的</button>';
    document.body.prepend(d);
    $('clNew').onclick = () => { flush(); take(v); };
    $('clMine').onclick = () => { keepOld(v.json, v.name, v.t); hideClash(); flush(); rec.fileId = v.id; rec.base = v.rev; rec.dirty = true; store(); sync(true); };
  }
  async function openCloud(f) { // 打開雲端的另一個作品
    flush(); if (rec && rec.named && rec.dirty) await sync(false);
    if (clash) { dlg.close(); return; }
    const v = await fetchFile(f); session++; busy = false;
    if (take(v)) dlg.close();
  }

  // ---------------- 先取檔名 ----------------
  const nd = document.createElement('dialog'); nd.id = 'nameDlg'; nd.className = 'auto';
  nd.innerHTML = '<form method="dialog"><h3>✏️ 先取個檔名</h3><p>取好名字，就會開始自動存檔。</p><div class="row"><input id="ndIn" maxlength="60" placeholder="例如：最短路線" autocomplete="off" spellcheck="false"><span class="ext">.json</span></div>' +
    '<p id="ndErr" class="err"></p><div class="btns"><button type="button" id="ndLater">等一下</button> <button type="submit" id="ndOk" class="main">開始自動存檔</button></div></form>';
  document.body.appendChild(nd);
  let askT = null;
  function askSoon() { clearTimeout(askT); askT = setTimeout(askName, 900); }
  function askName() {
    if (named || asked || !rec) return;
    // 正在拖積木、打字、選選單、跑程式，或開著別的視窗：等他做完
    if (timer || ws.isDragging() || Blockly.WidgetDiv.isVisible() || Blockly.DropDownDiv.isVisible() || App.running || document.hidden || document.querySelector('dialog[open], #contestDlg:not([hidden])')) return askSoon();
    asked = true; $('ndIn').value = ''; $('ndErr').textContent = ''; nd.showModal(); $('ndIn').focus();
  }
  function setName(raw) { // 回傳錯誤說明；沒問題就是空的
    const n = App.cleanName(raw); if (!n) return '請先打一個名字';
    App.name = n; named = true; save(); if (token) pushSoon(0); return '';
  }
  nd.querySelector('form').onsubmit = (e) => { const m = setName($('ndIn').value); $('ndErr').textContent = m; if (m) e.preventDefault(); };
  $('ndLater').onclick = () => nd.close();

  // ---------------- 畫面 ----------------
  const chip = document.createElement('button'); chip.id = 'autoChip'; chip.className = 'namechip'; chip.title = '自動存檔：按一下可以看舊的紀錄、連接自己的雲端';
  $('more').appendChild(chip);
  const dlg = document.createElement('dialog'); dlg.id = 'autoDlg'; dlg.className = 'auto';
  dlg.innerHTML = '<h3>☁️ 自動存檔</h3><p id="auState"></p><div class="row"><input id="auName" maxlength="60" placeholder="先取個檔名" autocomplete="off" spellcheck="false"><span class="ext">.json</span><button id="auRename"></button></div>' +
    (CLIENT ? '<h4>存到我自己的 Google 雲端硬碟</h4><p class="n">連接以後，在另一台裝置登入同一個 Google 帳號，就能接著做。一個作品一個檔案，只在你自己的雲端硬碟裡。</p>' +
    '<div class="row"><span id="auOn" hidden></span><button id="auLink"></button><button id="auUnlink">中斷連接</button></div><div id="auFiles"></div>' : '') + '<p id="auErr" class="err"></p>' +
    '<h4>舊的紀錄</h4><div id="auHist"></div><div class="btns"><button id="auClose">關閉</button></div>';
  document.body.appendChild(dlg);
  function show() {
    const saving = timer || busy || (rec && rec.named && rec.dirty && cloud === 'ok' && !clash);
    chip.textContent = failed ? '⚠️ 沒存到' : clash ? '⚠️ 選一份' : rec && !rec.named ? '✏️ 先取檔名' : timer ? '⏳ 存檔中' : saving ? '⬆️ 上傳中' : cloud === 'login' ? '🔑 再連接雲端' : rec && !rec.dirty && cloud === 'ok' ? '☁️ 已存雲端' : rec ? '💾 已存這台' : '☁️ 自動存檔';
    if (!dlg.open) return;
    $('auState').textContent = failed ? '這個瀏覽器不讓網頁存東西（可能是無痕模式），請用「💾 存檔」。' : !rec ? '開始改積木時會先請你取檔名，取好就自動存檔。' : !rec.named ? '還沒開始自動存檔：請先取檔名。（現在的積木只暫時留在這台裝置）'
      : '上次存檔：' + when(rec.t) + (cloud === 'ok' ? (rec.dirty ? '，這台已經存好，正在上傳到雲端' : '，你的雲端硬碟也有一份') : cloud === 'login' ? '，只存在這台。登入過期了，請再連接一次' : cloud === 'wait' ? '，只存在這台。' + cloudErr + '，等一下會自動再試' : '，存在這台裝置');
    $('auRename').textContent = rec && rec.named ? '改名' : '開始存檔'; $('auRename').parentNode.hidden = !rec; showFiles();
    if (CLIENT) { $('auLink').textContent = linked() ? '🔑 再連接一次' : '☁️ 連接我的 Google 雲端'; $('auLink').hidden = cloud === 'ok' || cloud === 'wait'; $('auUnlink').hidden = !linked();
      $('auOn').textContent = cloud === 'ok' ? '✅ 已連接' : cloud === 'wait' ? '⚠️ ' + (cloudErr || '連不到雲端') : ''; $('auOn').hidden = !$('auOn').textContent; }
  }
  function row(box, text, label, fn) {
    const r = document.createElement('div'), s = document.createElement('span'), b = document.createElement('button'); r.className = 'row';
    s.textContent = text; b.textContent = label;
    b.onclick = async () => { b.disabled = true; $('auErr').textContent = ''; try { await fn(); } catch (e) { $('auErr').textContent = e.message; } b.disabled = false; };
    r.append(s, b); box.appendChild(r);
  }
  let shown = '';
  function showFiles() {
    const box = $('auFiles'); if (!box) return;
    const l = token ? files.filter((f) => !rec || f.id !== rec.fileId) : [], k = l.map((f) => f.id + f.name + f.modifiedTime).join(); if (k === shown) return;
    shown = k; box.textContent = l.length ? '雲端裡的其他作品：' : '';
    l.forEach((f) => row(box, when(Date.parse(f.modifiedTime)) + '　' + titleOf(f), '打開', () => openCloud(f)));
  }
  function showHist() {
    const box = $('auHist'), h = hist(); box.textContent = h.length ? '' : '還沒有。載入範例或開啟檔案時，原本的積木會留在這裡。';
    h.forEach((x) => row(box, when(x.t) + '　' + (x.named === false ? '（沒取名）' : x.name || '我的程式') + '（' + count(x.json) + ' 塊）', '拿回來', () => {
      flush(); next = { named: x.named !== false, fileId: x.fileId, base: x.base, last: x.last };
      try { App.load(JSON.parse(x.json)); } catch (e) { next = null; throw e; }
      App.name = x.name || '我的程式'; App.viewTopLeft(); dlg.close();
    }));
  }
  chip.onclick = () => { flush(); $('auErr').textContent = ''; if (CLIENT) loadGsi().catch(() => {}); dlg.showModal(); $('auName').value = named ? App.name : ''; show(); showHist();
    if (token && !busy) list().then(show, () => {}); };
  $('auRename').onclick = () => { $('auErr').textContent = setName($('auName').value); $('auName').value = named ? App.name : ''; };
  $('auName').onkeydown = (e) => { if (e.key === 'Enter') $('auRename').click(); };
  $('auClose').onclick = () => dlg.close();
  dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
  if (CLIENT) {
    $('auLink').onclick = async () => {
      const b = $('auLink'); b.disabled = true; $('auErr').textContent = '';
      try { if (!(window.google && window.google.accounts)) await loadGsi(); await connect(); flush(); session++; busy = false; await sync(true); if (clash) dlg.close(); else if (cloud !== 'ok') $('auErr').textContent = cloudErr; }
      catch (e) { $('auErr').textContent = e.message; }
      b.disabled = false; show();
    };
    $('auUnlink').onclick = () => { unlink(); show(); };
  }

  // ---------------- 啟動：接回上次的積木 ----------------
  pristine = current();
  const old = read(REC);
  if (old && typeof old.json === 'string') {
    try { put(old.json, old.name); rec = old; rec.json = current(); if (rec.named == null) rec.named = rec.name !== '我的程式'; named = rec.named; if (!named) askSoon(); } catch (e) { console.warn(e); keepOld(old.json, old.name, old.t, old); }
  }
  if (CLIENT && linked()) { // 登入大約一小時有效；過期就要再按一次
    let t = null; try { t = JSON.parse(sessionStorage.getItem(TOK)); } catch (_) {}
    if (t && t.end > Date.now()) { token = t.token; sync(true); } else cloud = 'login';
  }
  show();
})();
