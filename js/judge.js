// 評分引擎（在 js/judge-host.js 的沙盒裡）：收到 {id, project, rounds, course, disturb}，每一局重新跑一次，回傳分數。
(function () {
  // 分頁在背景時，瀏覽器會把 setTimeout 放慢到 1 秒一次，評分會變超慢。
  // 這裡的「等 0 毫秒」改用 MessageChannel，不會被放慢。
  const ch = new MessageChannel(), q = [];
  ch.port1.onmessage = () => { const f = q.shift(); if (f) f(); };
  const st = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...a) => { if (!ms) { q.push(() => fn(...a)); ch.port2.postMessage(0); return 0; } return st(fn, ms, ...a); };
  async function runOne(code, r, course, disturb) {
    if (!window.kiboMission(r.mission)) return { score: 0, T: 0, pts: 0, goal: 0, pass: 0, lv3: 0, n: 0, finished: false, err: '沒有這個任務' };
    const world = new KiboSim.World(r.mission, { disturb, course, judge: 'instant', seed: r.seed });
    let lastErr = null;
    const runner = new KiboRuntime.Runner(world, { log: (l, m) => { if (l === 'err') lastErr = m; }, frame() {}, tmax: () => 900, highlight() {} });
    runner.setSpeed(0);
    const res = await runner.run(code);
    const sc = world.score(), rs = Object.values(world.results);
    return { score: Math.round(sc.total * 100) / 100, T: Math.round(sc.T * 10) / 10, pts: sc.pts, goal: sc.goal, finished: !!sc.finished,
      pass: rs.filter((x) => x.band > 0).length, lv3: rs.filter((x) => x.band === 3).length, n: world.mission.checkpoints.length,
      err: res.ok ? null : String((res.error && res.error.message) || res.error || lastErr).slice(0, 300) };
  }
  window.addEventListener('message', async (e) => {
    const job = e.data; if (!job || job.kind !== 'judge') return;
    let out;
    try {
      const ws = new Blockly.Workspace();
      Blockly.serialization.workspaces.load(typeof job.project === 'string' ? JSON.parse(job.project) : job.project, ws);
      const g = KiboGen.genJS(ws); ws.dispose();
      if (!g.hats) throw new Error('找不到「🚩 當 程式開始執行 時」積木');
      const rounds = [];
      for (const r of job.rounds) rounds.push(await runOne(g.code, r, job.course, job.disturb));
      out = { kind: 'judged', id: job.id, ok: true, rounds };
    } catch (err) { out = { kind: 'judged', id: job.id, ok: false, error: String(err && err.message || err).slice(0, 300) }; }
    e.source.postMessage(out, '*');
  });
  parent.postMessage({ kind: 'judge-ready' }, '*');
})();
