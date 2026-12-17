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
          const c = cps().find((x) => x.checkpoint_id === Number(this.need_id(id)));
          if (!c) throw new Error('沒有 ID ' + fmt(id) + ' 的檢查點' + '。這個任務的 ID 有：' + cps().map((x) => x.checkpoint_id).join('、'));
          return c;
        },
        // Python 基本功能（結果和 Python 一樣）
        eq, div(a, b) { return nz(b) && a / b; }, mod(a, b) { nz(b); const m = a % b; return (m && (b < 0) !== (m < 0) ? m + b : m) || (m !== m ? m : 0); },
        idiv(a, b) { // 照 Python 的算法：先算餘數再除（7 // 0.1 是 69，不是 70）
          const q = (a - this.mod(a, b)) / b; let f = Math.floor(q); if (q - f > 0.5) f += 1;
          if (!Number.isFinite(f)) throw new Error('「商」不能用無限大來算'); return f || 0;
        },
        sqrt(x) { if (x < 0) throw new Error('負數不能開平方根：' + fmt(x)); return Math.sqrt(x); },
        // 次方、對數、三角函數：Python 會出錯的，這裡也要出錯，不能默默變成 NaN 或無限大
        pow(a, b) {
          a = Number(a); b = Number(b);
          if (a === 0 && b < 0) throw new Error('0 不能算負的次方（等於除以 0）');
          if (a < 0 && Number.isFinite(b) && !Number.isInteger(b)) throw new Error('負數不能算小數次方：' + fmt(a) + ' 的 ' + fmt(b) + ' 次方');
          return big(Math.pow(a, b), a, b);
        },
        exp(x) { return big(Math.exp(x), x); }, pow10(x) { return big(Math.pow(10, x), x); },
        ln(x) { return Math.log(pos(x)); }, log10(x) { return Math.log10(pos(x)); },
        asin(x) { return Math.asin(unit(x, 'asin')) / Math.PI * 180; }, acos(x) { return Math.acos(unit(x, 'acos')) / Math.PI * 180; },
        minmax(op, a, b) { return op === 'min' ? (b < a ? b : a) : (b > a ? b : a); },
        random_int(a, b) {
          a = Number(a); b = Number(b);
          if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Error('「隨機整數」的兩格都要放整數，現在放的是 ' + fmt(a) + ' 和 ' + fmt(b));
          if (a > b) throw new Error('「隨機整數」前面的數字不能比後面大，現在是 ' + fmt(a) + ' 到 ' + fmt(b));
          return a + Math.floor(Math.random() * (b - a + 1));
        },
        change(x, d, name) { // 將 □ 改變 □：還沒設定的變數當作 0
          if (x != null && typeof x !== 'number' && typeof x !== 'boolean') throw new Error('「將 ' + name + ' 改變 …」只能用在數字，現在「' + name + '」放的是' + kind(x));
          return Number(x || 0) + Number(d);
        },
        // 當成「成立／不成立」：空的清單、空的文字、空的字典、0、空值都算不成立（和 Python 一樣）
        truth(x) { return Array.isArray(x) ? x.length > 0 : x instanceof Map ? x.size > 0 : !!x; },
        push(x) { (R.tmp = R.tmp || []).push(x); return this.truth(x); }, pop() { return R.tmp.pop(); },
        // 文字積木
        need_text(x, what) { if (typeof x !== 'string') throw new Error('「' + what + '」的格子要放文字，現在放的是' + kind(x) + (typeof x === 'number' ? '。可以先用「把 □ 變成 文字 str」' : '')); return x; },
        split(t, d) {
          if (d === undefined) return t.trim() ? t.trim().split(/\s+/) : [];
          if (d === '') throw new Error('「把文字分成清單」的分隔符號不能是空的'); return t.split(d);
        },
        join_list(l, d) { return l.map((x) => pystr(x)).join(d); },
        replace(t, a, b) { return (a === '' ? ['', ...t, ''] : t.split(a)).join(b); },
        text_case(t, c) { return c === 'UPPERCASE' ? t.toUpperCase() : c === 'LOWERCASE' ? t.toLowerCase() : t.toLowerCase().replace(/\p{Cased}+/gu, (w) => { const u = w[0].toUpperCase(); return u[0] + u.slice(1).toLowerCase() + w.slice(1); }); },
        sort(list, type, dir) {
          const key = { NUMERIC: (x) => { const n = typeof x === 'boolean' ? Number(x) : typeof x === 'number' ? x : typeof x === 'string' ? pyFloat(x) : NaN; return Number.isNaN(n) ? 0 : n; },
            TEXT: (x) => (x && x.checkpoint_id ? String(x.checkpoint_id) : pystr(x)), IGNORE_CASE: (x) => (x && x.checkpoint_id ? String(x.checkpoint_id) : pystr(x)).toLowerCase() }[type];
          return list.map((x) => [key(x), x]).sort((a, b) => dir * (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]);
        },
        round(x, n) {
          x = Number(x); n = Math.trunc(n);
          if (!Number.isFinite(x)) throw new Error('無限大不能四捨五入');
          if (n < 0) { const q = Math.pow(10, -n), z = x / q, g = Math.floor(z); return (z - g === 0.5 ? (g % 2 === 0 ? g : g + 1) : Math.round(z)) * q; }
          if (Math.abs(x) >= 1e15 || n > 20) return x;
          const p = Math.pow(10, n), y = x * p, f = Math.floor(y);
          if (/^50*$/.test(x.toFixed(n + 60).split('.')[1].slice(n))) return (f % 2 === 0 ? f : f + 1) / p; // 剛好一半時取偶數（Python 的規則）
          return Number(x.toFixed(n));
        },
        to_int(x) { return toInt(x); }, to_float(x) { return toNum(x, '小數'); }, to_str: pystr,
        join_text(a) { const t = a.map((x) => pystr(x)).join(''); if (t.length > 5e6) throw new Error(LONG); return t; },
        contains(x, c) {
          if (Array.isArray(c)) return c.some((y) => eq(x, y));
          if (typeof c === 'string') {
            if (typeof x !== 'string') throw new Error('「□ 在 □ 裡面」：在文字裡面找的時候，前面那一格也要放文字，現在放的是' + kind(x)); return c.includes(x);
          }
          if (c instanceof Map) return c.has(dkey(c, x));
          if (c && typeof c === 'object') return hashable(x) in c;
          throw new Error('「□ 在 □ 裡面」：後面那一格要放清單、文字或字典，現在放的是' + kind(c));
        },
        index_of(list, x) { return typeof list === 'string' ? (typeof x === 'string' ? list.indexOf(x) + 1 : 0) : list.findIndex((y) => eq(x, y)) + 1; },
        last_index_of(list, x) { if (typeof list === 'string') { const i = typeof x === 'string' ? [...list].reverse().join('').indexOf(x) : -1; return i < 0 ? 0 : list.length - i; } for (let i = list.length; i > 0; i--) if (eq(x, list[i - 1])) return i; return 0; },
        remove_value(list, x) {
          const i = list.findIndex((y) => eq(x, y));
          if (i < 0) throw new Error('要刪掉的東西不在清單裡：' + kind(x)); list.splice(i, 1);
        },
        range(a, b) {
          if (!(b - a < 1e6)) throw new Error('「從 □ 到 □ 的整數清單」太長了，最多 100 萬項'); const o = []; for (let i = Math.trunc(a); i <= Math.trunc(b); i++) o.push(i); return o; },
        slice(list, a, b) { return list.slice(Math.trunc(a) - 1, Math.trunc(b)); },
        list_sum(l) { return l.reduce((a, c) => { if (typeof c !== 'number' && typeof c !== 'boolean') throw new Error('清單裡有不是數字的東西，不能加總：' + kind(c)); return a + Number(c); }, 0); },
        list_max(l) { if (!l.length) throw new Error('清單是空的，沒有最大值'); return l.reduce((a, c) => (this.cmp(c, 'GT', a) ? c : a)); },
        list_min(l) { if (!l.length) throw new Error('清單是空的，沒有最小值'); return l.reduce((a, c) => (this.cmp(c, 'LT', a) ? c : a)); },
        dict_set(d, k, v) { isDict(d).set(dkey(d, k), v); },
        dict_get(d, k) {
          if (d && typeof d === 'object' && !(d instanceof Map) && !Array.isArray(d) && hashable(k) in d) return d[k];
          k = dkey(isDict(d), k); if (!d.has(k)) throw new Error('字典裡沒有這個鑰匙：' + kind(k)); return d.get(k);
        },
        dict_del(d, k) { if (!isDict(d).delete(dkey(d, k))) throw new Error('字典裡沒有這個鑰匙：' + kind(k)); },
        dict_keys(d) { return [...isDict(d).keys()]; }, dict_values(d) { return [...isDict(d).values()]; },
        // 函式呼叫自己太多層就停下來（Python 大約 1000 層會出錯）
        no_function(n) { throw new Error('找不到函式「' + n + '」的定義，是不是被刪掉了？'); },
        enter() { R.depth = (R.depth || 0) + 1; if (R.depth > 980) throw new Error('函式一直呼叫自己，停不下來（超過 980 層）。請檢查函式裡面有沒有「什麼時候要停」'); },
        leave() { R.depth--; },
        *count(a, b, step) {
          if (Number(step) === 0) throw new Error('「用 … 數到 …，每次加 0」永遠數不完，「每次加」不能是 0');
          a = Number(a); b = Number(b); const d = Math.abs(step); if (a <= b) for (let i = a; i <= b; i += d) yield i; else for (let i = a; i >= b; i -= d) yield i; },
        // 檢查格子裡放的東西對不對
        need_list(x, what) { if (!Array.isArray(x)) throw new Error('「' + what + '」的格子要放清單，現在放的是' + kind(x)); return x; },
        need_seq(x, what) {
          if (x instanceof Map) return [...x.keys()];
          if (!Array.isArray(x) && typeof x !== 'string') throw new Error('「' + what + '」的格子要放' + (/字/.test(what) ? '文字' : '清單') + '，現在放的是' + kind(x)); return x;
        },
        need_cut(x, what) { if (x instanceof Map) throw new Error('「' + what + '」的格子要放清單，現在放的是字典'); return this.need_seq(x, what); },
        need_iter(x, what) { return this.need_seq(x, what); },
        need_num(x, what) {
          if (typeof x === 'number') return x; if (typeof x === 'boolean') return Number(x);
          throw new Error('「' + what + '」的格子要放數字，現在放的是' + kind(x) + (Array.isArray(x) ? '。是不是少了「有幾項」？' : ''));
        },
        times(x) { if (!Number.isFinite(Number(x))) throw new Error('「重複 □ 次」不能放無限大'); return Math.trunc(x); },
        // 第幾項：數字，或像「2」這樣的文字（Python 的 int() 也會幫忙變成數字）
        need_idx(x, what) {
          if (typeof x === 'number' && Number.isFinite(x)) return x; if (typeof x === 'boolean') return Number(x); if (typeof x === 'string' && INT.test(x)) return Number(x);
          throw new Error('「' + what + '」要放數字（第幾項），現在放的是' + kind(x));
        },
        need_id(x) {
          if ((typeof x === 'number' && Number.isInteger(x)) || (typeof x === 'string' && INT.test(x))) return Number(x);
          throw new Error('這裡要填檢查點的 ID（一個整數），現在放的是' + kind(x));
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
          if (x && typeof x === 'object' && !Array.isArray(x) && 'checkpoint_id' in x) return x;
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
        back(list, n) { // 倒數第幾項（n 是負的）
          if (list.length && !(n <= -1 && -n <= list.length)) throw new Error('清單只有 ' + list.length + ' 項，沒有倒數第 ' + fmt(-n) + ' 項'); return list.length + 1 + n;
        },
        list_end(list, n) { n = Math.trunc(n); return this.list_at(list, this.back(list, n)); },
        list_pop(list, n, fromEnd) { n = Math.trunc(n); const i = fromEnd ? this.back(list, n) : n; this.list_at(list, i); return list.splice(Math.trunc(i) - 1, 1)[0]; },
        list_set(list, n, v, fromEnd) { n = Math.trunc(n); const i = fromEnd ? this.back(list, n) : n; this.list_at(list, i); list[Math.trunc(i) - 1] = v; },
        list_insert(list, n, v, fromEnd) { // 放進去以後變成第 n 項；超過最後就放在最後面
          n = Math.trunc(n); if (!Number.isFinite(n)) throw new Error('「第 □ 項」不能放無限大'); if (n < 1) throw new Error('沒有' + (fromEnd ? '倒數' : '') + '第 ' + n + ' 項（從 1 開始數）'); list.splice(fromEnd ? Math.max(0, list.length - n) : n - 1, 0, v);
        },
        list_at(list, n) {
          if (!Array.isArray(list) && typeof list !== 'string') throw new Error('取「第幾項」的時候，前面那一格要放清單，現在放的是' + kind(list));
          const i = Math.trunc(Number(n));
          if (!(i >= 1 && i <= list.length)) throw new Error(list.length ? '清單只有 ' + list.length + ' 項，沒有' + '第 ' + fmt(n) + ' 項' + '（從 1 開始數）' : '清單是空的，沒有東西可以拿');
          return list[i - 1];
        },
        point_of(p) {
          if (Array.isArray(p) && p.length === 3 && p.every((v) => typeof v === 'number')) return p;
          if (p && !Array.isArray(p) && p.position) return p.position;
          if (typeof p === 'number' || typeof p === 'string') return this.checkpoint_by_id(p).position;
          throw new Error('「從 □ 到 □」的兩格都要填：檢查點的 ID、目前位置、或座標 [x, y, z]，現在放的是' + kind(p));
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
          if (!c) throw new Error('沒有第 ' + fmt(n) + ' 個檢查點，這個任務只有 ' + cps().length + ' 個（從 1 開始數）');
          return c;
        },
        goal_id() { return w.mission.goalpoint_id; },
        find_checkpoint(id) { id = this.need_id(id); return cps().find((c) => c.checkpoint_id === Number(id)) || null; },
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
          if (!((typeof id === 'number' && Number.isInteger(id)) || (typeof id === 'string' && INT.test(id)))) throw new Error('「通知評審：通過檢查點 ID □」要放 ID（一個整數），現在放的是' + kind(id));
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
          if (!(kp > 0 && kp < 1e6) || !(kd >= 0 && kd < 1e6)) throw new Error('「用 PD 控制飛到檢查點」的 KP 要大於 0，KD 不能是負的');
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
        judge_distance(cp) { return this.need_cp(cp, '評分') ? K.v_dist(nav().position, cp.position) : 9; },
        judge_centering(cp) { return this.need_cp(cp, '評分') && cp.marker_pose ? K.judge_centering(nav().position, nav().orientation, cp.marker_pose.position) : 180; },
        judge_roll(cp) { return this.need_cp(cp, '評分') && cp.marker_pose ? K.judge_roll(nav().position, nav().orientation, cp.marker_pose.position, cp.attitude.quaternion) : 180; },
        judge_level(cp) { return this.need_cp(cp, '評分') ? w.gradeAt(cp.checkpoint_id, nav().position, nav().orientation).band : 0; },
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
        if (e instanceof RangeError) { console.warn(e); e = new Error(/string length/.test(e.message) ? LONG : /call stack/.test(e.message) ? '積木疊太多層，或清單、字典裡面包著自己，算不完' : '數字太大或太小，超過可以算的範圍'); }
        else if (!e || (e.constructor !== Error)) { console.warn(e); e = new Error('有一格是空的，或放了不對的東西。請看打叉叉的那塊積木'); }
        return { ok: false, error: e, blockId: this.cur };
      }
    }
  }
  function lv3(bands, key, d) { if (!bands) return d; const b = bands.filter((x) => x.level === 3)[0]; return b ? b[key] : d; }
  const INT = /^\s*[+-]?\d+(_\d+)*\s*$/, LONG = '文字太長了（超過 500 萬個字），是不是在迴圈裡一直加長？';
  function pyFloat(t) { // Python 的 float('…')
    t = t.trim().replace(/(\d)_(?=\d)/g, '$1'); const m = /^([+-]?)(inf|infinity|nan)$/i.exec(t);
    if (m) return /nan/i.test(m[2]) ? NaN : m[1] === '-' ? -Infinity : Infinity;
    return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN;
  }
  function big(x, ...a) { if (!Number.isFinite(x) && a.every(Number.isFinite)) throw new Error('算出來的數字太大了'); return x; }
  function pos(x) { if (!(x > 0)) throw new Error('對數只能算大於 0 的數字，現在是 ' + fmt(Number(x))); return x; }
  function unit(x, f) { if (!(Math.abs(x) <= 1)) throw new Error(f + ' 只能算 -1 到 1 之間的數字，現在是 ' + fmt(Number(x))); return x; }
  function hashable(k) { if (k !== null && typeof k === 'object') throw new Error('字典的鑰匙只能放數字或文字，現在放的是' + kind(k)); return k === undefined ? null : k; }
  function dkey(d, k) { // Python 的字典把 1 和 True 當成同一把鑰匙
    k = hashable(k); if (d.has(k)) return k;
    const o = k === true ? 1 : k === false ? 0 : k === 1 ? true : k === 0 ? false : k; return d.has(o) ? o : k;
  }
  const lim = (x) => Math.max(-1e6, Math.min(1e6, Number(x) || 0)); // 無限大會讓模擬器壞掉
  function vec3(v) { return Array.isArray(v) ? [0, 1, 2].map((i) => lim(v[i])) : [0, 0, 0]; }
  function vec4(v) { return Array.isArray(v) && v.length >= 4 ? [0, 1, 2, 3].map((i) => lim(v[i])) : [0, 0, 0, 1]; }
  function nz(b) { if (Number(b) === 0) throw new Error('不能除以 0'); return true; }
  // 用一句話說明這個東西是什麼（給錯誤訊息用）
  function kind(x) { const t = kind0(x); return t.length > 80 ? t.slice(0, 80) + '…' : t; }
  function kind0(x) {
    if (x == null) return '空的（變數還沒有設定？）';
    if (Array.isArray(x)) return x.length ? '清單 ' + fmt(x) : '空的清單'; if (x instanceof Map) return '字典';
    if (typeof x === 'number') return '數字 ' + fmt(x); if (typeof x === 'string') return x ? '文字「' + x + '」' : '空的文字';
    return typeof x === 'boolean' ? (x ? '「成立（True）」' : '「不成立（False）」') : fmt(x);
  }
  function isDict(d) { if (!(d instanceof Map)) throw new Error('這一格要放字典（先用「將 … 設為 空的字典」），現在放的是' + kind(d)); return d; }
  function toNum(x, what) {
    const n = typeof x === 'string' ? pyFloat(x) : typeof x === 'object' ? NaN : Number(x);
    if (Number.isNaN(n) && !(typeof x === 'number' || /^\s*[+-]?nan\s*$/i.test(x))) throw new Error(kind(x) + ' 不能變成' + what); return n;
  }
  function toInt(x) {
    if (typeof x === 'string') {
      if (INT.test(x)) return Number(x.replace(/_/g, ''));
      throw new Error(kind(x) + ' 不能變成整數' + (Number.isFinite(pyFloat(x)) ? '。有小數點的文字，要先變成小數 float，再變成整數' : ''));
    }
    const n = toNum(x, '整數'); if (!Number.isFinite(n)) throw new Error('無限大不能變成整數'); return Math.trunc(n);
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
  // 數字的寫法和 Python 一樣：無限大是 inf，很小的數是 1e-07
  function num(x) {
    if (!Number.isFinite(x)) return Number.isNaN(x) ? 'nan' : x > 0 ? 'inf' : '-inf';
    const a = Math.abs(x); if (a && a < 1e-4 && a >= 1e-6) x = x.toExponential(); // JS 到 1e-7 才用 e，Python 到 1e-5 就用
    return String(x).replace(/e([+-])(\d)$/, 'e$10$2');
  }
  // 變成文字：和 Python 的 str() 一樣，清單裡的文字會有引號
  function pystr(x, inner, up = []) {
    if (x === true) return 'True'; if (x === false) return 'False'; if (x == null) return 'None';
    if (typeof x === 'object' && up.includes(x)) return x instanceof Map ? '{...}' : '[...]'; // 包著自己
    if (Array.isArray(x)) { const u = up.concat([x]); return cut('[', x, (c) => pystr(c, true, u), ']'); }
    if (x instanceof Map) { const u = up.concat([x]); return cut('{', [...x], ([k, v]) => pystr(k, true) + ': ' + pystr(v, true, u), '}'); }
    if (typeof x === 'object') return fmt(x); if (typeof x === 'number') return num(x);
    if (!inner || typeof x !== 'string') return String(x);
    const q = x.includes("'") && !x.includes('"') ? '"' : "'"; // 引號和換行的寫法和 Python 一樣
    return q + x.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').split(q).join('\\' + q) + q;
  }
  // 一項一項接起來；太長就停，不然瀏覽器會卡死
  function cut(a, list, f, b) { const o = []; let n = 0; for (const c of list) { const t = f(c); o.push(t); if ((n += t.length) > 5e6) throw new Error(LONG); } return a + o.join(', ') + b; }
  const r4 = (x) => (Number.isFinite(x) && Math.abs(x) < 1e15 ? Math.round(x * 10000) / 10000 : x);
  function fmt(x) { // 印出來用：小數最多 4 位，太長就只顯示前面
    const t = fmt0(x, false, []); return t.length > 5000 ? t.slice(0, 5000) + ' …（太長，後面不顯示）' : t;
  }
  function fmt0(x, inner, up) {
    if (typeof x === 'number') return num(r4(x));
    if (x && typeof x === 'object' && up.includes(x)) return x instanceof Map ? '{...}' : '[...]';
    if (Array.isArray(x)) { const u = up.concat([x]); return cut('[', x, (c) => fmt0(c, true, u), ']'); }
    if (x instanceof Map) { const u = up.concat([x]); return cut('{', [...x], ([k, v]) => pystr(k, true) + ': ' + fmt0(v, true, u), '}'); }
    if (x && typeof x === 'object') return !('checkpoint_id' in x) ? JSON.stringify(x) : inner ? '檢查點' + x.checkpoint_id : '檢查點 ' + x.checkpoint_id + '（位置 ' + x.position.map((c) => c.toFixed(2)).join(', ') + '）';
    if (inner || typeof x !== 'string') return pystr(x, inner);
    // 字串裡很長的小數（例如 334.99999999984）四捨五入到小數 4 位；自己打的文字（例如 2.55000）不要動
    return x.length > 1e5 ? x : x.replace(/-?\d+\.\d{10,}(?![\de])/g, (m) => String(Math.round(Number(m) * 10000) / 10000));
  }
  window.KiboRuntime = { Runner, fmt };
})();
