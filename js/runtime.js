// 執行環境：在瀏覽器模擬器裡跑積木產生的 JavaScript。api 的函式名稱與匯出的 Python 完全相同。
(function () {
  const K = window.KMath;
  class StopRun extends Error { constructor() { super('stopped'); this.stopRun = true; } }

  class Runner {
    constructor(world, hooks) {
      this.w = world; this.hooks = hooks; this.stopped = false;
      this.speed = 1; this.wall0 = performance.now(); this.sim0 = 0; this.lastYieldWall = performance.now();
      this.busy = 0; this.lastChkT = -1; this.cpCache = null;
      this.pending = null; this.lastResult = { success: false, message: '' }; this.lastMoveOk = false;
      this.started = false; this.highlight = true; this.lastHl = null;
    }
    setSpeed(s) {
      this.wall0 = performance.now(); this.sim0 = this.w.t; this.speed = s;
      // 逐塊發亮很花時間：只在 10× 以下開啟，太快也看不清楚
      const hl = s > 0 && s <= 10;
      if (!hl && this.highlight) { this.lastHl = null; this.hooks.highlight(null); }
      this.highlight = hl;
    }
    stop() { this.stopped = true; }
    check() { if (this.stopped) throw new StopRun(); if (this.w.t > this.hooks.tmax()) { this.hooks.log('warn', '超過模擬時間上限，自動停止'); throw new StopRun(); } }
    // 推進模擬時間；依速度倍率等待真實時間，讓畫面看得到
    async advance(dt) {
      this.check();
      const tEnd = this.w.t + dt;
      while (this.w.t < tEnd - 1e-9) {
        const chunk = Math.min(tEnd, this.w.t + 0.05);
        this.w.advanceTo(chunk);
        await this.pace();
        this.check();
      }
    }
    async pace() {
      const now = performance.now();
      if (this.speed > 0) {
        const target = this.sim0 + (now - this.wall0) / 1000 * this.speed;
        if (this.w.t > target) {
          await new Promise((r) => setTimeout(r, Math.min(200, (this.w.t - target) / this.speed * 1000)));
          this.hooks.frame(); this.flushHl();
          this.lastYieldWall = performance.now();
          return;
        }
      }
      if (now - this.lastYieldWall > 40) { await new Promise((r) => setTimeout(r, 0)); this.hooks.frame(); this.flushHl(); this.lastYieldWall = performance.now(); }
    }
    // 迴圈保護：一直跑卻沒有等待，模擬時間也要慢慢前進（真實電腦一樣會花時間）
    async yieldLoop() {
      this.check();
      if (this.w.t === this.lastChkT) { if (++this.busy > 50) { this.busy = 0; this.w.advanceTo(this.w.t + 0.005); } }
      else { this.busy = 0; this.lastChkT = this.w.t; }
      await this.pace();
    }
    // 逐塊發亮：只記下「現在跑到哪一塊」，等模擬時間真的往前走（畫面更新）時才亮，
    // 而且最快每 0.25 秒換一次。這樣每秒呼叫 20 次的 PD 控制不會一直閃。
    hl(id) { this.cur = id; if (this.highlight) this.wantHl = id; } // cur = 現在跑到的積木，出錯時要在上面畫叉叉
    flushHl() {
      if (!this.highlight || this.wantHl === this.lastHl) return;
      const now = performance.now();
      if (this.lastHlWall && now - this.lastHlWall < 250) return;
      this.lastHlWall = now; this.lastHl = this.wantHl; this.hooks.highlight(this.wantHl);
    }

    makeApi() {
      const w = this.w, R = this, H = this.hooks;
      const nav = () => w.nav;
      const cps = () => {
        if (!R.cpCache) R.cpCache = JSON.parse(JSON.stringify(w.mission.checkpoints));
        return R.cpCache;
      };
      return {
        // 任務
        async mission_start() { await R.advance(0.05); const r = w.missionStart(); H.log('info', 'mission_start result: success=True'); return r.success; },
        async mission_finished() { R.check(); w.missionFinish(); H.log('info', 'mission_finished 已送出'); await R.advance(0.05); return true; },
        get_checkpoints() { return cps().map((c) => c); },
        checkpoint_by_id(id) {
          const c = cps().find((x) => x.checkpoint_id === Number(id));
          if (!c) throw new Error((typeof id === 'object' ? '這裡要填檢查點的 ID（一個數字），不是清單或整包資料' : '沒有 ID ' + id + ' 的檢查點') + '。這個任務的 ID 有：' + cps().map((x) => x.checkpoint_id).join('、'));
          return c;
        },
        // Python 基本功能（結果和 Python 一樣）
        eq, div(a, b) { return nz(b) && a / b; }, idiv(a, b) { return nz(b) && Math.floor(a / b); }, mod(a, b) { return nz(b) && a - b * Math.floor(a / b); },
        sqrt(x) { if (x < 0) throw new Error('負數不能開平方根：' + x); return Math.sqrt(x); },
        round(x, n) {
          n = Math.trunc(n); const p = Math.pow(10, n), y = x * p, f = Math.floor(y);
          if (n >= 0 && n <= 20 ? /^50*$/.test(Number(x).toFixed(n + 60).split('.')[1].slice(n)) : y - f === 0.5) return (f % 2 === 0 ? f : f + 1) / p; // 剛好一半時取偶數（Python 的規則）
          return n >= 0 ? Number(Number(x).toFixed(Math.min(n, 100))) : Math.round(y) / p;
        },
        to_int(x) { return Math.trunc(toNum(x, '整數')); }, to_float(x) { return toNum(x, '小數'); }, to_str: pystr,
        join_text(a) { return a.map((x) => pystr(x)).join(''); },
        contains(x, c) {
          if (Array.isArray(c)) return c.some((y) => eq(x, y));
          if (typeof c === 'string') return c.includes(pystr(x));
          if (c instanceof Map) return c.has(x);
          if (c && typeof c === 'object') return x in c;
          throw new Error('「□ 在 □ 裡面」：後面那一格要放清單、文字或字典');
        },
        index_of(list, x) { return typeof list === 'string' ? list.indexOf(x) + 1 : list.findIndex((y) => eq(x, y)) + 1; },
        remove_value(list, x) {
          const i = list.findIndex((y) => eq(x, y));
          if (i < 0) throw new Error('要刪掉的 ' + fmt(x) + ' 不在清單裡'); list.splice(i, 1);
        },
        range(a, b) { const o = []; for (let i = Math.trunc(a); i <= Math.trunc(b); i++) o.push(i); return o; },
        slice(list, a, b) { return list.slice(Math.trunc(a) - 1, Math.trunc(b)); },
        list_sum(l) { return l.reduce((a, c) => a + c, 0); },
        list_max(l) { if (!l.length) throw new Error('清單是空的，沒有最大值'); return l.reduce((a, c) => (c > a ? c : a)); },
        list_min(l) { if (!l.length) throw new Error('清單是空的，沒有最小值'); return l.reduce((a, c) => (c < a ? c : a)); },
        dict_set(d, k, v) { isDict(d).set(k, v); },
        dict_get(d, k) {
          if (d && typeof d === 'object' && !(d instanceof Map) && !Array.isArray(d) && k in d) return d[k];
          if (!isDict(d).has(k)) throw new Error('字典裡沒有鑰匙 ' + fmt(k)); return d.get(k);
        },
        dict_del(d, k) { if (!isDict(d).delete(k)) throw new Error('字典裡沒有鑰匙 ' + fmt(k)); },
        dict_keys(d) { return [...isDict(d).keys()]; }, dict_values(d) { return [...isDict(d).values()]; },
        // 函式呼叫自己太多層就停下來（Python 大約 1000 層會出錯）
        enter() { R.depth = (R.depth || 0) + 1; if (R.depth > 980) throw new Error('函式一直呼叫自己，停不下來（超過 980 層）。請檢查函式裡面有沒有「什麼時候要停」'); },
        leave() { R.depth--; },
        *count(a, b, step) { const d = Math.abs(step); if (a <= b) for (let i = a; i <= b; i += d) yield i; else for (let i = a; i >= b; i -= d) yield i; },
        // 檢查格子裡放的東西對不對
        need_list(x, what) { if (!Array.isArray(x)) throw new Error('「' + what + '」的格子要放清單，現在放的是' + kind(x)); return x; },
        need_seq(x, what) {
          if (x instanceof Map) return [...x.keys()];
          if (!Array.isArray(x) && typeof x !== 'string') throw new Error('「' + what + '」的格子要放清單，現在放的是' + kind(x)); return x;
        },
        need_iter(x, what) { return this.need_seq(x, what); },
        need_num(x, what) {
          if (typeof x === 'number') return x; if (typeof x === 'boolean') return Number(x);
          throw new Error('「' + what + '」的格子要放數字，現在放的是' + kind(x) + (Array.isArray(x) ? '。是不是少了「有幾項」？' : ''));
        },
        need_vec(x, what) {
          if (Array.isArray(x) && x.length === 3 && x.every((v) => typeof v === 'number')) return x;
          throw new Error('「' + what + '」要放座標或向量（3 個數字），現在放的是' + kind(x) + (typeof x === 'number' && !/推力|旋轉/.test(what) ? '。如果這是檢查點的 ID，要先用「檢查點 ID □ 的 座標」' : ''));
        },
        need_quat(x, what) {
          if (Array.isArray(x) && x.length === 4 && x.every((v) => typeof v === 'number')) return x;
          throw new Error('「' + what + '」要放方向（四元數，4 個數字），現在放的是' + kind(x));
        },
        need_xyz(x, what) { return Array.isArray(x) && x.length === 4 ? this.need_quat(x, what) : this.need_vec(x, what); },
        need_cp(x, what) {
          if (x && typeof x === 'object' && 'checkpoint_id' in x) return x;
          throw new Error('「' + what + '」要放檢查點，現在放的是' + (x === null ? '空的（沒有這個 ID 的檢查點？）' : kind(x)) + (typeof x === 'number' ? '。如果這是 ID，要先用「ID 為 □ 的檢查點」' : ''));
        },
        cmp(a, op, b) {
          const num = (v) => typeof v === 'number' || typeof v === 'boolean';
          if (Array.isArray(a) && Array.isArray(b)) { // 清單比大小：從第一項開始比（和 Python 一樣）
            const i = a.findIndex((v, k) => k >= b.length || !eq(v, b[k]));
            if (i >= 0 && i < b.length) return this.cmp(a[i], op, b[i]);
            a = a.length; b = b.length;
          } else if (!(num(a) && num(b)) && !(typeof a === 'string' && typeof b === 'string')) throw new Error('不能比大小：' + kind(a) + ' 和 ' + kind(b));
          return op === 'LT' ? a < b : op === 'LTE' ? a <= b : op === 'GT' ? a > b : a >= b;
        },
        list_end(list, n) { return this.list_at(list, list.length + 1 + n); },
        list_pop(list, n, fromEnd) { const i = fromEnd ? list.length + 1 + n : n; this.list_at(list, i); return list.splice(Math.trunc(i) - 1, 1)[0]; },
        list_set(list, n, v) { this.list_at(list, n); list[Math.trunc(n) - 1] = v; },
        list_at(list, n) {
          if (!Array.isArray(list) && typeof list !== 'string') throw new Error('取「第幾項」的時候，前面那一格要放清單');
          const i = Math.trunc(Number(n));
          if (!(i >= 1 && i <= list.length)) throw new Error(list.length ? '清單只有 ' + list.length + ' 項，沒有第 ' + n + ' 項（從 1 開始數）' : '清單是空的，沒有第 ' + n + ' 項');
          return list[i - 1];
        },
        point_of(p) {
          if (Array.isArray(p) && p.length === 3) return p;
          if (p && p.position) return p.position;
          if (typeof p === 'number' || typeof p === 'string') return this.checkpoint_by_id(p).position;
          throw new Error('「從 □ 到 □」的兩格都要填：檢查點的 ID、目前位置、或座標 [x, y, z]');
        },
        leg_distance(a, b) { return K.v_dist(this.point_of(a), this.point_of(b)); },
        // PD 積木大約要飛幾秒（KP 1、KD 4.5 實際飛 384 段量出來的，平均差 0.5 秒）。邊飛邊轉，所以轉彎只多一點點；很近的時候要等它轉完
        leg_time_pd(a, b) {
          const pose = (p) => { const c = Array.isArray(p) ? null : p && p.position ? p : this.checkpoint_by_id(p); return c && c.attitude ? c.attitude.quaternion : null; };
          const qa = pose(a) || nav().orientation, turn = K.v_len(K.q_error_vec(qa, pose(b) || qa));
          return Math.max(16.8 * Math.sqrt(this.leg_distance(a, b)) + 0.25 * turn - 1.9, 5 * Math.sqrt(turn), 0);
        },
        // 內建控制器的飛行時間：停下來的位置用檢查點的姿態；目前位置、座標沒有姿態，就用現在的姿態
        leg_time_ctl(a, b) {
          const pose = (p) => { const c = Array.isArray(p) ? null : p && p.position ? p : this.checkpoint_by_id(p); return c && c.attitude ? c.attitude.quaternion : null; };
          const pa = this.point_of(a), pb = this.point_of(b), qa = pose(a) || nav().orientation;
          return window.KiboSim.flightTime(pa, qa, pb, pose(b) || qa);
        },
        leg_time(a, b) { return 2 * Math.sqrt(this.leg_distance(a, b) / 0.012) + 3; },
        checkpoint_at(n) {
          const c = cps()[Math.trunc(Number(n)) - 1];
          if (!c) throw new Error('沒有第 ' + n + ' 個檢查點，這個任務只有 ' + cps().length + ' 個（從 1 開始數）');
          return c;
        },
        goal_id() { return w.mission.goalpoint_id; },
        find_checkpoint(id) { return cps().find((c) => c.checkpoint_id === Number(id)) || null; },
        sort_route(list, mode) {
          if (!Array.isArray(list) || list.some((c) => !c || typeof c !== 'object' || !('checkpoint_id' in c))) throw new Error('「排成 … 的順序」要放「檢查點清單（全部資料）」，現在放的是' + kind(list));
          const gid = w.mission.goalpoint_id;
          const rest = list.filter((c) => c && c.checkpoint_id !== gid), goal = list.filter((c) => c && c.checkpoint_id === gid);
          if (mode !== 'nearest') return rest.concat(goal);
          const out = []; let cur = nav().position.slice();
          while (rest.length) {
            let bi = 0; for (let i = 1; i < rest.length; i++) if (K.v_dist(cur, rest[i].position) < K.v_dist(cur, rest[bi].position)) bi = i;
            const c = rest.splice(bi, 1)[0]; out.push(c); cur = c.position;
          }
          return out.concat(goal);
        },
        async notify_checkpoint(id, wait) {
          R.check();
          if (!(typeof id === 'number' || (typeof id === 'string' && /^\s*\d+\s*$/.test(id)))) throw new Error('「通知評審：通過檢查點 ID □」要放 ID（一個數字），現在放的是' + kind(id));
          if (R.pending != null) { await R.waitReply(); }
          R.pending = Number(id);
          w.notify(Number(id), (res) => { R.lastResult = res; R.pending = null; H.log(res.success ? 'info' : 'warn', 'checkpoint_passed result: success=' + (res.success ? 'True' : 'False') + ' message=' + res.message); });
          if (!wait) { await R.advance(0.0); return true; }
          await R.waitReply();
          return R.lastResult.success;
        },
        reply_received() { return R.pending == null; },
        last_result_success() { return !!R.lastResult.success; },
        last_result_message() { return R.lastResult.message; },
        // 感測
        nav_ready() { return !!nav(); },
        position() { return nav().position.slice(); },
        orientation() { return nav().orientation.slice(); },
        velocity() { return nav().velocity.slice(); },
        speed() { return K.v_len(nav().velocity); },
        angular_velocity() { return nav().angular_velocity.slice(); },
        angular_speed() { return K.v_len(nav().angular_velocity); },
        mission_time() { return w.startT == null ? 0 : w.t - w.startT; },
        ros_time() { return w.t; },
        is_shutdown() { return R.stopped; },
        // 動作
        send_wrench(f, t) { R.check(); w.setWrench(vec3(f), vec3(t)); },
        // 一塊積木的 PD 飛行：力 = KP × 位置誤差 − KD × 速度，再加上自動煞車（飛向目標的速度不超過煞得住的速度），邊飛邊轉
        async pd_fly(id, kp, kd) {
          const cp = this.checkpoint_by_id(id), goal = cp.position, tq = cp.attitude.quaternion, t0 = w.t;
          kp = Number(kp); kd = Number(kd);
          if (!(kp > 0) || !(kd >= 0)) throw new Error('「用 PD 控制飛到檢查點」的 KP 要大於 0，KD 不能是負的');
          while (w.t - t0 < 120) {
            R.check();
            const q = this.orientation(), vel = this.velocity(), om = this.angular_velocity(), e = K.v_sub(goal, this.position()), d = K.v_len(e);
            if (d < 0.05 && K.v_len(vel) < 0.015 && this.judge_centering(cp) < 8 && this.judge_roll(cp) < 8) { this.stop_wrench(); return true; }
            const u = d > 1e-6 ? K.v_scale(e, 1 / d) : [0, 0, 0], along = K.v_dot(vel, u), side = K.v_sub(vel, K.v_scale(u, along));
            const cap = Math.min(0.25, Math.sqrt(2 * 0.01 * d), 0.35 * d + 0.005);
            const push = Math.min(kp * d - kd * along, 20 * (cap - along));
            const f = K.v_clamp_len(K.v_sub(K.v_scale(u, push), K.v_scale(side, Math.max(kd, 8))), 0.45);
            const r = K.q_error_vec(q, tq), th = K.v_len(r), spin = th > 1e-6 ? Math.min(Math.sqrt(0.15 * th), 1.2 * th) / th : 0;
            w.setWrench(K.world_to_body(f, q), K.v_clamp_len(K.v_scale(K.v_sub(K.v_scale(r, spin), om), 0.04), 0.015));
            await this.rate_sleep();
          }
          this.stop_wrench(); H.log('warn', 'PD 控制飛了 120 秒還沒到檢查點 ' + fmt(id) + '，先往下執行（KP 加大，或 KD 減小）');
          return false;
        },
        stop_wrench() { w.setWrench([0, 0, 0], [0, 0, 0]); },
        async move_to(pos, q, timeout) {
          R.check();
          w.moveGoal = { pos: vec3(pos), q: K.q_norm(vec4(q)), done: false };
          const tEnd = w.t + (Number(timeout) || 60);
          while (w.t < tEnd && w.moveGoal && !w.moveGoal.done) await R.advance(0.2);
          R.lastMoveOk = !!(w.moveGoal && w.moveGoal.done);
          if (!R.lastMoveOk) H.log('warn', '內建移動逾時（' + (Number(timeout) || 60) + ' 秒）');
          w.moveGoal = null; w.setWrench([0, 0, 0], [0, 0, 0]);
          return R.lastMoveOk;
        },
        async move_to_cp(cp, timeout) {
          if (!cp || !cp.position) throw new Error('「用內建控制器飛到檢查點」要放進一個檢查點（例如變數「檢查點」），不是清單或數字');
          return this.move_to(cp.position, cp.attitude ? cp.attitude.quaternion : nav().orientation, timeout);
        },
        last_move_ok() { return R.lastMoveOk; },
        async stop_moving() {
          R.check();
          w.moveGoal = { pos: w.p.slice(), q: w.q.slice(), done: false };
          const tEnd = w.t + 20;
          while (w.t < tEnd && K.v_len(w.v) > 0.005) await R.advance(0.2);
          w.moveGoal = null; w.setWrench([0, 0, 0], [0, 0, 0]);
        },
        async rate_sleep() { const nxt = (Math.floor(w.t / 0.05 + 1e-6) + 1) * 0.05; await R.advance(Math.max(nxt - w.t, 0.001)); },
        async wait(sec) { await R.advance(Math.max(Number(sec) || 0, 0.001)); },
        // 評分（用目前定位計算，與評審同演算法）
        judge_distance(cp) { return cp ? K.v_dist(nav().position, cp.position) : 9; },
        judge_centering(cp) { return cp && cp.marker_pose ? K.judge_centering(nav().position, nav().orientation, cp.marker_pose.position) : 180; },
        judge_roll(cp) { return cp && cp.marker_pose ? K.judge_roll(nav().position, nav().orientation, cp.marker_pose.position, cp.attitude.quaternion) : 180; },
        judge_level(cp) { return cp ? w.gradeAt(cp.checkpoint_id, nav().position, nav().orientation).band : 0; },
        log(level, msg) { H.log(level, fmt(msg)); },
      };
    }
    async waitReply() { const t0 = this.w.t; while (this.pending != null && this.w.t - t0 < 15) await this.advance(0.05); }

    async run(jsCode) {
      const api = this.makeApi();
      const helpers = {
        vec: K.vec, v_add: K.v_add, v_sub: K.v_sub, v_scale: K.v_scale, v_dot: K.v_dot, v_cross: K.v_cross, v_len: K.v_len, v_norm: K.v_norm,
        v_dist: K.v_dist, v_clamp_len: K.v_clamp_len, world_to_body: K.world_to_body, body_to_world: K.body_to_world, q_mul: K.q_mul,
        q_inv: K.q_inv, q_angle_deg: K.q_angle_deg, q_error_vec: K.q_error_vec, q_from_axis_angle: K.q_from_axis_angle, q_slerp: K.q_slerp,
        camera_dir: K.camera_dir, q_look_at: K.q_look_at,
        lv3_radius: (cp) => lv3(cp && cp.score_bands, 'radius', 0.1),
        lv3_center: (cp) => lv3(cp && cp.attitude && cp.attitude.centering_bands, 'angle', 10),
        lv3_roll: (cp) => lv3(cp && cp.attitude && cp.attitude.roll_bands, 'angle', 10),
      };
      const names = Object.keys(helpers);
      const body = jsCode + '\nif (typeof user_main !== "function") throw new Error("找不到「當程式開始執行時」積木");\nawait user_main();\n';
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      let fn;
      try { fn = new AsyncFunction('api', '__yield', '__hl', '__at', '__back', ...names, body); }
      catch (e) { return { ok: false, error: new Error('產生的程式有語法錯誤：' + e.message) }; }
      try {
        await fn(api, () => this.yieldLoop(), (id) => this.hl(id), (id) => { this.cur = id; }, (id, v) => { this.cur = id; return v; }, ...names.map((n) => helpers[n]));
        // 程式結束後再模擬一下，讓還沒回覆的通知回來
        const t0 = this.w.t; while (this.pending != null && this.w.t - t0 < 5) await this.advance(0.05);
        return { ok: true };
      } catch (e) {
        if (e && e.stopRun) return { ok: true, stopped: true };
        // 瀏覽器自己的英文錯誤換成看得懂的話
        if (e instanceof TypeError || e instanceof ReferenceError) { console.warn(e); e = new Error('有一格是空的，或放了不對的東西。請看打叉叉的那塊積木（' + e.message + '）'); }
        return { ok: false, error: e, blockId: this.cur };
      }
    }
  }
  function lv3(bands, key, d) { if (!bands) return d; const b = bands.filter((x) => x.level === 3)[0]; return b ? b[key] : d; }
  function vec3(v) { return Array.isArray(v) ? [0, 1, 2].map((i) => Number(v[i]) || 0) : [0, 0, 0]; }
  function vec4(v) { return Array.isArray(v) && v.length >= 4 ? [0, 1, 2, 3].map((i) => Number(v[i]) || 0) : [0, 0, 0, 1]; }
  function nz(b) { if (Number(b) === 0) throw new Error('不能除以 0'); return true; }
  // 用一句話說明這個東西是什麼（給錯誤訊息用）
  function kind(x) {
    if (x == null) return '空的（變數還沒有設定？）';
    if (Array.isArray(x)) return '清單 ' + fmt(x); if (x instanceof Map) return '字典';
    if (typeof x === 'number') return '數字 ' + fmt(x); if (typeof x === 'string') return '文字「' + x + '」';
    return typeof x === 'boolean' ? pystr(x) : fmt(x);
  }
  function isDict(d) { if (!(d instanceof Map)) throw new Error('這一格要放字典（先用「將 … 設為 空的字典」）'); return d; }
  function toNum(x, what) {
    const n = typeof x === 'string' && !x.trim() ? NaN : typeof x === 'object' ? NaN : Number(x);
    if (Number.isNaN(n)) throw new Error('「' + fmt(x) + '」不能變成' + what); return n;
  }
  // 兩個東西的內容一不一樣（清單要一項一項比，和 Python 一樣）
  function eq(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return a == null && b == null;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => eq(x, b[i]));
    if (a instanceof Map && b instanceof Map) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && eq(v, b.get(k)));
    if (typeof a === 'boolean' || typeof b === 'boolean') return typeof a !== 'string' && typeof b !== 'string' && typeof a !== 'object' && typeof b !== 'object' && Number(a) === Number(b);
    return false;
  }
  // 變成文字：和 Python 的 str() 一樣，清單裡的文字會有引號
  function pystr(x, inner) {
    if (x === true) return 'True'; if (x === false) return 'False'; if (x == null) return 'None';
    if (Array.isArray(x)) return '[' + x.map((c) => pystr(c, true)).join(', ') + ']';
    if (x instanceof Map) return '{' + [...x].map(([k, v]) => pystr(k, true) + ': ' + pystr(v, true)).join(', ') + '}';
    if (typeof x === 'object') return fmt(x);
    if (!inner || typeof x !== 'string') return String(x);
    const q = x.includes("'") && !x.includes('"') ? '"' : "'"; // 引號和換行的寫法和 Python 一樣
    return q + x.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').split(q).join('\\' + q) + q;
  }
  function fmt(x) {
    if (x == null || typeof x === 'boolean' || x instanceof Map) return pystr(x);
    if (typeof x === 'number') return String(Math.round(x * 10000) / 10000);
    if (Array.isArray(x)) return '[' + x.map((c) => (typeof c === 'number' ? (Math.round(c * 10000) / 10000) : (c && typeof c === 'object' && 'checkpoint_id' in c ? '檢查點' + c.checkpoint_id : typeof c === 'string' ? pystr(c, true) : fmt(c)))).join(', ') + ']';
    if (x && typeof x === 'object') return 'checkpoint_id' in x ? '檢查點 ' + x.checkpoint_id + '（位置 ' + x.position.map((c) => c.toFixed(2)).join(', ') + '）' : JSON.stringify(x);
    // 字串裡很長的小數（例如 334.99999999984）四捨五入到小數 4 位
    return String(x).replace(/(-?\d+\.\d{4})\d+/g, (m) => String(Math.round(Number(m) * 10000) / 10000));
  }
  window.KiboRuntime = { Runner, fmt };
})();
