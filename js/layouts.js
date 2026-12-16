// 🎲 隨機佈局：比賽的檢查點固定是 1～12 號（12 號是終點），每次任務從 1～11 號裡抽 7 個，加上終點，共 8 個點。
// 每個號碼的位置、marker、目標姿態，都從真正的比賽佈局（W00～W14）裡同號碼的點隨機挑一個。
// 佈局編號 R1～R99999：同一個編號一定是同一個佈局（可以和同學比同一張地圖）。
(function () {
  const M = window.KIBO_MISSIONS;
  const pool = {}; let base = null;
  for (const [k, L] of Object.entries(M)) {
    if (!/^W\d+$/.test(k)) continue;
    if (!base) base = L;
    for (const c of L.mission.checkpoints) (pool[c.checkpoint_id] = pool[c.checkpoint_id] || []).push(c);
  }
  function rng(seed) {
    let a = (seed * 2654435761) >>> 0;
    return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function make(n) {
    const r = rng(n), goal = 12;
    const ids = Object.keys(pool).map(Number).filter((i) => i !== goal);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const pick = ids.slice(0, 7).sort((a, b) => a - b).concat(goal);
    const cps = pick.map((id) => JSON.parse(JSON.stringify(pool[id][Math.floor(r() * pool[id].length)])));
    return { start: base.start.slice(), q: base.q.slice(), random: true,
      mission: Object.assign(JSON.parse(JSON.stringify(base.mission)), { checkpoint_count: cps.length, checkpoints: cps, goalpoint_id: goal }) };
  }
  // 拿任務：W／L 直接拿；R 開頭的隨機佈局第一次用到時才產生
  window.kiboMission = function (key) {
    if (M[key]) return M[key];
    const m = /^R(\d+)$/.exec(key || '');
    if (m && base) return (M[key] = make(Number(m[1])));
    return null;
  };
  window.kiboRandomKey = () => 'R' + (1 + Math.floor(Math.random() * 99999));
})();
