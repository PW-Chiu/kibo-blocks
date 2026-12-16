// 🏁 排行榜頁（board.html）：每 2 秒更新。
// GitHub 網頁版（有 Firebase 設定）：任何人都能看排行榜；老師用 Google 登入後可以出題、開始／停止收件，
//   而且「這一頁就是評審」：學生送出的程式會在這一頁的沙盒（js/judge-host.js）裡每一局重新跑一次算分。比賽時這一頁要開著。
// 連到老師電腦伺服器時：用伺服器的比賽功能。
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MKEYS = Object.keys(window.KIBO_MISSIONS || {}).filter((k) => /^W/.test(k)).sort();
  const lastSeen = new Map();
  let adminInit = false, settings = null, src = null;

  // ---------------- 共用：排名 ----------------
  const better = (a, b) => (b.avgScore - a.avgScore) || (a.avgT - b.avgT) || (a.t - b.t);
  function rank(entries, version) {
    const by = new Map();
    for (const e of entries) {
      if (e.version !== version) continue;
      const g = by.get(e.name) || { best: null, attempts: 0, last: 0 };
      g.attempts++; g.last = Math.max(g.last, e.t);
      if (!g.best || better(e, g.best) < 0) g.best = e;
      by.set(e.name, g);
    }
    const rows = [...by.entries()].map(([name, g]) => ({ name, attempts: g.attempts, last: g.last, id: g.best.id, uid: g.best.uid,
      avgScore: g.best.avgScore, avgT: g.best.avgT, rounds: g.best.rounds || [] }));
    rows.sort(better);
    rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].avgScore === r.avgScore && rows[i - 1].avgT === r.avgT ? rows[i - 1].rank : i + 1; });
    return rows;
  }
  function summarize(rounds) {
    const n = rounds.length || 1, sum = (f) => rounds.reduce((a, r) => a + f(r), 0);
    return { avgScore: Math.round(sum((r) => r.score || 0) / n * 100) / 100, avgT: Math.round(sum((r) => r.T || 0) / n * 10) / 10,
      pass: sum((r) => r.pass || 0), n: sum((r) => r.n || 0), goals: rounds.filter((r) => r.goal > 0).length };
  }

  // ---------------- 資料來源 1：老師電腦伺服器 ----------------
  async function api(route, body) {
    const r = await fetch('api/' + route, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kibo': '1' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    const d = await r.json(); if (!r.ok || d.ok === false) throw new Error(d.error || '失敗'); return d;
  }
  const local = {
    async board() { return api('board'); },
    async admin(b) { return api('admin', b); },
    download(id) { location.href = 'api/entry?id=' + encodeURIComponent(id); },
  };

  // ---------------- 資料來源 2：Firebase ----------------
  async function cloud(CFG) {
    const V = 'https://www.gstatic.com/firebasejs/13.5.1/';
    const [{ initializeApp }, A, D] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-auth.js'), import(V + 'firebase-database.js')]);
    // 用自己的名字存登入：同一個瀏覽器同時開積木頁（匿名登入）時，才不會把老師的登入蓋掉
    const app = initializeApp(CFG, 'teacher'), auth = A.getAuth(app), db = D.getDatabase(app);
    let user = await new Promise((r) => { const off = A.onAuthStateChanged(auth, (u) => { off(); r(u); }); });
    if (!user) user = (await A.signInAnonymously(auth)).user;
    let teacher = false;
    if (!user.isAnonymous) { try { await D.get(D.ref(db, 'contest/secret')); teacher = true; localStorage.setItem('kibo-teacher', '1'); } catch (_) {} }
    if (!teacher) {
      const b = document.createElement('button'); b.className = 'login'; b.textContent = user.isAnonymous ? '🔑 老師登入' : '🔑 換老師帳號';
      b.onclick = async () => { try { await A.signInWithPopup(auth, new A.GoogleAuthProvider()); location.reload(); } catch (e) { alert('登入失敗：' + e.message); } };
      $('join').replaceWith(b);
    }
    let pub = null, secret = null, results = {}, subs = {}, scored = {}, waiting = 0, boardDenied = false;
    // 資料都讀到了才畫面，不然老師的設定表單會先填入預設題目，一按儲存就蓋掉真的題目
    let gotPub, gotSecret; const loaded = Promise.all([new Promise((r) => { gotPub = r; }), teacher ? new Promise((r) => { gotSecret = r; }) : null]);
    let gotScored = false, gotResults = false, resultsOn = false;
    // 排行榜沒公開時讀取會被拒絕、監聽會中斷；等老師公開後再重新監聽
    function listenResults() {
      if (resultsOn) return; resultsOn = true;
      D.onValue(D.ref(db, 'contest/results'), (s) => { results = s.val() || {}; gotResults = true; boardDenied = false; kick(); },
        () => { resultsOn = false; results = {}; boardDenied = true; });
    }
    D.onValue(D.ref(db, 'contest/public'), (s) => { pub = s.val(); gotPub(); if (teacher || (pub && pub.showBoard)) listenResults(); kick(); }, (e) => { console.warn(e); $('status').textContent = '讀不到比賽資料（資料庫規則還沒更新？）'; });
    const R = (p) => D.ref(db, 'contest/' + p);

    // ---- 老師：評分 ----
    let busy = false;
    const judge = (project, s) => window.KiboJudge.run({ project, rounds: s.rounds, course: s.course, disturb: s.disturb });
    const entries = () => Object.entries(results).map(([id, e]) => ({ id, ...e }));
    async function scoreOne(uid, sid, sub) {
      const s = { ...pub, rounds: secret.rounds };
      if (sub.version !== s.version) {
        await D.set(R('feedback/' + uid + '/' + sid), { ok: false, error: '老師剛剛換了題目，請再送一次' });
        await D.set(R('scored/' + sid), true); return;
      }
      const r = await judge(sub.project, s);
      if (!r.ok) { await D.set(R('feedback/' + uid + '/' + sid), { ok: false, error: r.error }); await D.set(R('scored/' + sid), true); return; }
      const e = { uid, name: String(sub.name || '').slice(0, 20), t: sub.t || Date.now(), version: s.version, rounds: r.rounds, ...summarize(r.rounds) };
      await D.set(R('results/' + sid), e);
      results[sid] = e;
      const rows = rank(entries(), s.version), me = rows.find((x) => x.name === e.name);
      await D.set(R('feedback/' + uid + '/' + sid), { ok: true, entry: { avgScore: e.avgScore, avgT: e.avgT, rounds: r.rounds },
        best: me ? { avgScore: me.avgScore, avgT: me.avgT, rank: me.rank, of: rows.length } : null, isBest: !!me && me.id === sid,
        roundsInfo: pub.showLayouts ? secret.rounds : null });
      await D.set(R('scored/' + sid), true);
    }
    async function kick() {
      // 題目（secret）和公開設定（public）的版本要一致，而且要先知道哪些已經評過分
      const ok = () => pub && secret && secret.version === pub.version;
      if (!teacher || busy || !gotScored || !gotResults || !ok()) return;
      busy = true;
      try {
        while (ok()) {
          const todo = [];
          for (const [uid, m] of Object.entries(subs)) for (const [sid, sub] of Object.entries(m || {})) if (!scored[sid]) todo.push([uid, sid, sub]);
          waiting = todo.length; if (!todo.length) break;
          todo.sort((a, b) => (a[2].t || 0) - (b[2].t || 0));
          const [uid, sid, sub] = todo[0];
          scored[sid] = true; // 避免重複
          try { await scoreOne(uid, sid, sub); } catch (e) { console.warn('評分失敗', e); }
        }
      } finally { busy = false; waiting = 0; }
    }
    if (teacher) {
      D.onValue(R('secret'), (s) => { secret = s.val() || { rounds: [] }; gotSecret(); kick(); });
      D.onValue(R('scored'), (s) => { Object.assign(scored, s.val() || {}); gotScored = true; kick(); });
      D.onValue(R('subs'), (s) => { subs = s.val() || {}; kick(); });
    }

    const defaults = { title: 'Kibo 積木 飛行比賽', open: false, course: 'beginner', disturb: true, nRounds: 0, showLayouts: false, showBoard: true, version: 1 };
    return {
      async board() {
        await loaded;
        const s = { ...defaults, ...(pub || {}), admin: teacher, waiting, rounds: teacher && secret ? secret.rounds : (pub && pub.rounds) || null };
        const show = teacher || s.showBoard;
        return { settings: s, rows: show && !boardDenied ? rank(entries(), s.version) : null };
      },
      async admin(b) {
        if (!teacher) throw new Error('要用老師帳號登入');
        const s = { ...defaults, ...(pub || {}) };
        switch (b.action) {
          case 'setup': {
            const rounds = (b.rounds || []).slice(0, 10).map((r) => ({ mission: String(r.mission), seed: Math.max(1, Math.min(9999, Math.round(Number(r.seed) || 1))) }));
            if (!rounds.length) throw new Error('至少要有一局');
            const changed = JSON.stringify(rounds) !== JSON.stringify((secret && secret.rounds) || []) || b.course !== s.course || !!b.disturb !== !!s.disturb;
            const version = (s.version || 1) + (changed ? 1 : 0);
            await D.update(D.ref(db, 'contest'), { secret: { rounds, version }, public: { title: String(b.title || s.title).slice(0, 40), open: !!s.open, course: b.course === 'general' ? 'general' : 'beginner',
              disturb: !!b.disturb, nRounds: rounds.length, showLayouts: !!b.showLayouts, showBoard: !!b.showBoard, version, rounds: b.showLayouts ? rounds : null } });
            return { ok: true, settings: { version } };
          }
          case 'open': if (!pub) throw new Error('請先按「儲存題目」'); await D.update(R('public'), { open: true }); return { ok: true };
          case 'close': await D.update(R('public'), { open: false }); return { ok: true };
          case 'reset': await Promise.all(['results', 'subs', 'feedback', 'scored'].map((p) => D.remove(R(p)))); results = {}; subs = {}; return { ok: true };
          case 'remove': { const ids = entries().filter((e) => e.name === b.name).map((e) => e.id); await Promise.all(ids.map((id) => D.remove(R('results/' + id)))); return { ok: true }; }
          case 'rescore': { // 用現在的題目，把每個人最後一次送出的程式重新跑一次
            const latest = new Map();
            for (const [uid, m] of Object.entries(subs)) for (const [sid, sub] of Object.entries(m || {})) {
              const k = sub.name; if (!latest.has(k) || (latest.get(k)[2].t || 0) < (sub.t || 0)) latest.set(k, [uid, sid, sub]);
            }
            let n = 0; const v = s.version;
            for (const [uid, sid, sub] of latest.values()) {
              if (entries().some((e) => e.name === sub.name && e.version === v)) continue;
              const r = await judge(sub.project, { ...s, rounds: secret.rounds }); if (!r.ok) continue;
              const e = { uid, name: sub.name, t: Date.now(), version: v, rounds: r.rounds, ...summarize(r.rounds) };
              const id = sid + '_v' + v; await D.set(R('results/' + id), e); results[id] = e; n++;
            }
            return { ok: true, rescored: n };
          }
        }
        throw new Error('不認得的指令');
      },
      download(id) {
        for (const m of Object.values(subs)) for (const [sid, sub] of Object.entries(m || {})) if (id === sid || id.startsWith(sid + '_v')) {
          const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(JSON.parse(sub.project), null, 1)], { type: 'application/json' }));
          a.download = 'kibo-' + sub.name + '.json'; a.click(); return;
        }
        alert('找不到這份程式');
      },
    };
  }

  const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' 秒前' : s < 3600 ? Math.round(s / 60) + ' 分鐘前' : Math.round(s / 3600) + ' 小時前'; };
  function header(s) {
    $('title').textContent = '🏁 ' + s.title; document.title = '🏁 ' + s.title;
    $('status').textContent = s.open ? '收件中' : '停止收件'; $('status').className = 'badge ' + (s.open ? 'open' : 'closed');
    $('meta').textContent = '共 ' + (s.nRounds || 0) + ' 局｜' + (s.course === 'general' ? '一般組' : '初級組') + '｜外擾' + (s.disturb ? '開' : '關') + (s.waiting ? '｜評分中 ' + s.waiting + ' 份' : '');
    if ($('join')) $('join').textContent = s.addr && s.addr.length ? '學生連線：' + s.addr.map((a) => 'http://' + a + ':' + location.port).join('　') : (s.admin && window.KIBO_FIREBASE ? '⚖️ 這一頁負責評分，比賽時請開著' : '');
  }

  function render(d) {
    const s = d.settings; settings = s; header(s);
    if (s.admin && !adminInit) initAdmin(s);
    const tb = $('rows'); tb.innerHTML = '';
    document.querySelector('th.act').hidden = !s.admin;
    if (!d.rows) { $('empty').hidden = false; $('empty').textContent = '🙈 排行榜暫時不公開，等老師揭曉！'; return; }
    $('empty').hidden = d.rows.length > 0; $('empty').textContent = s.open ? '還沒有人送出，按積木網頁上的「🏁 比賽」送出程式！' : '老師還沒開始收件。';
    const medal = ['🥇', '🥈', '🥉'];
    for (const r of d.rows) {
      const tr = document.createElement('tr');
      if (r.rank <= 3) tr.className = 'top' + r.rank;
      if (lastSeen.has(r.name) && lastSeen.get(r.name) !== r.last) tr.classList.add('flash');
      lastSeen.set(r.name, r.last);
      tr.innerHTML = '<td>' + (medal[r.rank - 1] || r.rank) + '</td><td class="name">' + esc(r.name) + '</td><td class="score">' + r.avgScore.toFixed(2) + '</td>' +
        '<td>' + r.avgT.toFixed(1) + ' 秒</td><td class="rounds">' + r.rounds.map((x) => '<span class="' + (x.goal > 0 ? '' : 'bad') + '" title="用時 ' + x.T + ' 秒，通過 ' + x.pass + '/' + x.n + '">' + x.score.toFixed(1) + '</span>').join('') + '</td>' +
        '<td class="small">' + r.attempts + ' 次<br>' + ago(r.last) + '</td>' +
        (s.admin ? '<td class="act"><button data-dl="' + esc(r.id) + '">⬇ 程式</button> <button data-rm="' + esc(r.name) + '">刪除</button></td>' : '');
      tb.appendChild(tr);
    }
    tb.querySelectorAll('[data-dl]').forEach((b) => { b.onclick = () => src.download(b.dataset.dl); });
    tb.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = async () => { if (confirm('刪除「' + b.dataset.rm + '」的所有成績？')) { await src.admin({ action: 'remove', name: b.dataset.rm }); tick(); } }; });
  }

  // ---------------- 老師設定 ----------------
  function roundRow(r) {
    const div = document.createElement('div'); div.className = 'rl';
    const sel = document.createElement('select');
    const opts = MKEYS.map((k) => [k, '比賽佈局 ' + k.slice(1)]);
    if (/^R/.test(r.mission)) opts.unshift([r.mission, '隨機佈局 ' + r.mission]);
    for (const [k, t] of opts) { const o = document.createElement('option'); o.value = k; o.textContent = t; sel.appendChild(o); }
    sel.value = r.mission;
    const seed = document.createElement('input'); seed.type = 'number'; seed.min = 1; seed.max = 9999; seed.value = r.seed; seed.style.width = '5em';
    const del = document.createElement('button'); del.textContent = '✕'; del.onclick = () => { div.remove(); renumber(); };
    const lab = document.createElement('span'); lab.className = 'n';
    div.append(lab, sel, document.createTextNode(' 亂數 '), seed, del);
    div.get = () => ({ mission: sel.value, seed: Number(seed.value) || 1 });
    $('aRounds').appendChild(div); renumber();
  }
  function renumber() { [...$('aRounds').children].forEach((d, i) => { d.querySelector('.n').textContent = '第 ' + (i + 1) + ' 局'; }); }
  function fillForm(s) {
    $('aTitle').value = s.title; $('aCourse').value = s.course || 'beginner'; $('aDist').checked = !!s.disturb;
    $('aShowLayouts').checked = !!s.showLayouts; $('aShowBoard').checked = s.showBoard !== false;
    $('aRounds').innerHTML = ''; (s.rounds && s.rounds.length ? s.rounds : [{ mission: window.kiboRandomKey(), seed: 1 }]).forEach(roundRow);
  }
  const say = (t) => { $('msg').textContent = t; setTimeout(() => { if ($('msg').textContent === t) $('msg').textContent = ''; }, 5000); };
  function initAdmin(s) {
    adminInit = true; $('admin').hidden = false; $('admin').open = true; fillForm(s);
    $('aAdd').onclick = () => roundRow({ mission: MKEYS[0], seed: 1 });
    $('aRand').onclick = () => { // 每一局都是新的隨機佈局（1～11 號抽 7 個 + 終點）
      const n = Math.max(1, Math.min(10, Number($('aN').value) || 3));
      $('aRounds').innerHTML = '';
      for (let i = 0; i < n; i++) roundRow({ mission: window.kiboRandomKey(), seed: 1 + Math.floor(Math.random() * 999) });
    };
    $('aSave').onclick = async () => {
      try {
        const before = settings.version;
        const d = await src.admin({ action: 'setup', title: $('aTitle').value, course: $('aCourse').value, disturb: $('aDist').checked,
          showLayouts: $('aShowLayouts').checked, showBoard: $('aShowBoard').checked, rounds: [...$('aRounds').children].map((x) => x.get()) });
        say(d.settings && d.settings.version !== before ? '✅ 已儲存。題目換了，排行榜重新開始（可以按「用新題目重算大家」）' : '✅ 已儲存'); tick();
      } catch (e) { alert(e.message); }
    };
    $('aOpen').onclick = async () => { try { await src.admin({ action: 'open' }); tick(); } catch (e) { alert(e.message); } };
    $('aClose').onclick = async () => { await src.admin({ action: 'close' }); tick(); };
    $('aReset').onclick = async () => { if (confirm('清空排行榜上所有成績？（學生送出的程式也會一起刪掉）')) { await src.admin({ action: 'reset' }); tick(); } };
    $('aRescore').onclick = async () => {
      $('aRescore').disabled = true; say('⏳ 重算中…');
      try { const d = await src.admin({ action: 'rescore' }); say('✅ 重算了 ' + d.rescored + ' 個人'); } catch (e) { alert(e.message); }
      $('aRescore').disabled = false; tick();
    };
  }

  async function tick() { try { render(await src.board()); } catch (e) { $('status').textContent = '連不上'; $('status').className = 'badge closed'; console.warn(e); } }
  (async () => {
    try { await local.board(); src = local; }
    catch (_) {
      if (!window.KIBO_FIREBASE) { $('status').textContent = '沒有比賽資料'; return; }
      try { src = await cloud(window.KIBO_FIREBASE); } catch (e) { $('status').textContent = '連不上 Firebase：' + e.message; return; }
    }
    tick(); setInterval(tick, 2000);
  })();
})();
