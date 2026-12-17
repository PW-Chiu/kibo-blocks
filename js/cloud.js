// ☁️ 透過 Firebase 回報給老師（GitHub 網頁版也能用，不需要老師開伺服器）：
//  - 開啟次數：每次打開記一筆（時間、名字、裝置）
//  - 在不在這個畫面：切到別的分頁、別的視窗或程式就算「離開」，只回報離開多久、幾次，不知道（也不回報）他去了哪裡
//  - 學生畫面：名字、在做什麼、積木（有改才送）、機器人位置；老師在看時每秒更新，學生會看到「👀 老師正在看你的畫面」
// 學生用「匿名登入」，不用帳號；資料庫規則保證只有老師的 Google 帳號讀得到。
(function () {
  const CFG = window.KIBO_FIREBASE;
  if (!CFG) return;
  const V = 'https://www.gstatic.com/firebasejs/13.5.1/';
  const NAME = 'kibo-contest-name';
  const $ = (id) => document.getElementById(id);
  const name = () => localStorage.getItem(NAME) || '';
  // 這個瀏覽器在老師頁／排行榜登入過老師帳號：不問名字，也不回報成學生
  const TEACHER = 'kibo-teacher', isTeacher = () => localStorage.getItem(TEACHER) === '1';
  function device() {
    const ua = navigator.userAgent;
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android 手機' : 'Android 平板';
    if (/Windows/.test(ua)) return 'Windows 電腦';
    if (/Mac OS X/.test(ua)) return 'Mac';
    if (/CrOS/.test(ua)) return 'Chromebook';
    return '其他';
  }
  function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); }
  const today = () => { const d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };

  function ui(onName) {
    if ($('nameChip')) return; // 連到老師伺服器時 live.js 已經做了
    const chip = document.createElement('button');
    chip.id = 'nameChip'; chip.className = 'namechip'; chip.title = '我的名字（老師用來認人，按一下可以改）。上課時離開這個畫面，老師會看到';
    const eye = document.createElement('span'); eye.id = 'watchBadge'; eye.className = 'watchbadge'; eye.hidden = true; eye.innerHTML = '👀<span class="lbl"> 老師正在看你的畫面</span>';
    const grp = document.createElement('div'); grp.className = 'group'; grp.append(chip);
    $('more').appendChild(grp); document.querySelector('#topbar .spacer').before(eye);
    const show = () => { chip.textContent = isTeacher() ? '👩‍🏫 老師' : '👤 ' + (name() || '輸入名字'); };
    window.addEventListener('storage', (e) => { if (e.key === TEACHER) { show(); onName(); } }); // 在別的分頁登入了老師
    chip.onclick = () => {
      if (isTeacher()) { if (!confirm('這台電腦現在是「老師」，不會出現在學生名單。\n要改成學生用嗎？（重新打開老師頁就會變回老師）')) return; localStorage.removeItem(TEACHER); show(); onName(); }
      const n = prompt('你的名字是？（老師用來認人）', name()); if (n != null && n.trim()) { localStorage.setItem(NAME, n.trim().slice(0, 20)); show(); onName(); } };
    show();
    if (!name() && !isTeacher()) setTimeout(() => chip.onclick(), 800);
  }

  function status() {
    const A = window.KiboApp, w = A && A.world, st = { running: !!(A && A.running), blocks: window.KiboWS ? window.KiboWS.getAllBlocks(false).length : 0 };
    const ms = $('missionSel');
    st.missionLabel = w && /^R/.test(w.key) ? '隨機佈局 ' + w.key : (ms && ms.selectedIndex >= 0 ? ms.options[ms.selectedIndex].text : '');
    st.course = $('courseSel') ? $('courseSel').value : '';
    st.time = $('hTime') ? $('hTime').textContent : ''; st.score = $('hScore') ? $('hScore').textContent : '';
    const con = $('console'); st.log = con ? [...con.childNodes].slice(-10).map((d) => d.textContent.slice(0, 300)) : [];
    if (w) {
      st.mission = w.key; st.p = w.p.map((c) => Math.round(c * 1000) / 1000);
      st.results = Object.fromEntries(Object.entries(w.results).map(([k, r]) => ['c' + k, r.band]));
      const tr = w.trail.slice(-3000); st.trail = tr.filter((_, i) => i % 10 === 0 || i === tr.length - 1).map((x) => x[1].map((c) => Math.round(c * 100) / 100));
    }
    return st;
  }

  // ---------- 在不在這個畫面 ----------
  // 離開 = 看不到積木頁（換分頁、縮小、被別的視窗整個蓋住）；旁邊 = 看得到，但正在用別的視窗（例如左右分割）。2 秒以上才算
  const TAB = Math.random().toString(36).slice(2), HERE = 'kibo-here', AWAY = 'kibo-away';
  const looking = () => document.visibilityState === 'visible';
  const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (_) { return {}; } };
  const otherTab = () => { const h = readJson(HERE); return h.tab !== TAB && Date.now() - h.t < 7000; }; // 同一台開了兩個積木分頁，另一個正在用
  const awayLog = () => { const a = readJson(AWAY); return a.day === today() ? a : { day: today(), n: 0, ms: 0 }; };
  function watchAway(report) {
    let since = null, counted = false, timer = null, sideT = null, side = false;
    const check = () => {
      const beside = looking() && !document.hasFocus();
      if (!beside) { sideT = null; if (side) { side = false; if (looking()) report(); } }
      else if (sideT == null) sideT = Date.now();
      else if (!side && Date.now() - sideT >= 2000) { side = true; report(); }
      if (looking()) {
        localStorage.setItem(HERE, JSON.stringify({ tab: TAB, t: Date.now() }));
        clearTimeout(timer); timer = null;
        const back = counted;
        if (counted) { const a = awayLog(); a.ms += Date.now() - since; localStorage.setItem(AWAY, JSON.stringify(a)); }
        since = null; counted = false;
        if (back) report();
      } else if (since == null) {
        since = Date.now();
        timer = setTimeout(() => {
          if (since == null || looking()) return check();
          if (otherTab()) { since = null; return; }
          counted = true; const a = awayLog(); a.n += 1; localStorage.setItem(AWAY, JSON.stringify(a)); report();
        }, 2000);
      }
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check); window.addEventListener('blur', () => setTimeout(check, 0));
    setInterval(check, 1000); check();
    return () => { const a = awayLog(); return { away: counted, side, sideSec: side ? Math.round((Date.now() - sideT) / 1000) : 0, awaySec: counted ? Math.round((Date.now() - since) / 1000) : 0, awayN: a.n, awayTotal: Math.round((a.ms + (counted ? Date.now() - since : 0)) / 1000) }; };
  }

  let ready; window.KiboCloudReady = new Promise((r) => { ready = r; });
  (async () => {
    const [{ initializeApp }, { getAuth, signInAnonymously }, D] = await Promise.all([
      import(V + 'firebase-app.js'), import(V + 'firebase-auth.js'), import(V + 'firebase-database.js')]);
    const app = initializeApp(CFG), auth = getAuth(app), db = D.getDatabase(app);
    const user = (await signInAnonymously(auth)).user; // 已經匿名登入過就沿用同一個身分
    const uid = user.uid, dev = device();
    ready({ app, db, D, uid });
    let watched = false, sentHash = null, timer = null, reported = true;
    let awayInfo = () => ({});
    const tick = async (force) => {
      clearTimeout(timer);
      if (isTeacher()) { // 老師不算學生；之前回報過的拿掉
        if (reported) { reported = false; sentHash = null; D.remove(D.ref(db, 'live/' + uid)).catch(() => {}); D.remove(D.ref(db, 'ws/' + uid)).catch(() => {}); }
        timer = setTimeout(tick, 5000); return;
      }
      reported = true;
      if (window.KiboWS && window.KiboWS.isDragging()) { timer = setTimeout(tick, 500); return; } // 拖積木時先不回報，才不會卡
      if (!looking() && otherTab()) { timer = setTimeout(tick, 5000); return; }
      try {
        await D.set(D.ref(db, 'live/' + uid), { name: name(), device: dev, lastSeen: D.serverTimestamp(), status: Object.assign(status(), awayInfo()) });
        if (window.KiboWS) {
          const s = JSON.stringify(Blockly.serialization.workspaces.save(window.KiboWS)), h = hash(s);
          if (h !== sentHash || force) { await D.set(D.ref(db, 'ws/' + uid), { hash: h, json: s }); sentHash = h; }
        }
      } catch (e) { console.warn('回報失敗', e && e.message); }
      timer = setTimeout(tick, watched ? 1000 : 5000);
    };
    ui(() => tick(true));
    awayInfo = watchAway(() => tick());
    // 關掉網頁或斷線：馬上標成離線
    D.onValue(D.ref(db, '.info/connected'), (s) => { if (s.val() === true) D.onDisconnect(D.ref(db, 'live/' + uid + '/closed')).set(true); });
    // 開啟次數
    if (!isTeacher()) {
    D.push(D.ref(db, 'visits'), { t: D.serverTimestamp(), uid, name: name(), device: dev }).catch(() => {});
    D.set(D.ref(db, 'stats/total'), D.increment(1)).catch(() => {});
    D.set(D.ref(db, 'stats/days/' + today()), D.increment(1)).catch(() => {});
    }
    // 老師在看我嗎？
    D.onValue(D.ref(db, 'watch/' + uid), (snap) => {
      watched = snap.val() === true;
      if ($('watchBadge')) $('watchBadge').hidden = !watched;
      if (watched) tick(true);
    }, () => {});
    tick(true);
  })().catch((e) => { console.warn('Firebase 連不上：', e && e.message); ready(null); });
})();
