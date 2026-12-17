// 瀏覽器版 Int-Ball2 模擬器（物理模型移植自 ksim：8 顆風扇、推力扭力共用、指令延遲、艙內氣流、定位雜訊）
// 評分與官方 judge.py 相同：距離、相機置中角、繞視線 roll，三項取最差等級。
(function () {
  const K = window.KMath;
  // ---------------- 風扇模型（官方 sim.yaml 幾何） ----------------
  const P = [[.045, .07, .0555], [.045, -.07, .0555], [.045, -.07, -.0555], [.045, .07, -.0555], [-.045, .07, -.0555], [-.045, .07, .0555], [-.045, -.07, .0555], [-.045, -.07, -.0555]];
  const VS = [.754180198, .414799109, .509071634];
  const V = [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1], [1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]].map((r) => r.map((c, i) => c * VS[i]));
  const CG = [0.001489, 0.001363, 0.000249];
  const TQ = P.map((p, i) => K.v_cross(K.v_sub(p, CG), V[i]));
  const B = [0, 1, 2].map((r) => V.map((v) => v[r])).concat([0, 1, 2].map((r) => TQ.map((t) => t[r]))); // 6x8
  function inv(M) {
    const n = M.length, A = M.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
    }
    return A.map((r) => r.slice(n));
  }
  const BBt = B.map((ri) => B.map((rj) => ri.reduce((s, x, k) => s + x * rj[k], 0)));
  const BBti = inv(BBt);
  const BP = Array.from({ length: 8 }, (_, i) => Array.from({ length: 6 }, (_, j) => B.reduce((s, row, k) => s + row[i] * BBti[k][j], 0))); // 8x6
  const FM = 0.06, MASS = 3.216, I_B = [0.0143, 0.0145, 0.0132];
  function alloc(F, T, eff, noise, rng) {
    const w = F.concat(T);
    let f = BP.map((r) => r.reduce((s, x, j) => s + x * w[j], 0));
    const mx = Math.max(...f), mn = Math.min(...f);
    if (mx - mn <= FM) { const sh = Math.min(mn, 0); f = f.map((x) => x - sh); }
    else f = f.map((x) => Math.min(FM, Math.max(0, x)));
    if (noise) f = f.map((x) => Math.min(FM, Math.max(0, x * (1 + noise * rng.gauss()))));
    const out = B.map((row) => row.reduce((s, x, k) => s + x * f[k] * eff, 0));
    return { F: out.slice(0, 3), T: out.slice(3), fans: f };
  }

  // ---------------- 內建控制器的速度規劃（官方 ctl.yaml 的風扇配置，最多只用 40% 推力） ----------------
  const WPOS = [[0, 0, 0, 0, 0, 1], [0, 1, 0, 1, 0, 0], [0, 1, 1, 0, 1, 0], [0, 0, 1, 1, 1, 1], [1, 0, 1, 1, 0, 0], [1, 0, 0, 0, 1, 0], [1, 1, 0, 1, 1, 1], [1, 1, 1, 0, 0, 1]];
  const WK = [0.3315, 0.6027, 0.4911, 19.8198, 13.1935, 7.3257];
  // 往方向 u 最多能用多少推力（k=0）或扭力（k=3）
  function effMax(u, k) {
    const f = WPOS.map((r) => u.reduce((s, x, i) => s + ((x > 0) === (r[i + k] === 1) ? Math.abs(x) * WK[i + k] : 0), 0));
    return 0.4 * FM / (Math.max(...f) - Math.min(...f));
  }
  // 加速 → 等速 → 減速；at(t) 回傳 [走了多少, 速度]
  function bangBang(r, v, a) {
    const far = r > v * v / a, t1 = far ? v / a : Math.sqrt(r / a), t2 = far ? r / v : t1, te = t1 + t2;
    return { te, at: (t) => (t <= 0 ? [0, 0] : t < t1 ? [a * t * t / 2, a * t] : t < t2 ? [v * (t - t1 / 2), v] : t < te ? [r - a * (te - t) ** 2 / 2, a * (te - t)] : [r, 0]) };
  }

  // 內建控制器從 (p0, q0) 飛到 (p1, q1) 要幾秒（算法和 _moveKinematic 一樣，只是不用真的飛）
  const VMAX = 0.2, WMAX = 0.436332312998582;
  // 加速→等速→減速的最後，從「還剩 e」到停下來要多久
  function tail(r, v, a, e) {
    const x = bangBang(r, v, a), vm = Math.min(v, Math.sqrt(r * a)), s1 = vm * vm / a / 2;
    if (r <= e) return x.te;
    if (e <= s1) return Math.sqrt(2 * e / a);
    if (e <= r - s1) return vm / a + (e - s1) / vm;
    return x.te - Math.sqrt(2 * (r - e) / a);
  }
  function flightTime(p0, q0, p1, q1) {
    const e = K.v_sub(p1, p0), d = K.v_len(e), dir = d > 1e-9 ? K.v_scale(e, 1 / d) : [1, 0, 0], a = effMax(K.world_to_body(dir, q0), 0) / MASS;
    const qe = K.q_mul(K.q_inv(q0), q1), sn = Math.hypot(qe[0], qe[1], qe[2]), th = 2 * Math.atan2(sn, Math.abs(qe[3])), sg = qe[3] < 0 ? -1 : 1;
    const ar = effMax(sn > 1e-9 ? [qe[0] * sg / sn, qe[1] * sg / sn, qe[2] * sg / sn] : [1, 0, 0], 3) / 0.0136;
    const tx = bangBang(d, VMAX, a).te, tr = bangBang(th, WMAX, ar).te;
    const near = th < 0.5 ? tx - tail(d, VMAX, a, 0.1) : tx + tr - tail(th, WMAX, ar, 0.5); // 這時開始算「維持 3 秒」
    return Math.max(tx + tr, near + 3);
  }

  function makeRng(seed) {
    let a = seed >>> 0;
    const r = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return { u: r, uni: (lo, hi) => lo + (hi - lo) * r(), gauss: () => { const u = Math.max(r(), 1e-12), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); } };
  }

  class World {
    constructor(missionKey, opts = {}) {
      const L = window.kiboMission ? window.kiboMission(missionKey) : window.KIBO_MISSIONS[missionKey];
      this.key = missionKey;
      this.opts = Object.assign({ disturb: true, judge: 'instant', late: false, seed: 1, noise: true, course: 'general' }, opts);
      this.beginner = this.opts.course === 'beginner'; // 初級組：只看位置；通知後 1 秒內都要在範圍內
      this.rng = makeRng(this.opts.seed * 7919 + missionKey.charCodeAt(0) * 31 + Number(missionKey.slice(1)));
      this.mission = JSON.parse(JSON.stringify(L.mission));
      this.cps = {}; for (const c of this.mission.checkpoints) this.cps[c.checkpoint_id] = c;
      this.t = 0; this.dt = 0.01;
      this.p = L.start.slice(); this.v = [0, 0, 0]; this.q = K.q_norm(L.q.slice()); this.w = [0, 0, 0];
      this.cmdF = [0, 0, 0]; this.cmdT = [0, 0, 0]; this.cmdq = []; this.cmdLag = 0.1;
      this.applied = { F: [0, 0, 0], T: [0, 0, 0], fans: new Array(8).fill(0) };
      this.nextNav = 0; this.nav = null; this.navDt = 0.05;
      this.pending = []; this.results = {}; this.nNotify = 0; this.notifyLog = [];
      this.lateIdx = this.opts.late ? 1 + Math.floor(this.rng.u() * 4) : -1;
      this.startT = null; this.finishT = null; this.goal = null;
      this.moveGoal = null; this.trail = []; this.events = [];
      this.bgAmp = this.opts.disturb ? 0.006 : 0; this.bg = [0, 1, 2].map(() => this.rng.gauss() * this.bgAmp * 0.5);
      this.pulses = [];
      if (this.opts.disturb) {
        let t = this.rng.uni(5, 60);
        while (t < 600) {
          const dur = this.beginner ? this.rng.uni(3, 9) : this.rng.uni(3, 6), a = this.beginner ? this.rng.uni(0.015, 0.035) : this.rng.uni(0.015, 0.028), u = K.v_norm([this.rng.gauss(), this.rng.gauss(), this.rng.gauss()]);
          this.pulses.push([t, t + dur, K.v_scale(u, a)]); t += dur + -Math.log(Math.max(this.rng.u(), 1e-9)) * 60;
        }
      }
      this._sampleNav();
    }
    event(kind, text) { this.events.push({ t: this.t, kind, text }); }
    distAcc() {
      const d = this.bg.slice();
      for (const [t0, t1, a] of this.pulses) if (this.t >= t0 && this.t < t1) {
        const r = Math.min(1, (this.t - t0) / 0.8, (t1 - this.t) / 0.8); for (let i = 0; i < 3; i++) d[i] += a[i] * r;
      }
      return d;
    }
    activePulse() { return this.pulses.some(([t0, t1]) => this.t >= t0 && this.t < t1); }
    setWrench(F, T) { this.cmdF = F.slice(); this.cmdT = T.slice(); this.cmdq.push([this.t, F.slice(), T.slice()]); this.moveGoal = null; }
    // 內建控制器 /ctl/command：速度規劃照 JAXA 公開的 ctl_only 原始碼（pos_att_profiler.cpp、thrust_allocator.cpp）和官方模擬器的參數。
    // 先沿著「直線」移動：加速 → 最快 0.2 m/s → 減速，剛好停在目標；停好之後才轉動。
    // 離目標 0.1 m、0.5 rad 以內要維持 3 秒才算到達。這裡讓它完全照規劃走（不受外擾影響）。
    _moveKinematic(dt) {
      const g = this.moveGoal;
      if (!g.phase) {
        g.p0 = this.p.slice(); g.q0 = this.q.slice();
        const e = K.v_sub(g.pos, this.p); g.d = K.v_len(e); g.dir = g.d > 1e-9 ? K.v_scale(e, 1 / g.d) : [1, 0, 0];
        g.x = bangBang(g.d, VMAX, effMax(K.world_to_body(g.dir, g.q0), 0) / MASS);
        let qe = K.q_mul(K.q_inv(g.q0), g.q); if (qe[3] < 0) qe = qe.map((c) => -c);
        const sn = Math.hypot(qe[0], qe[1], qe[2]);
        g.th = 2 * Math.atan2(sn, qe[3]); g.axis = sn > 1e-9 ? [qe[0] / sn, qe[1] / sn, qe[2] / sn] : [1, 0, 0];
        g.r = bangBang(g.th, WMAX, effMax(g.axis, 3) / 0.0136);
        g.t = 0; g.stay = 0; g.phase = 'move';
      }
      g.t += dt;
      const [s, vs] = g.x.at(g.t), [phi, wr] = g.r.at(g.t - g.x.te);
      const h = phi / 2, sh = Math.sin(h);
      this.p = K.v_add(g.p0, K.v_scale(g.dir, s)); this.v = K.v_scale(g.dir, vs);
      this.q = K.q_norm(K.q_mul(g.q0, [g.axis[0] * sh, g.axis[1] * sh, g.axis[2] * sh, Math.cos(h)])); this.w = K.v_scale(g.axis, wr);
      g.stay = g.d - s < 0.1 && g.th - phi < 0.5 ? g.stay + dt : 0;
      if (g.stay >= 3 && g.t >= g.x.te + g.r.te) {
        this.p = g.pos.slice(); this.v = [0, 0, 0]; this.q = K.q_norm(g.q.slice()); this.w = [0, 0, 0]; g.phase = 'done'; g.done = true;
      }
      this.applied = { F: [0, 0, 0], T: [0, 0, 0], fans: new Array(8).fill(0) };
    }
    step() {
      const dt = this.dt;
      for (let i = 0; i < 3; i++) this.bg[i] += (-this.bg[i] * 0.05 + this.rng.gauss() * this.bgAmp * 0.2) * dt;
      if (this.moveGoal) {
        this._moveKinematic(dt); this.t += dt;
        if (!this.trail.length || this.t - this.trail[this.trail.length - 1][0] >= 0.1) { this.trail.push([this.t, this.p.slice()]); if (this.trail.length > 6000) this.trail.shift(); }
        return;
      }
      let F, T;
      {
        while (this.cmdq.length > 1 && this.cmdq[1][0] <= this.t - this.cmdLag) this.cmdq.shift();
        if (this.cmdq.length && this.cmdq[0][0] <= this.t - this.cmdLag) { F = this.cmdq[0][1]; T = this.cmdq[0][2]; } else { F = [0, 0, 0]; T = [0, 0, 0]; }
      }
      const al = alloc(F, T, 0.9, this.opts.noise ? 0.05 : 0, this.rng);
      this.applied = al;
      const a = K.v_add(K.v_scale(K.body_to_world(al.F, this.q), 1 / MASS), this.distAcc());
      for (let i = 0; i < 3; i++) { this.v[i] += a[i] * dt; this.p[i] += this.v[i] * dt; }
      const Iw = this.w.map((x, i) => x * I_B[i]), gyro = K.v_cross(this.w, Iw);
      for (let i = 0; i < 3; i++) this.w[i] += (al.T[i] - gyro[i]) / I_B[i] * dt;
      const wl = K.v_len(this.w); if (wl > 10) this.w = K.v_scale(this.w, 10 / wl); // 一直加扭力會越轉越快，算到後來會壞掉，這裡設上限（每秒約 1.6 圈）
      const dq = K.q_mul(this.q, [this.w[0] * dt / 2, this.w[1] * dt / 2, this.w[2] * dt / 2, 1]);
      this.q = K.q_norm(dq);
      this.t += dt;
      if (!this.trail.length || this.t - this.trail[this.trail.length - 1][0] >= 0.1) {
        this.trail.push([this.t, this.p.slice()]); if (this.trail.length > 6000) this.trail.shift();
      }
    }
    _sampleNav() {
      const n = this.opts.noise;
      const g = (s) => (n ? this.rng.gauss() * s : 0);
      this.nav = {
        t: this.t,
        position: [this.p[0] + g(0.0009), this.p[1] + g(0.0008), this.p[2] + g(0.00025)],
        orientation: this.q.slice(),
        velocity: this.v.map((x) => x + g(0.002)),
        angular_velocity: this.w.map((x) => x + g(0.003)),
      };
    }
    advanceTo(tEnd) {
      while (this.t < tEnd - 1e-9) {
        this.step();
        if (this.t >= this.nextNav) { this.nextNav = this.t + this.navDt; this._sampleNav(); }
        while (this.pending.length && this.pending[0][0] <= this.t) this.pending.shift()[1]();
      }
    }
    schedule(t, fn) { this.pending.push([t, fn]); this.pending.sort((a, b) => a[0] - b[0]); }
    // ---------------- 評審 ----------------
    gradeAt(cid, pos, q) {
      const cp = this.cps[cid];
      if (!cp) return { band: 0, reason: '沒有這個檢查點 ID' };
      const d = K.v_dist(pos, cp.position);
      const db = K.band_level(d, cp.score_bands, 'radius');
      const out = { dist: d, dist_band: db, band: db };
      if (!this.beginner && cp.attitude && cp.marker_pose) {
        const ce = K.judge_centering(pos, q, cp.marker_pose.position);
        const ro = K.judge_roll(pos, q, cp.marker_pose.position, cp.attitude.quaternion);
        out.center = ce; out.roll = ro;
        out.center_band = cp.attitude.centering_bands ? K.band_level(ce, cp.attitude.centering_bands, 'angle') : 3;
        out.roll_band = cp.attitude.roll_bands ? K.band_level(ro, cp.attitude.roll_bands, 'angle') : 3;
        out.band = Math.min(db, out.center_band, out.roll_band);
      }
      return out;
    }
    notify(cid, cb) {
      const early = this.startT == null, closed = early || this.finishT != null; // 和官方評審一樣：開始前、完成後的通知不算
      this.nNotify += 1;
      const idx = this.nNotify, late = idx === this.lateIdx;
      const tN = this.t, delay = (late ? 3.0 : 1.0) + (this.beginner ? 0.05 : 0);
      let snap = null;
      if (this.beginner) {
        // 初級組：從通知開始的 1 秒內每 0.05 秒檢查一次位置，取最差的那一次
        let worst = null;
        for (let k = 0; k <= 20; k++) this.schedule(tN + k * 0.05, () => {
          const g = this.gradeAt(cid, this.p.slice(), this.q.slice());
          if (!worst || g.band < worst.band || (g.band === worst.band && g.dist > worst.dist)) worst = g;
          if (k === 20) snap = worst;
        });
      } else if (this.opts.judge === 'instant') snap = this.gradeAt(cid, this.p.slice(), this.q.slice());
      this.event('notify', '通知通過檢查點 ' + cid + (late ? '（這次回覆會晚到）' : ''));
      this.schedule(tN + delay, () => {
        let g = snap || this.gradeAt(cid, this.p.slice(), this.q.slice());
        if (closed) { g = { band: 0 }; this.event('fail', '檢查點 ' + cid + ' 不算分：' + (early ? '還沒通知「任務開始」' : '已經通知「任務完成」了')); cb && cb({ success: false, message: 'checkpoint rejected' }); return; }
        const ok = g.band > 0;
        const msg = ok ? 'checkpoint accepted: band=' + g.band : 'checkpoint rejected';
        if (this.cps[cid]) {
          const prev = this.results[cid];
          if (!prev || g.band > prev.band) this.results[cid] = Object.assign({ idx, t: this.t, late }, g);
        }
        this.notifyLog.push(Object.assign({ cid, idx, tNotify: tN, tReply: this.t }, g));
        this.event(ok ? 'pass' : 'fail', '檢查點 ' + cid + (ok ? ' 評為 Lv' + g.band : ' 失敗') + '（距離 ' + (g.dist != null ? g.dist.toFixed(3) : '?') + ' m' +
          (g.center != null ? '、置中 ' + g.center.toFixed(1) + '°、roll ' + g.roll.toFixed(1) + '°' : '') + '）');
        cb && cb({ success: ok, message: msg });
      });
    }
    missionStart() { if (this.startT == null) { this.startT = this.t; this.event('info', '任務開始，開始計時'); } return { success: true, message: '' }; }
    missionFinish() {
      if (this.finishT != null) return { success: true, message: '' };
      if (this.startT == null) { this.event('fail', '任務完成不算：還沒通知「任務開始」'); return { success: true, message: '' }; }
      this.finishT = this.t;
      const gid = this.mission.goalpoint_id;
      const allPassed = this.mission.checkpoints.every((c) => c.checkpoint_id === gid || (this.results[c.checkpoint_id] && this.results[c.checkpoint_id].band > 0));
      const gr = gid != null ? this.gradeAt(gid, this.p.slice(), this.q.slice()) : { band: 0 };
      const goalOk = gr.band > 0 && this.results[gid] && this.results[gid].band > 0;
      this.goal = Object.assign({ ok: !!goalOk, allPassed }, gr);
      this.event(goalOk ? 'pass' : 'fail', '任務完成通知：' + (goalOk ? '終點成功' : '終點未成功（要先通知終點並在範圍內）'));
      return { success: true, message: '' };
    }
    score() {
      const T = this.startT == null ? 0 : ((this.finishT != null ? this.finishT : this.t) - this.startT);
      let pts = 0;
      // 8 個檢查點（包括終點）每個最多 10 分 = 80，到達終點再加 30：滿分 110 × 時間倍率（和官方結果一致）
      for (const r of Object.values(this.results)) pts += ({ 3: 10, 2: 8, 1: 5 })[r.band] || 0;
      const goal = this.goal && this.goal.ok ? 30 : 0;
      const factor = 2 - Math.min(T, 300) / 300;
      return { T, pts, goal, factor, total: (pts + goal) * factor, finished: this.finishT != null };
    }
  }
  window.KiboSim = { flightTime, World, alloc, MASS, I_B, FM };
})();
