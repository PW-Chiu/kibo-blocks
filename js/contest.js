// 🏁 比賽：把目前的積木程式送去比賽。
// GitHub 網頁版（有 Firebase 設定）：程式存到雲端，老師的排行榜頁（board.html）重新跑分、放上排行榜。
// 連到老師電腦伺服器時（server.js）：送到伺服器評分。
(function () {
  const $ = (id) => document.getElementById(id);
  const NAME = 'kibo-contest-name';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let info = null, src = null, lastSend = 0;

  // ---------- 資料來源：老師電腦伺服器 ----------
  const local = {
    async info() { const r = await fetch('api/contest', { cache: 'no-store' }); if (!r.ok) throw new Error('no contest'); return r.json(); },
    async send(name, project, onWait) {
      const r = await fetch('api/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kibo': '1' }, body: JSON.stringify({ name, project }) });
      const d = await r.json(); if (!r.ok || !d.ok) throw new Error(d.error || '送出失敗'); return d;
    },
  };
  // ---------- 資料來源：Firebase ----------
  function cloud(C) {
    const { db, D, uid } = C;
    return {
      async info() { const s = await D.get(D.ref(db, 'contest/public')); const v = s.val(); if (!v) return { title: '比賽', open: false, nRounds: 0, course: 'beginner', disturb: true, showBoard: true }; return v; },
      async send(name, project, onWait) {
        const pub = (await D.get(D.ref(db, 'contest/public'))).val();
        if (!pub || !pub.open) throw new Error('老師還沒開始收件（或已經停止收件）');
        const ref = D.push(D.ref(db, 'contest/subs/' + uid));
        await D.set(ref, { name, t: D.serverTimestamp(), version: pub.version, project: JSON.stringify(project) });
        onWait();
        return new Promise((resolve, reject) => {
          setTimeout(() => reject(new Error('程式已經送出，但老師的排行榜頁好像沒開，還沒評分。等老師打開後，到排行榜看成績就好，不用重送。')), 120000);
          const fb = D.ref(db, 'contest/feedback/' + uid + '/' + ref.key);
          const off = D.onValue(fb, (s) => { const v = s.val(); if (!v) return; off(); if (v.ok) resolve(v); else reject(new Error(v.error || '評分失敗')); }, (e) => reject(e));
        });
      },
    };
  }

  function build() {
    const btn = document.createElement('button');
    btn.id = 'btnContest'; btn.className = 'contest'; btn.innerHTML = '🏁<span class="lbl"> 比賽</span>';
    btn.title = '把目前的程式送去比賽，老師的電腦會重新跑分並放上排行榜';
    const grp = document.createElement('div'); grp.className = 'group'; grp.appendChild(btn);
    document.querySelector('#topbar .spacer').after(grp);
    const dlg = document.createElement('div'); dlg.id = 'contestDlg'; dlg.hidden = true;
    dlg.innerHTML =
      '<div class="cbox">' +
      '<div class="chead"><h2 id="cTitle">🏁 比賽</h2><button id="cClose" title="關閉">✕</button></div>' +
      '<div id="cInfo"></div>' +
      '<label class="cname">我的名字 <input id="cName" maxlength="20" placeholder="例如：小明"></label>' +
      '<div class="cbtns"><button id="cSend" class="flag">🚀 送出我的程式</button><a id="cBoard" href="board.html" target="_blank">📊 看排行榜</a></div>' +
      '<div id="cResult"></div></div>';
    document.body.appendChild(dlg);
    $('cName').value = localStorage.getItem(NAME) || '';
    $('cClose').onclick = () => { dlg.hidden = true; };
    dlg.onclick = (e) => { if (e.target === dlg) dlg.hidden = true; };
    btn.onclick = async () => { $('cName').value = localStorage.getItem(NAME) || $('cName').value; dlg.hidden = false; await refresh(); };
    $('cSend').onclick = send;
  }

  async function refresh() {
    try { info = await src.info(); } catch (_) { $('cInfo').innerHTML = '<p class="cerr">連不上比賽資料。</p>'; return; }
    $('cTitle').textContent = '🏁 ' + (info.title || '比賽');
    const layouts = info.rounds ? info.rounds.map((r, i) => '第 ' + (i + 1) + ' 局：' + (/^R/.test(r.mission) ? '隨機佈局 ' + esc(r.mission) : '比賽佈局 ' + esc(r.mission.slice(1))) + '、亂數 ' + r.seed).join('<br>') : '（佈局保密，送出後才知道成績）';
    $('cInfo').innerHTML =
      '<p class="' + (info.open ? 'cok' : 'cwait') + '">' + (info.open ? '✅ 收件中，可以送出' : '⏸ 老師還沒開始收件') + '</p>' +
      '<p>共 <b>' + (info.nRounds || 0) + '</b> 局，' + (info.course === 'general' ? '一般組' : '初級組') + '，外擾' + (info.disturb ? '開' : '關') + '。<br>' + layouts + '</p>' +
      '<p class="cnote">會用你<b>現在工作區的積木</b>，把每一局都重新跑一次，成績是<b>每一局分數的平均</b>。可以送很多次，排行榜只算你最好的那一次。</p>';
    $('cSend').disabled = !info.open;
    $('cBoard').hidden = !info.showBoard;
  }

  async function send() {
    const name = $('cName').value.trim();
    if (!name) { $('cName').focus(); $('cResult').innerHTML = '<p class="cerr">請先輸入名字。</p>'; return; }
    if (Date.now() - lastSend < 10000) { $('cResult').innerHTML = '<p class="cwait">剛剛才送過，等 10 秒再送。</p>'; return; }
    lastSend = Date.now();
    localStorage.setItem(NAME, name);
    if ($('nameChip')) $('nameChip').textContent = '👤 ' + name;
    const project = Blockly.serialization.workspaces.save(window.KiboWS);
    $('cSend').disabled = true;
    $('cResult').innerHTML = '<p class="cwait">⏳ 送出中…</p>';
    try {
      const d = await src.send(name, project, () => { $('cResult').innerHTML = '<p class="cwait">⏳ 已送出！等老師的排行榜頁把你的程式每一局都跑一次（老師的排行榜頁要開著）…</p>'; });
      const e = d.entry;
      let h = '<h3>這次的成績：平均 <b>' + e.avgScore.toFixed(2) + '</b> 分，平均用時 ' + e.avgT.toFixed(1) + ' 秒</h3>' +
        '<table><tr><th>局</th><th>分數</th><th>用時</th><th>通過</th><th>終點</th></tr>';
      e.rounds.forEach((x, i) => {
        h += '<tr><td>' + (i + 1) + (d.roundsInfo ? '（' + esc(d.roundsInfo[i].mission) + '）' : '') + '</td><td>' + x.score.toFixed(2) + '</td><td>' + x.T.toFixed(1) + ' 秒</td><td>' +
          x.pass + ' / ' + x.n + '</td><td>' + (x.goal > 0 ? '✅' : '❌') + '</td></tr>' + (x.err ? '<tr><td colspan="5" class="cerr">程式錯誤：' + esc(x.err) + '</td></tr>' : '');
      });
      h += '</table>';
      if (d.best) h += '<p class="cok">' + (d.isBest ? '🎉 這是你目前最好的成績！' : '你最好的成績還是 ' + d.best.avgScore.toFixed(2) + ' 分。') +
        ' 目前排名：第 <b>' + d.best.rank + '</b> 名（共 ' + d.best.of + ' 人）</p>';
      $('cResult').innerHTML = h;
    } catch (err) {
      $('cResult').innerHTML = '<p class="cerr">❌ ' + esc(err.message) + '</p>';
    } finally {
      $('cSend').disabled = !(info && info.open);
    }
  }

  // 先試老師電腦伺服器，不行再用 Firebase
  local.info().then(() => { src = local; build(); }).catch(async () => {
    if (!window.KiboCloudReady) return;
    const C = await window.KiboCloudReady; if (!C) return;
    src = cloud(C); build();
  });
})();
