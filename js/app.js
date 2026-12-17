// 主程式：建立積木工作區、連接模擬器、3D 舞台、程式碼檢視
(function () {
  const $ = (id) => document.getElementById(id);
  const STORE = 'kibo-blocks-project-v1'; // 舊版用來記住積木；現在只會把它刪掉

  // ---------------- 積木工作區 ----------------
  const theme = Blockly.Theme.defineTheme('kibo', {
    base: Blockly.Themes.Zelos || Blockly.Themes.Classic,
    fontStyle: { family: '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif', size: 12 },
    componentStyles: { workspaceBackgroundColour: '#f9f9fb', toolboxBackgroundColour: '#ffffff', flyoutBackgroundColour: '#f2f4f8', flyoutOpacity: 1 },
  });
  // 手機（直的或橫的）：捲動條變細、積木小一點、積木選單裡的長說明折成兩行。條件要和 app.css 的手機版面一樣
  const PHONE = window.matchMedia('(max-width: 600px), (max-height: 500px) and (max-width: 1000px)'), phone = PHONE.matches;
  if (phone) {
    Blockly.Scrollbar.scrollbarThickness = 14;
    const fold = (list) => list.flatMap((x) => {
      if (x.contents) x.contents = fold(x.contents);
      if (x.kind !== 'label' || x.text.length <= 22) return [x];
      const ind = x.text.match(/^ */)[0], out = []; let t = x.text;
      for (; t.length > 22; t = ind + t.slice(22)) out.push({ kind: 'label', text: t.slice(0, 22) }, { kind: 'sep', gap: '4' });
      return [...out, { kind: 'label', text: t }];
    });
    window.KIBO_TOOLBOX.contents = fold(window.KIBO_TOOLBOX.contents);
  }
  const ws = Blockly.inject('blocklyDiv', {
    toolbox: window.KIBO_TOOLBOX, renderer: 'zelos', theme, media: 'vendor/blockly/media/',
    grid: { spacing: 40, length: 2, colour: '#dde', snap: true },
    zoom: { controls: true, wheel: true, startScale: phone ? 0.7 : 0.8, maxScale: 2, minScale: 0.3, scaleSpeed: 1.15 },
    trashcan: true, move: { scrollbars: true, drag: true, wheel: true }, sounds: true,
  });
  window.KiboWS = ws;
  // 變數刪掉又重建同名的，再按復原時 Blockly 會出錯：略過那一步就好
  const undo0 = ws.undo.bind(ws); ws.undo = (redo) => { try { undo0(redo); } catch (e) { console.warn('復原略過一步', e); } };
  let errMark = null; // 出錯的積木（叉叉）
  window.KiboApp = { get world() { return world; }, get running() { return !!runner; },
    load: (s) => loadState(s), viewTopLeft: () => viewTopLeft(), cleanName: (n) => cleanName(n), get name() { return projName; }, set name(n) { projName = n; } };

  // 先在看不見的地方試載一次：檔案壞掉的話就不要動到目前的積木
  function checkState(state) {
    if (!state || typeof state !== 'object' || !state.blocks || !Array.isArray(state.blocks.blocks)) throw new Error('這不是 Kibo 積木的存檔（或檔案壞掉了）');
    const t = new Blockly.Workspace();
    try { Blockly.serialization.workspaces.load(JSON.parse(JSON.stringify(state)), t); window.KiboGen.genJS(t); }
    catch (e) { console.warn(e); throw new Error('檔案裡有不認識的積木，或檔案壞掉了'); } finally { t.dispose(); }
  }
  function loadState(state, isExample) {
    checkState(state);
    if (window.KiboApp.beforeLoad) window.KiboApp.beforeLoad(); // 自動存檔：先留一份舊的
    Blockly.Events.disable();
    clearErrMark();
    try { ws.clear(); Blockly.serialization.workspaces.load(state, ws); } finally { Blockly.Events.enable(); }
    ensureHat(); refreshCode();
    ws.clearUndo(); setTimeout(() => ws.clearUndo(), 0); // 復原（Ctrl+Z）不要跑回上一個檔案的積木
    if (window.KiboApp.afterLoad) setTimeout(window.KiboApp.afterLoad, 0, isExample);
  }
  // 把畫面移到最左上角的積木（開始積木）
  function viewTopLeft() {
    const tops = ws.getTopBlocks(true); if (!tops.length) return;
    const m = ws.getMetrics(), xy = tops[0].getRelativeToSurfaceXY();
    ws.scroll(-(xy.x * ws.scale) + 20, -(xy.y * ws.scale) + 20);
    if (m) Blockly.svgResize(ws);
  }
  function ensureHat() {
    if (!ws.getTopBlocks(false).some((b) => b.type === 'kibo_on_start')) {
      const b = ws.newBlock('kibo_on_start'); b.initSvg(); b.render(); b.moveBy(30, 30);
    }
  }
  // 範例選單
  const exSel = $('exampleSel');
  for (const [k, ex] of Object.entries(window.KIBO_EXAMPLES)) { const o = document.createElement('option'); o.value = k; o.textContent = ex.title; o.title = ex.desc; exSel.appendChild(o); }
  $('btnLoadEx').onclick = () => {
    const ex = window.KIBO_EXAMPLES[exSel.value];
    if (ws.getAllBlocks(false).length > 1 && !confirm('載入「' + ex.title + '」會取代目前的積木，確定嗎？\n（原本的積木會留在「自動存檔」的舊紀錄裡）')) return;
    loadState(ex.ws, true); projName = '我的程式'; ws.cleanUp(); viewTopLeft(); setTimeout(() => { window.KiboDirty = false; }, 500); logLine('sys', '已載入範例：' + ex.title + ' — ' + ex.desc);
  };
  // 積木有改（自動存檔在 autosave.js）
  let saveTimer = null;
  ws.addChangeListener((e) => {
    if (e.isUiEvent) return;
    // 程式真的改了，舊的叉叉就不準了（只是搬動旁邊的積木不算）
    if (errMark && (!ws.getBlockById(errMark.id) || (!ws.isDragging() && window.KiboGen.genJS(ws).code !== errMark.code))) clearErrMark();
    clearTimeout(saveTimer);
    window.KiboDirty = true; // autosave.js 存好以後會改回 false；存不了時，離開前才提醒
    saveTimer = setTimeout(refreshCode, 300);
  });
  // 存檔／開啟／下載 Python
  function download(name, text, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  // 存檔：先取名字再下載。開啟檔案後，名字會自動帶入那個檔名
  let projName = '我的程式';
  const cleanName = (s) => s.replace(/\.json$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().replace(/\.+$/, '').slice(0, 60);
  const saveHint = () => {
    const raw = $('saveName').value, n = cleanName(raw);
    $('saveOk').disabled = !n;
    $('saveHint').textContent = !n ? '請先取一個名字' : '會下載成「' + n + '.json」' + (n !== raw.replace(/\.json$/i, '').trim() ? '（檔名不能用 \\ / : * ? " < > |，已自動拿掉）' : '');
  };
  $('btnSave').onclick = () => { $('saveName').value = projName; saveHint(); $('saveDlg').showModal(); $('saveName').select(); };
  $('saveName').oninput = saveHint;
  $('saveCancel').onclick = () => $('saveDlg').close();
  $('saveDlg').querySelector('form').onsubmit = () => {
    const n = cleanName($('saveName').value); if (!n) return false;
    projName = n; if (window.KiboApp.renamed) window.KiboApp.renamed();
    download(n + '.json', JSON.stringify(Blockly.serialization.workspaces.save(ws), null, 1), 'application/json');
    logLine('sys', '已存檔：' + n + '.json（在瀏覽器的「下載」資料夾）');
  };
  $('btnOpen').onclick = () => $('fileOpen').click();
  $('fileOpen').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      let data; try { data = JSON.parse(await f.text()); } catch (_) { throw new Error('這不是 Kibo 積木的存檔（或檔案壞掉了）'); }
      loadState(data); projName = cleanName(f.name.replace(/ ?\(\d+\)(?=\.json$)/i, '')) || projName; logLine('sys', '已開啟 ' + f.name); } catch (err) { alert('無法開啟「' + f.name + '」：' + err.message + '\n目前的積木沒有被改動。'); }
    e.target.value = '';
  };
  $('btnPy').onclick = () => download('user_template.py', fullPython(), 'text/x-python');

  // ---------------- Python 程式碼檢視 ----------------
  function userPython() { return window.KiboGen.genPython(ws).code; }
  function fullPython() { return window.KiboPyTemplate.build(userPython()); }
  function highlightPy(src) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return src.split('\n').map((line) => {
      const ci = line.search(/#(?=(?:[^'"]|'[^']*'|"[^"]*")*$)/);
      let code = ci >= 0 ? line.slice(0, ci) : line, com = ci >= 0 ? line.slice(ci) : '';
      code = esc(code).replace(/('[^']*'|"[^"]*")|\b(def|class|return|if|elif|else|while|for|in|not|and|or|import|from|as|global|try|except|finally|with|pass|break|continue|True|False|None|lambda)\b|\b(api|rospy)\b|\b(\d+\.?\d*)\b/g,
        (m, s, kw, ap, n) => (s ? '<span class="str">' + s + '</span>' : kw ? '<span class="kw">' + kw + '</span>' : ap ? '<span class="api">' + ap + '</span>' : '<span class="num">' + n + '</span>'));
      return code + (com ? '<span class="com">' + esc(com) + '</span>' : '');
    }).join('\n');
  }
  function refreshCode() {
    if (!$('pane-code').classList.contains('active')) return;
    const src = $('chkOnlyUser').checked ? userPython() : fullPython();
    $('codeView').innerHTML = highlightPy(src);
  }
  $('chkOnlyUser').onchange = refreshCode;
  $('btnCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(fullPython()); $('btnCopy').textContent = '✅ 已複製'; }
    catch (_) { const r = document.createRange(); r.selectNodeContents($('codeView')); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand('copy'); $('btnCopy').textContent = '✅ 已複製'; }
    setTimeout(() => { $('btnCopy').textContent = '📋 複製'; }, 1500);
  };

  // ---------------- 右邊面板：平常收起，按執行或「顯示舞台」才打開 ----------------
  const mainEl = document.querySelector('main');
  function setSide(open) {
    mainEl.classList.toggle('side-hidden', !open);
    $('btnSide').textContent = open ? '◀ 收起' + (PHONE.matches ? '' : '舞台') : '🛰️ ' + (PHONE.matches ? '' : '顯示') + '舞台';
    if (!open && PHONE.matches) setPrint(false); // 手機：位置留給積木
    Blockly.svgResize(ws); window.dispatchEvent(new Event('resize'));
    if (open) refreshCode();
  }
  // 舞台放大到整個畫面（手機很好用）
  $('btnFs').onclick = () => {
    const st = $('stage'), on = !st.classList.contains('fs');
    st.classList.toggle('fs', on);
    $('btnFs').textContent = on ? '✕ 縮小' : '⛶ 放大';
    window.dispatchEvent(new Event('resize'));
  };
  $('btnSide').onclick = () => setSide(mainEl.classList.contains('side-hidden'));

  // 手機：範例、存檔、名字收在 ☰ 裡；舞台的設定收在 ⚙️ 裡
  const more = $('more'), closeMore = () => more.classList.remove('open');
  $('btnMore').onclick = (e) => { e.stopPropagation(); more.classList.toggle('open'); };
  more.addEventListener('click', (e) => { if (e.target.closest('button')) closeMore(); });
  window.addEventListener('pointerdown', (e) => { if (!e.target.closest || !e.target.closest('#more, #btnMore')) closeMore(); }, true);
  $('btnCtl').onclick = () => { document.querySelector('.simctl').classList.toggle('open'); window.dispatchEvent(new Event('resize')); };
  PHONE.addEventListener('change', () => { closeMore(); setSide(!mainEl.classList.contains('side-hidden')); });

  // ---------------- 分頁、分隔線 ----------------
  document.querySelectorAll('.tab').forEach((t) => t.onclick = () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.id === 'pane-' + t.dataset.tab));
    refreshCode(); window.dispatchEvent(new Event('resize'));
  });
  $('helpView').innerHTML = window.KIBO_HELP;
  (function splitter() {
    const sp = $('splitter'), side = $('side');
    sp.onpointerdown = (e) => {
      sp.setPointerCapture(e.pointerId);
      sp.onpointermove = (ev) => { const w = Math.max(340, Math.min(window.innerWidth - 320, window.innerWidth - ev.clientX)); side.style.flex = '0 0 ' + w + 'px'; Blockly.svgResize(ws); };
      sp.onpointerup = () => { sp.onpointermove = null; };
    };
    new ResizeObserver(() => Blockly.svgResize(ws)).observe($('blocklyArea'));
  })();

  // ---------------- 任務選單 ----------------
  const mSel = $('missionSel');
  // 🎲 隨機佈局：每次按執行都換一張新地圖（1～11 號抽 7 個 + 終點 12 號）
  let curKey = null;
  { const o = document.createElement('option'); o.value = 'RND'; o.textContent = '🎲 隨機佈局（12 點抽 8 點）'; mSel.appendChild(o); }
  // 「固定檢查點」：勾選後隨機佈局不再換，重新整理網頁也還是同一組（比賽佈局本來就是固定的）
  const FIX = 'kibo-fix-layout', chkFix = $('chkFix');
  let rndKey = null, fixed = false;
  try { const k = localStorage.getItem(FIX); if (/^R\d+$/.test(k || '') && window.kiboMission(k)) { rndKey = k; fixed = true; } } catch (_) {}
  const pickKey = (fresh) => {
    const rnd = mSel.value === 'RND';
    if (!rnd) curKey = mSel.value;
    else { if (!rndKey || (fresh && !fixed)) rndKey = window.kiboRandomKey(); curKey = rndKey; }
    chkFix.checked = !rnd || fixed; chkFix.disabled = !rnd;
    $('fixKey').textContent = rnd && fixed ? '（' + rndKey + '）' : '';
    return curKey;
  };
  chkFix.onchange = () => {
    fixed = chkFix.checked;
    try { if (fixed) localStorage.setItem(FIX, rndKey); else localStorage.removeItem(FIX); } catch (_) {}
    pickKey(false);
  };
  const keyLabel = () => (/^R/.test(curKey) ? '隨機佈局 ' + curKey : mSel.options[mSel.selectedIndex].text);
  const keys = Object.keys(window.KIBO_MISSIONS).sort((a, b) => (a[0] === b[0] ? a.localeCompare(b) : a[0] === 'W' ? -1 : 1));
  for (const k of keys) {
    const M = window.KIBO_MISSIONS[k], o = document.createElement('option');
    o.value = k; o.textContent = (k[0] === 'W' ? '比賽佈局 ' : '隨機佈局 ') + k.slice(1) + '（' + (M.mission.checkpoint_count - 1) + ' 點 + 終點）';
    mSel.appendChild(o);
  }

  // ---------------- 檢查點資料：讓學生看到「檢查點清單」裡面到底長什麼樣子 ----------------
  function renderData() {
    const M = window.kiboMission(pickKey(false)), gid = M.mission.goalpoint_id, K = window.KMath;
    const f = (v) => '(' + v.map((c) => c.toFixed(2)).join(', ') + ')';
    const cps = M.mission.checkpoints;
    const f4 = (v) => '[' + v.map((c) => c.toFixed(2)).join(', ') + ']';
    let h = '<h3>三張清單</h3>' +
      '<p>這個任務有 <b>' + cps.length + '</b> 個檢查點（包含終點）。資料分成三張清單，<b>順序都一樣</b>：第 1 個座標就是第 1 個 ID 的座標。</p>' +
      '<p><span class="blk">檢查點 ID 清單</span> = [' + cps.map((c) => c.checkpoint_id).join(', ') + ']</p>' +
      '<p><span class="blk">檢查點座標清單</span> = [' + cps.slice(0, 2).map((c) => f4(c.position)).join(', ') + ', …]</p>' +
      '<p><span class="blk">檢查點方向清單</span> = [' + cps.slice(0, 2).map((c) => c.attitude ? f4(c.attitude.quaternion) : '—').join(', ') + ', …]</p>' +
      '<p>清單的順序不是最好的飛行順序，路線要自己排。知道 ID 以後，用 <span class="blk">檢查點 ID … 的 座標</span> 就能查到它在哪裡。</p>' +
      '<h3>目前任務（' + keyLabel() + '）</h3>' +
      '<table><tr><th>第幾個</th><th>ID</th><th>座標 [x, y, z]</th><th>方向 [x, y, z, w]</th><th>離起點</th></tr>';
    cps.forEach((c, i) => {
      const goal = c.checkpoint_id === gid;
      h += '<tr' + (goal ? ' class="goal"' : '') + '><td>' + (i + 1) + '</td><td>' + c.checkpoint_id + (goal ? ' 🏁 終點' : '') + '</td><td>' + f4(c.position) + '</td><td>' + (c.attitude ? f4(c.attitude.quaternion) : '—') + '</td><td>' +
        K.v_dist(M.start, c.position).toFixed(2) + ' m</td></tr>';
    });
    h += '</table><p>機器人起點：' + f(M.start) + '。單位都是公尺。</p>';
    h += '<h3>進階：一個檢查點的全部資料</h3>' +
      '<p><span class="blk">檢查點清單（全部資料）</span> 的每一項是一包資料（Python 叫「字典」），用 <span class="blk">… 的 …</span> 積木拿出裡面的東西：</p>' +
      '<table><tr><th>積木選項</th><th>意思</th><th>Python 寫法</th></tr>' +
      '<tr><td>ID</td><td>檢查點編號，通知評審時要用</td><td><code>檢查點[\'checkpoint_id\']</code></td></tr>' +
      '<tr><td>座標</td><td>機器人中心要到的地方 [x, y, z]</td><td><code>檢查點[\'position\']</code></td></tr>' +
      '<tr><td>方向</td><td>到了以後機器人要轉成的姿態（四元數），決定相機方向和 roll</td><td><code>檢查點[\'attitude\'][\'quaternion\']</code></td></tr>' +
      '<tr><td>marker 位置</td><td>牆上 AR marker 的位置，相機要對準它</td><td><code>檢查點[\'marker_pose\'][\'position\']</code></td></tr>' +
      '<tr><td>Lv3 距離半徑</td><td>距離多近才算 Lv3（通常 0.1 m）</td><td><code>score_bands</code></td></tr>' +
      '<tr><td>Lv3 置中角／roll 角</td><td>角度差多少以內算 Lv3（通常 10°）</td><td><code>centering_bands／roll_bands</code></td></tr></table>';
    const ex = JSON.parse(JSON.stringify(cps[0]));
    const round = (o) => Array.isArray(o) ? o.map(round) : (o && typeof o === 'object') ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)])) : (typeof o === 'number' ? Math.round(o * 1000) / 1000 : o);
    h += '<h3>第 1 個檢查點「原本」長這樣（評審傳給程式的 JSON）</h3><pre>' + JSON.stringify(round(ex), null, 2).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</pre>';
    $('dataView').innerHTML = h;
  }
  mSel.addEventListener('change', renderData);

  // ---------------- 記錄視窗 ----------------
  const con = $('console');
  let conTimer = null;
  function logLine(kind, text, t) {
    const d = document.createElement('div'); d.className = kind;
    if (t != null) { const s = document.createElement('span'); s.className = 't'; s.textContent = '[' + t.toFixed(2) + ']'; d.appendChild(s); }
    d.appendChild(document.createTextNode(text)); con.appendChild(d);
    while (con.childNodes.length > 1500) con.removeChild(con.firstChild);
    if (!conTimer) conTimer = setTimeout(() => { conTimer = null; con.scrollTop = con.scrollHeight; }, 60); // 印很多行時，每行都捲動會很慢
  }

  // ---------------- print 輸出框（積木區下面；一有東西印出來就自動打開） ----------------
  const pBox = $('printBox'), pOut = $('printOut'), pBuf = [];
  let pTimer = null;
  function setPrint(open) {
    if (pBox.classList.contains('open') === open) return;
    pBox.classList.toggle('open', open); $('printToggle').textContent = open ? '▼ 收起' : '▲ 打開';
    Blockly.svgResize(ws);
  }
  function printFlush() { // 一次畫一批，迴圈裡狂印也不會卡
    pTimer = null;
    const frag = document.createDocumentFragment();
    for (const [kind, text, t] of pBuf.splice(0).slice(-300)) {
      const d = document.createElement('div'); d.className = kind;
      const s = document.createElement('span'); s.className = 't'; s.textContent = t.toFixed(1) + ' 秒'; d.append(s, text); frag.appendChild(d);
    }
    pOut.appendChild(frag);
    while (pOut.childNodes.length > 300) pOut.removeChild(pOut.firstChild);
    pOut.scrollTop = pOut.scrollHeight;
  }
  function printLine(kind, text, t) {
    setPrint(true); pBuf.push([kind, String(text), t || 0]);
    if (!pTimer) pTimer = setTimeout(printFlush, 60);
  }
  $('printToggle').onclick = () => setPrint(!pBox.classList.contains('open'));
  $('printClear').onclick = () => { pBuf.length = 0; pOut.innerHTML = ''; };

  renderData();

  // ---------------- 舞台與模擬 ----------------
  let runCount = 0;
  let stage = null, world = null, runner = null, lastEvent = 0, frameReq = false, focusCp = null;
  function withStage(fn) { if (window.KiboStage) fn(); else window.addEventListener('kibo-stage-ready', fn, { once: true }); }
  withStage(() => {
    try { stage = new window.KiboStage($('stage')); } catch (e) { $('stage').textContent = '這台電腦的瀏覽器不支援 3D（WebGL），模擬仍可執行。'; }
    $('chkFollow').onchange = () => { if (stage) stage.follow = $('chkFollow').checked; };
    newWorld();
  });
  function newWorld(fresh) {
    world = new window.KiboSim.World(pickKey(fresh), { disturb: $('chkDist').checked, course: $('courseSel').value, judge: $('judgeSel').value, late: $('chkLate').checked, seed: Number($('seedInp').value) || 1 });
    lastEvent = 0; focusCp = null;
    if (stage) stage.setMission(world);
    renderScores(); renderHud(); renderData();
  }
  mSel.onchange = () => { if (!runner) newWorld(true); };
  ['chkDist', 'courseSel', 'judgeSel', 'chkLate', 'seedInp'].forEach((id) => $(id).onchange = () => { if (!runner) newWorld(); });
  $('speedSel').onchange = () => { if (runner) runner.setSpeed(Number($('speedSel').value)); };

  function renderHud() {
    if (!world) return;
    const sc = world.score();
    $('hTime').textContent = (world.startT == null ? '未開始' : sc.T.toFixed(1) + ' s');
    $('hPos').textContent = world.p.map((c) => c.toFixed(2)).join(', ');
    $('hSpd').textContent = window.KMath.v_len(world.v).toFixed(3) + ' m/s';
    $('hScore').textContent = sc.total.toFixed(2) + (sc.finished ? '' : '（暫）');
    const passed = Object.values(world.results).filter((r) => r.band > 0).length;
    $('miniHud').innerHTML = '⏱ ' + $('hTime').textContent + '<br>🏆 ' + $('hScore').textContent + '<br>📍 ' + passed + ' / ' + world.mission.checkpoints.length;
  }
  function renderScores() {
    const tb = $('scoreTbl').querySelector('tbody'); tb.innerHTML = '';
    const gid = world.mission.goalpoint_id;
    const ids = world.mission.checkpoints.map((c) => c.checkpoint_id).sort((a, b) => (a === gid) - (b === gid) || a - b);
    for (const id of ids) {
      const r = world.results[id], tr = document.createElement('tr');
      const lv = r ? r.band : null;
      const cells = [(id === gid ? '🏁 終點 ' : '📍 ') + id, lv == null ? '—' : lv > 0 ? 'Lv' + lv : '失敗',
        r ? r.dist.toFixed(3) + ' m' : '', r && r.center != null ? r.center.toFixed(1) + '°' : '', r && r.roll != null ? r.roll.toFixed(1) + '°' : '',
        r && world.startT != null ? (r.t - world.startT).toFixed(1) + ' s' : ''];
      cells.forEach((c, i) => { const td = document.createElement('td'); td.textContent = c; if (i === 1 && lv != null) td.className = 'lv' + lv; tr.appendChild(td); });
      tb.appendChild(tr);
    }
  }
  // 評審事件即時印出，和程式的記錄照時間順序排好
  function flushEvents() {
    if (!world) return;
    let changed = false;
    while (lastEvent < world.events.length) {
      const e = world.events[lastEvent++];
      logLine(e.kind === 'notify' ? 'sys' : e.kind, '⚖️ ' + e.text, e.t);
      if (e.kind === 'pass' || e.kind === 'fail') changed = true;
    }
    if (changed) { renderScores(); if (stage) for (const [cid, r] of Object.entries(world.results)) stage.markResult(Number(cid), r.band); }
  }
  function frame() {
    if (frameReq) return; frameReq = true;
    requestAnimationFrame(() => {
      frameReq = false; if (!world) return;
      flushEvents();
      if (stage) stage.update(world, focusCp);
      renderHud();
    });
  }

  // ---------------- 出錯的積木：畫紅框和叉叉 ----------------
  function clearErrMark() {
    if (!errMark) return;
    const m = errMark; errMark = null;
    m.badge.remove(); m.root.classList.remove('kibo-err');
  }
  function showErrBlock(center) {
    const b = errMark && ws.getBlockById(errMark.id); if (!b) return;
    // 小螢幕打開舞台時看不到積木：先收起舞台
    if (getComputedStyle($('blocklyDiv')).display === 'none') setSide(false);
    if (center) setTimeout(() => ws.centerOnBlock(b.id, true), 60);
  }
  function markError(id, msg) {
    clearErrMark();
    const b = id && ws.getBlockById(id); if (!b || !b.rendered) return false;
    const NS = 'http://www.w3.org/2000/svg', el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); p.appendChild(e); return e; };
    const root = b.getSvgRoot(), badge = el('g', { class: 'kibo-err-badge' }, root);
    el('circle', { r: 15, class: 'bg' }, badge);
    el('path', { d: 'M-6,-6 L6,6 M6,-6 L-6,6', class: 'x' }, badge);
    el('title', {}, badge).textContent = msg;
    root.classList.add('kibo-err');
    // 按叉叉 → 再看一次原因
    badge.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    badge.addEventListener('click', (e) => { e.stopPropagation(); alert('❌ ' + msg); });
    errMark = { id, badge, root, code: window.KiboGen.genJS(ws).code };
    return true;
  }

  $('btnRun').onclick = async () => {
    if (runner) return;
    clearErrMark();
    if (ws.isDragging()) return; // 積木還拿在手上
    setSide(true);
    let code, hats; try { ({ code, hats } = window.KiboGen.genJS(ws)); } catch (e) { console.error(e); alert('這些積木沒辦法變成程式，請檢查有沒有怪怪的積木。'); return; }
    if (!hats) { alert('找不到「🚩 當 程式開始執行 時」積木，請從「事件」拖一個出來。'); return; }
    if (hats > 1) logLine('warn', '工作區有 ' + hats + ' 個開始積木，只會執行第一個。');
    con.innerHTML = ''; pBuf.length = 0; pOut.innerHTML = '';
    newWorld(mSel.value === 'RND' && runCount++ > 0); if (stage) stage.clearTrail();
    runner = new window.KiboRuntime.Runner(world, {
      log: (lvl, msg) => {
        const k = lvl === 'err' ? 'err' : lvl === 'warn' ? 'warn' : '';
        flushEvents(); logLine(k, msg, world.t); printLine(k, msg, world.t);
      },
      frame, tmax: () => 900,
      highlight: (id) => { try { ws.highlightBlock(id); } catch (_) {} },
    });
    runner.setSpeed(Number($('speedSel').value));
    const w0 = world; // 記住這一次的世界：馬上又按執行時，才不會拿錯
    // 3D 視線：最近一次通知或最接近的檢查點
    const origNotify = world.notify.bind(world);
    world.notify = (cid, cb) => { focusCp = world.cps[cid] || null; return origNotify(cid, cb); };
    $('btnRun').disabled = true; $('btnStop').disabled = false;
    logLine('sys', '▶ 開始執行（任務：' + keyLabel() + '）', 0);
    const res = await runner.run(code);
    ws.highlightBlock(null);
    flushEvents(); frame();
    if (!res.ok) {
      const marked = markError(res.blockId, res.error && res.error.message ? res.error.message : String(res.error));
      if (marked && getComputedStyle($('blocklyDiv')).display !== 'none') showErrBlock(true);
      if (marked) setTimeout(() => { // 按那一行錯誤 → 跳到出錯的積木
        const lines = pOut.querySelectorAll('.err'), l = lines[lines.length - 1]; if (!l) return;
        const a = document.createElement('button'); a.className = 'goerr'; a.textContent = '👉 找到這塊積木'; a.onclick = () => showErrBlock(true); l.appendChild(a); pOut.scrollTop = pOut.scrollHeight;
      }, 400);
    }
    setTimeout(() => {
      if (world !== w0) return; // 已經開始下一次了
      const sc = world.score();
      if (!res.ok) { printLine('err', '❌ 程式錯誤：' + (res.error && res.error.message ? res.error.message : res.error), world.t); logLine('err', '❌ 程式錯誤：' + (res.error && res.error.message ? res.error.message : res.error), world.t); console.error(res.error); }
      else if (res.stopped) logLine('warn', '⏹ 已停止', world.t);
      const passed = Object.values(world.results).filter((r) => r.band > 0).length;
      logLine(sc.finished && world.goal && world.goal.ok ? 'pass' : 'warn',
        '🏆 結果：檢查點分數 ' + sc.pts + '、終點 ' + sc.goal + '、用時 ' + sc.T.toFixed(1) + ' 秒、倍率 ' + sc.factor.toFixed(3) + ' → 總分 ' + sc.total.toFixed(2) +
        (sc.finished ? '' : '（沒有送出任務完成）') + '｜通過 ' + passed + ' 個檢查點', world.t);
      renderScores(); renderHud();
    }, 50);
    runner = null;
    $('btnRun').disabled = false; $('btnStop').disabled = true;
  };
  $('btnStop').onclick = () => { if (runner) runner.stop(); };

  // ---------------- 啟動：先放「0. 官方範例」；autosave.js 再接回上次的積木 ----------------
  try { localStorage.removeItem(STORE); } catch (_) {}
  try { loadState(window.KIBO_EXAMPLES.official.ws); } catch (e) { console.error(e); loadState(window.KIBO_EXAMPLES.empty.ws); }
  exSel.value = 'official';
  setTimeout(() => { window.KiboDirty = false; }, 500);
  // 自動存檔存不了（例如無痕模式）時，離開前提醒
  window.addEventListener('beforeunload', (e) => { if (window.KiboDirty && !window.KiboUpdating) { e.preventDefault(); e.returnValue = ''; } });
  logLine('sys', '歡迎使用 Kibo 積木！從左邊拖積木到工作區，接在「🚩 當 程式開始執行 時」底下，再按 🚩 執行。');
})();
