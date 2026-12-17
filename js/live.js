// 👀 回報給老師的電腦：開啟次數、名字、目前的積木和執行狀況，讓老師可以看學生的畫面。
// 只有連到老師電腦（server.js）時才會啟動；GitHub 網頁版什麼都不做。
(function () {
  const NAME = 'kibo-contest-name', CID = 'kibo-cid';
  const $ = (id) => document.getElementById(id);
  let cid = localStorage.getItem(CID);
  if (!cid) { cid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem(CID, cid); }
  const post = (route, body) => fetch('api/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kibo': '1' }, body: JSON.stringify(body) }).then((r) => r.json());
  const name = () => localStorage.getItem(NAME) || '';
  function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); }

  function ui() {
    const chip = document.createElement('button');
    chip.id = 'nameChip'; chip.className = 'namechip'; chip.title = '我的名字（老師用來認人，按一下可以改）';
    const eye = document.createElement('span'); eye.id = 'watchBadge'; eye.className = 'watchbadge'; eye.hidden = true; eye.innerHTML = '👀<span class="lbl"> 老師正在看你的畫面</span>';
    const grp = document.createElement('div'); grp.className = 'group'; grp.append(chip);
    $('more').appendChild(grp); document.querySelector('#topbar .spacer').before(eye);
    const show = () => { chip.textContent = '👤 ' + (name() || '輸入名字'); };
    chip.onclick = () => { const n = prompt('你的名字是？（老師用來認人）', name()); if (n != null && n.trim()) { localStorage.setItem(NAME, n.trim().slice(0, 20)); show(); tick(true); } };
    show();
    if (!name()) setTimeout(() => chip.onclick(), 800);
    return show;
  }

  let lastHash = null, sentHash = null, watched = false, timer = null, showName = null;
  function status() {
    const A = window.KiboApp, w = A && A.world, st = { running: !!(A && A.running), blocks: window.KiboWS ? window.KiboWS.getAllBlocks(false).length : 0 };
    const ms = $('missionSel');
    st.missionLabel = ms && ms.selectedIndex >= 0 ? ms.options[ms.selectedIndex].text : '';
    st.course = $('courseSel') ? $('courseSel').value : '';
    st.time = $('hTime') ? $('hTime').textContent : ''; st.score = $('hScore') ? $('hScore').textContent : '';
    const con = $('console'); st.log = con ? [...con.childNodes].slice(-10).map((d) => d.textContent) : [];
    if (w) {
      st.mission = w.key || (ms && ms.value); st.p = w.p.map((c) => Math.round(c * 1000) / 1000);
      st.results = Object.fromEntries(Object.entries(w.results).map(([k, r]) => [k, r.band]));
      const tr = w.trail.slice(-3000); st.trail = tr.filter((_, i) => i % 10 === 0 || i === tr.length - 1).map((x) => x[1].map((c) => Math.round(c * 100) / 100));
    }
    return st;
  }
  async function tick(force) {
    clearTimeout(timer);
    try {
      const body = { cid, name: name(), status: status() };
      if (window.KiboWS) {
        const ws = Blockly.serialization.workspaces.save(window.KiboWS), s = JSON.stringify(ws);
        lastHash = hash(s); body.wsHash = lastHash;
        if (lastHash !== sentHash || force) { body.ws = ws; }
      }
      const r = await post('live', body);
      if (body.ws) sentHash = lastHash;
      if (r.needWs) sentHash = null;
      watched = !!r.watched; $('watchBadge').hidden = !watched;
    } catch (_) {}
    timer = setTimeout(tick, watched ? 1000 : 4000);
  }

  fetch('api/contest', { cache: 'no-store' }).then((r) => { if (!r.ok) throw 0; return r.json(); }).then(() => {
    showName = ui();
    post('hello', { cid, name: name() }).catch(() => {});
    tick(true);
  }).catch(() => {});
})();
