// 兩套程式產生器：
//  - Python：給學生看、可以下載的真正比賽程式（user_template.py 結構，呼叫真的 ROS API）
//  - JavaScript：在瀏覽器模擬器裡執行（同名函式、同樣的邏輯，可逐塊高亮）
(function () {
  // 讓中文變數名保持可讀（Python 3 與 JavaScript 都允許 Unicode 識別字），不要變成 _E7_9B_AE…
  Blockly.Names.prototype.safeName = function (name) {
    if (!name) return 'unnamed';
    name = name.normalize('NFKC').replace(/[^\p{L}\p{N}_]/gu, '_'); // Python 會把全形 ｘ 當成 x，這裡先統一
    if (/^\p{N}/u.test(name)) name = 'my_' + name;
    return name;
  };
  const JS = javascript.javascriptGenerator, JO = javascript.Order;
  const PY = python.pythonGenerator, PO = python.Order;

  const KIBO_HELPERS = ['vec', 'v_add', 'v_sub', 'v_scale', 'v_dot', 'v_cross', 'v_len', 'v_norm', 'v_dist', 'v_clamp_len',
    'world_to_body', 'body_to_world', 'q_mul', 'q_inv', 'q_angle_deg', 'q_error_vec', 'q_from_axis_angle', 'q_slerp', 'camera_dir', 'q_look_at',
    'lv3_radius', 'lv3_center', 'lv3_roll', 'api', 'rospy', 'math', 'json'];
  JS.addReservedWords(KIBO_HELPERS.join(','));
  PY.addReservedWords(KIBO_HELPERS.join(','));
  // 變數或函式叫這些名字會讓匯出的 Python 出錯：新版關鍵字，以及比賽模板已經用掉的名字
  PY.addReservedWords('async,await,nonlocal,user_main,main,threading,actionlib,q_norm,_band,_lv3,_rotm,_twist_deg,UserLogic,UserTemplate,Navigation,' +
    'CheckPoints,CheckpointPassedAction,CheckpointPassedGoal,CtlCommandAction,CtlCommandGoal,CtlCommandResult,CtlStatusType,MissionFinished,MissionStart,' +
    'PoseStamped,StopProcessingUserNode,StopProcessingUserNodeResponse,WrenchStamped');

  // 每塊同時定義兩種語言。js/py 收到 (block, gen, v(name, order), s(name)) 這些小工具
  function both(type, js, py) {
    JS.forBlock[type] = function (b, g) { return js(b, g, mk(b, g, 'js')); };
    PY.forBlock[type] = function (b, g) { return py(b, g, mk(b, g, 'py')); };
  }
  function mk(b, g, lang) {
    const O = lang === 'js' ? JO : PO;
    return {
      v: (name, dflt) => g.valueToCode(b, name, lang === 'js' ? JO.NONE : PO.NONE) || (dflt !== undefined ? dflt : (lang === 'js' ? 'null' : 'None')),
      s: (name) => g.statementToCode(b, name),
      f: (name) => b.getFieldValue(name),
      O,
    };
  }
  const A = (x) => '(await ' + x + ')'; // JS：需要等待模擬時間的呼叫
  const call = (code) => [code, JO.FUNCTION_CALL];
  const pcall = (code) => [code, PO.FUNCTION_CALL];

  // ---------------- 帽子 ----------------
  JS.forBlock['kibo_on_start'] = function (b, g) {
    const body = g.statementToCode(b, 'DO');
    return 'async function user_main() {\n' + body + '}\n';
  };
  PY.forBlock['kibo_on_start'] = function (b, g) {
    const vars = b.workspace.getVariableMap().getAllVariables().map((v) => g.getVariableName(v.getId()));
    let body = g.statementToCode(b, 'DO') || g.PASS;
    const glob = vars.length ? g.INDENT + 'global ' + vars.join(', ') + '\n' : '';
    return 'def user_main():\n' + glob + body;
  };

  // ---------------- 任務 ----------------
  both('kibo_mission_start', () => 'await api.mission_start();\n', () => 'api.mission_start()\n');
  both('kibo_mission_finish', () => 'await api.mission_finished();\n', () => 'api.mission_finished()\n');
  both('kibo_get_checkpoints', () => call('api.get_checkpoints()'), () => pcall('api.get_checkpoints()'));
  both('kibo_goal_id', () => call('api.goal_id()'), () => pcall('api.goal_id()'));
  both('kibo_find_cp', (b, g, u) => call('api.find_checkpoint(' + u.v('ID', '0') + ')'), (b, g, u) => pcall('api.find_checkpoint(' + u.v('ID', '0') + ')'));
  const CP_PATH = {
    id: "['checkpoint_id']", position: "['position']", quaternion: "['attitude']['quaternion']",
    marker: "['marker_pose']['position']", marker_q: "['marker_pose']['quaternion']",
    x: "['position'][0]", y: "['position'][1]", z: "['position'][2]" };
  both('kibo_cp_prop', (b, g, u) => {
    const cp = g.valueToCode(b, 'CP', JO.MEMBER) || 'null', p = u.f('PROP');
    return CP_PATH[p] ? [cp + CP_PATH[p], JO.MEMBER] : call(p + '(' + cp + ')');
  }, (b, g, u) => {
    const cp = g.valueToCode(b, 'CP', PO.MEMBER) || 'None', p = u.f('PROP');
    return CP_PATH[p] ? [cp + CP_PATH[p], PO.MEMBER] : pcall(p + '(' + cp + ')');
  });
  both('kibo_cp_info', (b, g, u) => ['api.checkpoint_at(' + u.v('N', '1') + ')' + CP_PATH[u.f('PROP')], JO.MEMBER],
    (b, g, u) => ['api.get_checkpoints()[int(' + u.v('N', '1') + ') - 1]' + CP_PATH[u.f('PROP')], PO.MEMBER]);
  // 拆開的三張清單（順序都一樣）
  for (const [t, p] of [['kibo_list_ids', 'id'], ['kibo_list_positions', 'position'], ['kibo_list_quats', 'quaternion']])
    both(t, () => call('api.get_checkpoints().map((c) => c' + CP_PATH[p] + ')'), () => ['[c' + CP_PATH[p] + ' for c in api.get_checkpoints()]', PO.ATOMIC]);
  both('kibo_id_info', (b, g, u) => ['api.checkpoint_by_id(' + u.v('ID', '0') + ')' + CP_PATH[u.f('PROP')], JO.MEMBER],
    (b, g, u) => ['api.find_checkpoint(' + u.v('ID', '0') + ')' + CP_PATH[u.f('PROP')], PO.MEMBER]);
  // ---------------- Python 基本功能 ----------------
  const pm = (b, g, name, d) => (g.valueToCode(b, name, PO.MEMBER) || d).replace(/^\d+$/, '($&)');       // 後面要接 [ ] 或 .方法
  const pIdx = (n) => (/^\d+$/.test(n) && +n > 0 ? String(+n - 1) : 'int(' + n + ') - 1'); // 第 n 項 → Python 從 0 開始
  const jfn = (name, args) => (b, g, u) => call('api.' + name + '(' + args.map(([a, d]) => u.v(a, d)).join(', ') + ')');
  const L = ['LIST', '[]'];
  both('kibo_in', jfn('contains', [['X'], ['C', '[]']]), (b, g) => [(g.valueToCode(b, 'X', PO.RELATIONAL) || 'None') + ' in ' + (g.valueToCode(b, 'C', PO.RELATIONAL) || '[]'), PO.RELATIONAL]);
  both('kibo_idiv', jfn('idiv', [['A', '0'], ['B', '1']]), (b, g) => ['int(' + (g.valueToCode(b, 'A', PO.MULTIPLICATIVE) || '0') + ' // ' + (g.valueToCode(b, 'B', PO.UNARY_SIGN) || '1') + ')', PO.FUNCTION_CALL]);
  both('kibo_round_n', jfn('round', [['X', '0'], ['N', '0']]), (b, g, u) => pcall('round(' + u.v('X', '0') + ', int(' + u.v('N', '0') + '))'));
  both('kibo_minmax', (b, g, u) => call("api.minmax('" + u.f('OP') + "', " + u.v('A', '0') + ', ' + u.v('B', '0') + ')'), (b, g, u) => pcall(u.f('OP') + '(' + u.v('A', '0') + ', ' + u.v('B', '0') + ')'));
  both('kibo_cast', (b, g, u) => call('api.to_' + u.f('T') + '(' + u.v('X', '0') + ')'), (b, g, u) => pcall(u.f('T') + '(' + u.v('X', '0') + ')'));
  both('kibo_range', jfn('range', [['A', '1'], ['B', '0']]), (b, g, u) => {
    const e = u.v('B', '0'); return pcall('list(range(int(' + u.v('A', '1') + '), ' + (/^\d+$/.test(e) ? String(+e + 1) : 'int(' + e + ') + 1') + '))');
  });
  both('kibo_append', (b, g, u) => (g.valueToCode(b, 'LIST', JO.MEMBER) || '[]') + '.push(' + u.v('X') + ');\n', (b, g, u) => pm(b, g, 'LIST', '[]') + '.append(' + u.v('X') + ')\n');
  both('kibo_remove', (b, g, u) => 'api.remove_value(' + u.v('LIST', '[]') + ', ' + u.v('X') + ');\n', (b, g, u) => pm(b, g, 'LIST', '[]') + '.remove(' + u.v('X') + ')\n');
  both('kibo_slice', jfn('slice', [L, ['A', '1'], ['B', '1']]), (b, g, u) => [pm(b, g, 'LIST', '[]') + '[' + pIdx(u.v('A', '1')) + ':int(' + u.v('B', '1') + ')]', PO.MEMBER]);
  both('kibo_list_stat', (b, g, u) => call('api.list_' + u.f('OP') + '(' + u.v('LIST', '[]') + ')'), (b, g, u) => pcall(u.f('OP') + '(' + u.v('LIST', '[]') + ')'));
  both('kibo_list_copy', (b, g, u) => call((g.valueToCode(b, 'LIST', JO.MEMBER) || '[]') + '.slice()'), (b, g, u) => pcall('list(' + u.v('LIST', '[]') + ')'));
  both('kibo_dict_new', () => ['new Map()', JO.NEW], () => ['{}', PO.ATOMIC]);
  both('kibo_dict_set', (b, g, u) => 'api.dict_set(' + u.v('D') + ', ' + u.v('K') + ', ' + u.v('X') + ');\n', (b, g, u) => pm(b, g, 'D', '{}') + '[' + u.v('K') + '] = ' + u.v('X') + '\n');
  both('kibo_dict_get', jfn('dict_get', [['D'], ['K']]), (b, g, u) => [pm(b, g, 'D', '{}') + '[' + u.v('K') + ']', PO.MEMBER]);
  both('kibo_dict_del', (b, g, u) => 'api.dict_del(' + u.v('D') + ', ' + u.v('K') + ');\n', (b, g, u) => 'del ' + pm(b, g, 'D', '{}') + '[' + u.v('K') + ']\n');
  both('kibo_dict_list', (b, g, u) => call('api.dict_' + u.f('OP') + '(' + u.v('D') + ')'), (b, g, u) => pcall('list(' + pm(b, g, 'D', '{}') + '.' + u.f('OP') + '())'));
  both('kibo_try', (b, g, u) => 'try {\n' + u.s('DO') + '} catch (__e) {\n' + g.INDENT + 'if (__e && __e.stopRun) throw __e;\n' + u.s('ERR') + '}\n',
    (b, g, u) => 'try:\n' + (u.s('DO') || g.PASS) + 'except Exception:\n' + (u.s('ERR') || g.PASS));

  // 內建積木的 JS 版改成和 Python 一樣的結果（除以 0 會出錯、負數取餘數、清單比內容、True／False 的寫法…）
  const over = (type, f) => { const orig = JS.forBlock[type]; JS.forBlock[type] = function (b, g) { const r = f(b, g, mk(b, g, 'js')); return r === undefined ? orig.call(this, b, g) : r; }; };
  over('logic_compare', (b, g, u) => { const op = u.f('OP'); if (op === 'EQ' || op === 'NEQ') return op === 'EQ' ? call('api.eq(' + u.v('A', '0') + ', ' + u.v('B', '0') + ')') : ['!api.eq(' + u.v('A', '0') + ', ' + u.v('B', '0') + ')', JO.LOGICAL_NOT]; return call('api.cmp(' + u.v('A', '0') + ", '" + op + "', " + u.v('B', '0') + ')'); });
  over('math_arithmetic', (b, g, u) => (u.f('OP') === 'DIVIDE' || u.f('OP') === 'POWER' ? call('api.' + (u.f('OP') === 'POWER' ? 'pow' : 'div') + '(' + u.v('A', '0') + ', ' + u.v('B', '0') + ')') : undefined));
  over('math_modulo', (b, g, u) => call('api.mod(' + u.v('DIVIDEND', '0') + ', ' + u.v('DIVISOR', '0') + ')'));
  over('math_round', (b, g, u) => (u.f('OP') === 'ROUND' ? call('api.round(' + u.v('NUM', '0') + ', 0)') : undefined));
  over('math_single', (b, g, u) => { const m = { ROOT: 'sqrt', LN: 'ln', LOG10: 'log10', EXP: 'exp', POW10: 'pow10' }[u.f('OP')]; return m ? call('api.' + m + '(' + u.v('NUM', '0') + ')') : undefined; });
  over('math_trig', (b, g, u) => (/^A(SIN|COS)$/.test(u.f('OP')) ? call('api.' + u.f('OP').toLowerCase() + '(' + u.v('NUM', '0') + ')') : undefined));
  over('math_random_int', jfn('random_int', [['FROM', '0'], ['TO', '0']]));
  over('math_change', (b, g, u) => { const n = g.getVariableName(u.f('VAR')); return n + ' = api.change(' + n + ', ' + u.v('DELTA', '0') + ', ' + JSON.stringify(b.getField('VAR').getText()) + ');\n'; });
  over('text_append', (b, g, u) => { const n = g.getVariableName(u.f('VAR')); return n + ' = api.join_text([' + n + ', ' + u.v('TEXT', "''") + ']);\n'; });
  over('text_changeCase', (b, g, u) => call('api.text_case(' + u.v('TEXT', "''") + ", '" + u.f('CASE') + "')"));
  over('text_replace', (b, g, u) => call('api.replace(' + u.v('TEXT', "''") + ', ' + u.v('FROM', "''") + ', ' + u.v('TO', "''") + ')'));
  over('lists_split', (b, g, u) => (u.f('MODE') === 'SPLIT' ? call('api.split(' + u.v('INPUT', "''") + ', ' + u.v('DELIM', 'undefined') + ')') : call('api.join_list(' + u.v('INPUT', '[]') + ', ' + u.v('DELIM', "''") + ')')));
  over('lists_sort', (b, g, u) => call('api.sort(' + u.v('LIST', '[]') + ", '" + u.f('TYPE') + "', " + (u.f('DIRECTION') === '1' ? 1 : -1) + ')'));
  { const orig = PY.forBlock.lists_split; // 清單裡有數字也能接成文字
    PY.forBlock.lists_split = function (b, g) { const u = mk(b, g, 'py'); return u.f('MODE') === 'JOIN' ? [(g.valueToCode(b, 'DELIM', PO.MEMBER) || "''") + '.join(map(str, ' + u.v('INPUT', '[]') + '))', PO.FUNCTION_CALL] : orig.call(this, b, g); }; }
  // 這塊算出來一定是 True／False 嗎？（「而且／或」裡面放了變數、清單就不一定）
  const isBool = (c) => { if (!c) return true; const k = c.outputConnection.getCheck(); return !!k && k.includes('Boolean') && (c.type !== 'logic_operation' || (isBool(c.getInputTargetBlock('A')) && isBool(c.getInputTargetBlock('B')))); };
  // 而且／或：空的清單、空的字典也算「不成立」，結果和 Python 一樣
  over('logic_operation', (b, g, u) => {
    if (isBool(b.getInputTargetBlock('A')) && isBool(b.getInputTargetBlock('B'))) return undefined;
    const d = u.f('OP') === 'AND' && (b.getInputTargetBlock('A') || b.getInputTargetBlock('B')) ? 'true' : 'false', a = u.v('A', d), c = u.v('B', d);
    return ['(api.push(' + a + ') ? ' + (u.f('OP') === 'AND' ? '(api.pop(), ' + c + ') : api.pop()' : 'api.pop() : (api.pop(), ' + c + ')') + ')', JO.ATOMIC];
  });
  over('text_join', (b, g, u) => { const p = []; for (let i = 0; b.getInput('ADD' + i); i++) p.push(u.v('ADD' + i, "''")); return call('api.join_text([' + p.join(', ') + '])'); });
  over('lists_indexOf', (b, g, u) => call('api.' + (u.f('END') === 'FIRST' ? 'index_of(' : 'last_index_of(') + u.v('VALUE', '[]') + ', ' + u.v('FIND', '[]') + ')'));
  over('lists_getIndex', (b, g, u) => {
    const m = u.f('MODE'), w = u.f('WHERE'), l = () => u.v('VALUE', '[]');
    if (w === 'RANDOM') return undefined;
    const n = w === 'FIRST' ? '1' : w === 'LAST' ? '-1' : w === 'FROM_END' ? '-(' + u.v('AT', '1') + ')' : u.v('AT', '1');
    if (m === 'GET') return call('api.' + (w === 'FROM_START' || w === 'FIRST' ? 'list_at' : 'list_end') + '(' + l() + ', ' + n + ')');
    const c = 'api.list_pop(' + l() + ', ' + n + ', ' + (w === 'LAST' || w === 'FROM_END') + ')';
    return m === 'REMOVE' ? c + ';\n' : call(c);
  });
  over('lists_setIndex', (b, g, u) => {
    const w = u.f('WHERE'), ins = u.f('MODE') === 'INSERT', end = w === 'LAST' || w === 'FROM_END'; if (w === 'RANDOM') return undefined;
    if (ins && w === 'LAST') return 'api.list_insert(' + u.v('LIST', '[]') + ', 1e15, ' + u.v('TO') + ');\n';
    const n = w === 'FIRST' ? '1' : w === 'LAST' ? '-1' : (w === 'FROM_END' && !ins ? '-(' : '(') + u.v('AT', '1') + ')';
    return 'api.' + (ins ? 'list_insert(' : 'list_set(') + u.v('LIST', '[]') + ', ' + n + ', ' + u.v('TO') + ', ' + end + ');\n';
  });
  // 「每個控制週期 重複執行」裡的 continue 也要先等一個週期，不然會空轉
  const LOOPS = Blockly.libraryBlocks ? Blockly.libraryBlocks.loops.loopTypes : new Set(['controls_repeat', 'controls_repeat_ext', 'controls_forEach', 'controls_for', 'controls_whileUntil']);
  for (const t of ['kibo_loop_until', 'kibo_forever']) LOOPS.add(t);
  for (const [G, code] of [[JS, 'await api.rate_sleep();\n'], [PY, 'api.rate_sleep()\n']]) {
    const orig = G.forBlock.controls_flow_statements;
    G.forBlock.controls_flow_statements = function (b, g) {
      let p = b.getSurroundParent(); while (p && !LOOPS.has(p.type)) p = p.getSurroundParent();
      if (!p) return ''; // 放在重複迴圈外面：積木會變灰、有驚嘆號，直接略過（不然整個程式都不能跑）
      return (b.getFieldValue('FLOW') === 'CONTINUE' && /^kibo_/.test(p.type) ? code : '') + orig.call(this, b, g);
    };
  }
  both('kibo_list_at', (b, g, u) => call('api.list_at(' + u.v('LIST') + ', ' + u.v('N', '1') + ')'), (b, g, u) => {
    const n = u.v('N', '1'), i = /^\d+$/.test(n) && +n > 0 ? String(+n - 1) : 'int(' + n + ') - 1';
    return [(g.valueToCode(b, 'LIST', PO.MEMBER) || '[]') + '[' + i + ']', PO.MEMBER];
  });
  // 兩點之間的距離／時間：可以填 ID（數字）或座標
  const pyLeg = (g) => {
    const P = g.provideFunction_('point_of', ['def ' + g.FUNCTION_NAME_PLACEHOLDER_ + '(p):', "    return api.find_checkpoint(p)['position'] if isinstance(p, (int, float, str)) else p['position'] if isinstance(p, dict) else p"]);
    const D = g.provideFunction_('leg_distance', ['def ' + g.FUNCTION_NAME_PLACEHOLDER_ + '(a, b):', '    return v_dist(' + P + '(a), ' + P + '(b))']);
    // 內建控制器的飛行時間（速度規劃照官方 ctl_only：加速 → 最快 0.2 m/s → 減速，停好再轉，維持 3 秒才算到）
    const C = () => {
      g.definitions_.import_math = 'import math';
      return g.provideFunction_('ctl_time', ['def ' + g.FUNCTION_NAME_PLACEHOLDER_ + '(a, b):',
        '    W = [[0,0,0,0,0,1],[0,1,0,1,0,0],[0,1,1,0,1,0],[0,0,1,1,1,1],[1,0,1,1,0,0],[1,0,0,0,1,0],[1,1,0,1,1,1],[1,1,1,0,0,1]]',
        '    G = [0.3315, 0.6027, 0.4911, 19.8198, 13.1935, 7.3257]',
        '    def power(u, k):  # 這個方向最多能出多少力（k=0）或扭力（k=3）',
        '        f = [sum(abs(u[i]) * G[i + k] for i in range(3) if (u[i] > 0) == (r[i + k] == 1)) for r in W]',
        '        return 0.4 * 0.06 / (max(f) - min(f))',
        '    def total(r, v, a):  # 加速 → 等速 → 減速，總共幾秒',
        '        return v / a + r / v if r > v * v / a else 2 * math.sqrt(r / a)',
        '    def tail(r, v, a, e):  # 最後剩下 e 的時候，還要幾秒才停',
        '        vm = min(v, math.sqrt(r * a)); s = vm * vm / a / 2',
        '        if r <= e: return total(r, v, a)',
        '        if e <= s: return math.sqrt(2 * e / a)',
        '        if e <= r - s: return vm / a + (e - s) / vm',
        '        return total(r, v, a) - math.sqrt(2 * (r - e) / a)',
        '    def pose(p):',
        "        return list(api.find_checkpoint(p)['attitude']['quaternion']) if isinstance(p, (int, float, str)) else list(p['attitude']['quaternion']) if isinstance(p, dict) else None",
        '    pa, pb = ' + P + '(a), ' + P + '(b)',
        '    qa = pose(a) or list(api.orientation()); qb = pose(b) or qa',
        '    e = [pb[i] - pa[i] for i in range(3)]; d = math.sqrt(sum(x * x for x in e))',
        '    acc = power(world_to_body([x / d for x in e] if d > 1e-9 else [1, 0, 0], qa), 0) / 3.216',
        '    q = q_mul(q_inv(qa), qb); sn = math.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2); sg = -1 if q[3] < 0 else 1',
        '    th = 2 * math.atan2(sn, abs(q[3]))',
        '    ar = power([x * sg / sn for x in q[:3]] if sn > 1e-9 else [1, 0, 0], 3) / 0.0136',
        '    V, R = 0.2, 0.436332312998582',
        '    tx, tr = total(d, V, acc), total(th, R, ar)',
        '    near = tx - tail(d, V, acc, 0.1) if th < 0.5 else tx + tr - tail(th, R, ar, 0.5)',
        '    return max(tx + tr, near + 3)']);
    };
    const Q = () => {
      g.definitions_.import_math = 'import math';
      return g.provideFunction_('pd_time', ['def ' + g.FUNCTION_NAME_PLACEHOLDER_ + '(a, b):',
        '    # PD 飛行大約要幾秒：加速和煞車 + 轉彎（邊飛邊轉，只多一點點）',
        "    pose = lambda p: api.find_checkpoint(p)['attitude']['quaternion'] if isinstance(p, (int, float, str)) else p['attitude']['quaternion'] if isinstance(p, dict) else None",
        '    qa = pose(a) or api.orientation()',
        '    turn = v_len(q_error_vec(qa, pose(b) or qa))',
        '    return max(16.8 * math.sqrt(' + D + '(a, b)) + 0.25 * turn - 1.9, 5 * math.sqrt(turn), 0)']);
    };
    return { D, C, Q, T: () => g.provideFunction_('leg_time', ['def ' + g.FUNCTION_NAME_PLACEHOLDER_ + '(a, b):', '    return 2 * math.sqrt(' + D + '(a, b) / 0.012) + 3']) };
  };
  both('kibo_leg_dist', (b, g, u) => call('api.' + ({ time: 'leg_time_ctl(', pd: 'leg_time_pd(' }[u.f('OP')] || 'leg_distance(') + u.v('A') + ', ' + u.v('B') + ')'),
    (b, g, u) => { const L = pyLeg(g); return pcall((u.f('OP') === 'time' ? L.C() : u.f('OP') === 'pd' ? L.Q() : L.D) + '(' + u.v('A') + ', ' + u.v('B') + ')'); });
  both('kibo_leg_time', (b, g, u) => call('api.leg_time(' + u.v('A') + ', ' + u.v('B') + ')'), (b, g, u) => {
    g.definitions_.import_math = 'import math'; return pcall(pyLeg(g).T() + '(' + u.v('A') + ', ' + u.v('B') + ')');
  });
  both('kibo_is_goal', (b, g) => [(g.valueToCode(b, 'CP', JO.MEMBER) || 'null') + "['checkpoint_id'] === api.goal_id()", JO.EQUALITY],
    (b, g) => [(g.valueToCode(b, 'CP', PO.MEMBER) || 'None') + "['checkpoint_id'] == api.goal_id()", PO.RELATIONAL]);
  both('kibo_sort_route', (b, g, u) => call("api.sort_route(" + u.v('LIST', '[]') + ", '" + u.f('MODE') + "')"),
    (b, g, u) => pcall("api.sort_route(" + u.v('LIST', '[]') + ", '" + u.f('MODE') + "')"));
  // 沒有 WAIT 選項（新版）就一定等回覆；舊專案選了「背景送出」仍照舊
  const notifyWait = (b) => !(b.getField('WAIT') && b.getFieldValue('WAIT') === 'async');
  both('kibo_notify_cp', (b, g, u) => 'await api.notify_checkpoint(' + u.v('ID', '0') + ', ' + notifyWait(b) + ');\n',
    (b, g, u) => 'api.notify_checkpoint(' + u.v('ID', '0') + ', wait=' + (notifyWait(b) ? 'True' : 'False') + ')\n');
  both('kibo_notify_cp_ok', (b, g, u) => [A('api.notify_checkpoint(' + u.v('ID', '0') + ', true)'), JO.ATOMIC],
    (b, g, u) => pcall('api.notify_checkpoint(' + u.v('ID', '0') + ', wait=True)'));
  both('kibo_reply_received', () => call('api.reply_received()'), () => pcall('api.reply_received()'));
  both('kibo_last_result', (b, g, u) => call(u.f('WHAT') === 'success' ? 'api.last_result_success()' : 'api.last_result_message()'),
    (b, g, u) => pcall(u.f('WHAT') === 'success' ? 'api.last_result_success()' : 'api.last_result_message()'));

  // ---------------- 感測 ----------------
  const simple = { kibo_nav_ready: 'nav_ready', kibo_position: 'position', kibo_orientation: 'orientation', kibo_velocity: 'velocity',
    kibo_speed: 'speed', kibo_angvel: 'angular_velocity', kibo_ang_speed: 'angular_speed', kibo_mission_time: 'mission_time',
    kibo_ros_time: 'ros_time', kibo_is_shutdown: 'is_shutdown', kibo_last_move_ok: 'last_move_ok' };
  for (const [t, fn] of Object.entries(simple)) both(t, () => call('api.' + fn + '()'), () => pcall('api.' + fn + '()'));
  both('kibo_position_axis', (b, g, u) => ['api.position()[' + u.f('AXIS') + ']', JO.MEMBER], (b, g, u) => ['api.position()[' + u.f('AXIS') + ']', PO.MEMBER]);

  // ---------------- 動作 ----------------
  both('kibo_send_wrench', (b, g, u) => 'api.send_wrench(' + u.v('F', '[0, 0, 0]') + ', ' + u.v('T', '[0, 0, 0]') + ');\n',
    (b, g, u) => 'api.send_wrench(' + u.v('F', '[0, 0, 0]') + ', ' + u.v('T', '[0, 0, 0]') + ')\n');
  both('kibo_send_wrench_xyz', (b, g, u) => 'api.send_wrench([' + ['FX', 'FY', 'FZ'].map((n) => u.v(n, '0')).join(', ') + '], [' + ['TX', 'TY', 'TZ'].map((n) => u.v(n, '0')).join(', ') + ']);\n',
    (b, g, u) => 'api.send_wrench([' + ['FX', 'FY', 'FZ'].map((n) => u.v(n, '0')).join(', ') + '], [' + ['TX', 'TY', 'TZ'].map((n) => u.v(n, '0')).join(', ') + '])\n');
  both('kibo_pd_fly', (b, g, u) => 'await api.pd_fly(' + u.v('ID', '0') + ', ' + u.v('KP', '1') + ', ' + u.v('KD', '4.5') + ');\n', (b, g, u) => {
    g.definitions_.import_math = 'import math';
    const F = g.provideFunction_('pd_fly', ['def ' + g.FUNCTION_NAME_PLACEHOLDER_ + '(cp_id, kp, kd):',
      '    # 力 = KP * 位置誤差 - KD * 速度，加上自動煞車，邊飛邊轉，停穩才結束',
      '    cp = api.find_checkpoint(cp_id)',
      "    goal, tq = cp['position'], cp['attitude']['quaternion']",
      '    t0 = api.ros_time()',
      '    while api.ros_time() - t0 < 120 and not api.is_shutdown():',
      '        q, vel, om = api.orientation(), api.velocity(), api.angular_velocity()',
      '        e = v_sub(goal, api.position()); d = v_len(e)',
      '        if d < 0.05 and v_len(vel) < 0.015 and api.judge_centering(cp) < 8 and api.judge_roll(cp) < 8:',
      '            api.stop_wrench()',
      '            return True',
      '        u = v_scale(e, 1.0 / d) if d > 1e-6 else [0, 0, 0]',
      '        along = v_dot(vel, u); side = v_sub(vel, v_scale(u, along))',
      '        cap = min(0.25, math.sqrt(2 * 0.01 * d), 0.35 * d + 0.005)  # 煞得住的最快速度',
      '        push = min(kp * d - kd * along, 20 * (cap - along))',
      '        f = v_clamp_len(v_sub(v_scale(u, push), v_scale(side, max(kd, 8))), 0.45)',
      '        r = q_error_vec(q, tq); th = v_len(r)',
      '        spin = min(math.sqrt(0.15 * th), 1.2 * th) / th if th > 1e-6 else 0',
      '        api.send_wrench(world_to_body(f, q), v_clamp_len(v_scale(v_sub(v_scale(r, spin), om), 0.04), 0.015))',
      '        api.rate_sleep()',
      '    api.stop_wrench()',
      '    return False']);
    return F + '(' + u.v('ID', '0') + ', ' + u.v('KP', '1') + ', ' + u.v('KD', '4.5') + ')\n';
  });
  both('kibo_stop_wrench', () => 'api.stop_wrench();\n', () => 'api.stop_wrench()\n');
  both('kibo_move_to', (b, g, u) => 'await api.move_to(' + u.v('POS', 'api.position()') + ', ' + u.v('Q', 'api.orientation()') + ', ' + (b.getInput('TIMEOUT') ? u.v('TIMEOUT', '300') : '300') + ');\n',
    (b, g, u) => 'api.move_to(' + u.v('POS', 'api.position()') + ', ' + u.v('Q', 'api.orientation()') + ', ' + (b.getInput('TIMEOUT') ? u.v('TIMEOUT', '300') : '300') + ')\n');
  both('kibo_move_to_id', (b, g, u) => 'await api.move_to_cp(api.checkpoint_by_id(' + u.v('ID', '0') + '), 300);\n',
    (b, g, u) => '(lambda c: api.move_to(c[\'position\'], c[\'attitude\'][\'quaternion\'], 300))(api.find_checkpoint(' + u.v('ID', '0') + '))\n');
  both('kibo_move_to_cp', (b, g, u) => 'await api.move_to_cp(' + u.v('CP', 'null') + ', 300);\n',
    (b, g, u) => '(lambda c: api.move_to(c[\'position\'], c[\'attitude\'][\'quaternion\'], 300))(' + u.v('CP', 'None') + ')\n');
  both('kibo_stop_moving', () => 'await api.stop_moving();\n', () => 'api.stop_moving()\n');
  both('kibo_rate_sleep', () => 'await api.rate_sleep();\n', () => 'api.rate_sleep()\n');
  both('kibo_wait', (b, g, u) => 'await api.wait(' + u.v('SEC', '0') + ');\n', (b, g, u) => 'api.wait(' + u.v('SEC', '0') + ')\n');

  // ---------------- 控制 ----------------
  both('kibo_forever', (b, g, u) => 'while (!api.is_shutdown()) {\n' + u.s('DO') + g.INDENT + 'await api.rate_sleep();\n}\n',
    (b, g, u) => 'while not api.is_shutdown():\n' + u.s('DO') + g.INDENT + 'api.rate_sleep()\n');
  both('kibo_loop_until', (b, g) => {
    const c = g.valueToCode(b, 'COND', JO.LOGICAL_NOT) || 'false';
    return 'while (!' + c + ' && !api.is_shutdown()) {\n' + g.statementToCode(b, 'DO') + g.INDENT + 'await api.rate_sleep();\n}\n';
  }, (b, g) => {
    const c = g.valueToCode(b, 'COND', PO.LOGICAL_NOT) || 'False';
    return 'while not ' + c + ' and not api.is_shutdown():\n' + (g.statementToCode(b, 'DO') || '') + g.INDENT + 'api.rate_sleep()\n';
  });
  both('kibo_wait_until', (b, g) => 'while (!' + (g.valueToCode(b, 'COND', JO.LOGICAL_NOT) || 'false') + ' && !api.is_shutdown()) {\n' + g.INDENT + 'await api.rate_sleep();\n}\n',
    (b, g) => 'while not ' + (g.valueToCode(b, 'COND', PO.LOGICAL_NOT) || 'False') + ' and not api.is_shutdown():\n' + g.INDENT + 'api.rate_sleep()\n');

  // ---------------- 運算 ----------------
  both('kibo_square', (b, g, u) => call('api.pow(' + u.v('X', '0') + ', 2)'), (b, g, u) => pcall('pow(' + u.v('X', '0') + ', 2)'));
  both('kibo_add3', (b, g) => ['(' + ['A', 'B', 'C'].map((n) => g.valueToCode(b, n, JO.ADDITION) || '0').join(' + ') + ')', JO.ATOMIC],
    (b, g) => ['(' + ['A', 'B', 'C'].map((n) => g.valueToCode(b, n, PO.ADDITIVE) || '0').join(' + ') + ')', PO.ATOMIC]);

  // ---------------- 向量／姿態（兩種語言函式同名） ----------------
  const fn = (type, name, args) => both(type, (b, g, u) => call(name + '(' + args.map((a) => u.v(a, '[0, 0, 0]')).join(', ') + ')'),
    (b, g, u) => pcall(name + '(' + args.map((a) => u.v(a, '[0, 0, 0]')).join(', ') + ')'));
  both('kibo_vec', (b, g, u) => ['[' + ['X', 'Y', 'Z'].map((n) => u.v(n, '0')).join(', ') + ']', JO.ATOMIC],
    (b, g, u) => ['[' + ['X', 'Y', 'Z'].map((n) => u.v(n, '0')).join(', ') + ']', PO.ATOMIC]);
  both('kibo_vec_get', (b, g, u) => [(g.valueToCode(b, 'V', JO.MEMBER) || '[0, 0, 0]') + '[' + u.f('AXIS') + ']', JO.MEMBER],
    (b, g, u) => [(g.valueToCode(b, 'V', PO.MEMBER) || '[0, 0, 0]') + '[' + u.f('AXIS') + ']', PO.MEMBER]);
  both('kibo_vec_arith', (b, g, u) => call((u.f('OP') === 'add' ? 'v_add' : 'v_sub') + '(' + u.v('A', '[0, 0, 0]') + ', ' + u.v('B', '[0, 0, 0]') + ')'),
    (b, g, u) => pcall((u.f('OP') === 'add' ? 'v_add' : 'v_sub') + '(' + u.v('A', '[0, 0, 0]') + ', ' + u.v('B', '[0, 0, 0]') + ')'));
  both('kibo_vec_scale', (b, g, u) => call('v_scale(' + u.v('V', '[0, 0, 0]') + ', ' + u.v('S', '1') + ')'),
    (b, g, u) => pcall('v_scale(' + u.v('V', '[0, 0, 0]') + ', ' + u.v('S', '1') + ')'));
  fn('kibo_vec_dot', 'v_dot', ['A', 'B']);
  fn('kibo_vec_cross', 'v_cross', ['A', 'B']);
  fn('kibo_vec_len', 'v_len', ['V']);
  fn('kibo_vec_norm', 'v_norm', ['V']);
  fn('kibo_vec_dist', 'v_dist', ['A', 'B']);
  both('kibo_vec_clamp', (b, g, u) => call('v_clamp_len(' + u.v('V', '[0, 0, 0]') + ', ' + u.v('MAX', '1') + ')'),
    (b, g, u) => pcall('v_clamp_len(' + u.v('V', '[0, 0, 0]') + ', ' + u.v('MAX', '1') + ')'));
  both('kibo_world_to_body', (b, g, u) => call('world_to_body(' + u.v('V', '[0, 0, 0]') + ', ' + u.v('Q', 'api.orientation()') + ')'),
    (b, g, u) => pcall('world_to_body(' + u.v('V', '[0, 0, 0]') + ', ' + u.v('Q', 'api.orientation()') + ')'));
  both('kibo_body_to_world', (b, g, u) => call('body_to_world(' + u.v('V', '[0, 0, 0]') + ', ' + u.v('Q', 'api.orientation()') + ')'),
    (b, g, u) => pcall('body_to_world(' + u.v('V', '[0, 0, 0]') + ', ' + u.v('Q', 'api.orientation()') + ')'));
  both('kibo_quat', (b, g, u) => ['[' + ['X', 'Y', 'Z', 'W'].map((n) => u.v(n, '0')).join(', ') + ']', JO.ATOMIC],
    (b, g, u) => ['[' + ['X', 'Y', 'Z', 'W'].map((n) => u.v(n, '0')).join(', ') + ']', PO.ATOMIC]);
  both('kibo_quat_get', (b, g, u) => [(g.valueToCode(b, 'Q', JO.MEMBER) || '[0, 0, 0, 1]') + '[' + u.f('C') + ']', JO.MEMBER],
    (b, g, u) => [(g.valueToCode(b, 'Q', PO.MEMBER) || '[0, 0, 0, 1]') + '[' + u.f('C') + ']', PO.MEMBER]);
  const qd = '[0, 0, 0, 1]';
  const qfn = (type, name, args) => both(type, (b, g, u) => call(name + '(' + args.map(([a, d]) => u.v(a, d)).join(', ') + ')'),
    (b, g, u) => pcall(name + '(' + args.map(([a, d]) => u.v(a, d)).join(', ') + ')'));
  qfn('kibo_quat_mul', 'q_mul', [['A', qd], ['B', qd]]);
  qfn('kibo_quat_inv', 'q_inv', [['Q', qd]]);
  qfn('kibo_quat_angle', 'q_angle_deg', [['A', qd], ['B', qd]]);
  qfn('kibo_quat_error', 'q_error_vec', [['CUR', 'api.orientation()'], ['TGT', qd]]);
  qfn('kibo_quat_axis_angle', 'q_from_axis_angle', [['AXIS', '[0, 0, 1]'], ['DEG', '0']]);
  qfn('kibo_quat_slerp', 'q_slerp', [['A', qd], ['B', qd], ['T', '0.5']]);
  qfn('kibo_camera_dir', 'camera_dir', [['Q', 'api.orientation()']]);
  qfn('kibo_look_at', 'q_look_at', [['POS', 'api.position()'], ['TARGET', '[0, 0, 0]'], ['REF', 'api.orientation()']]);

  // ---------------- 評分 ----------------
  for (const [t, m] of [['kibo_judge_dist', 'judge_distance'], ['kibo_judge_center', 'judge_centering'], ['kibo_judge_roll', 'judge_roll'], ['kibo_judge_level', 'judge_level']])
    both(t, (b, g, u) => call('api.' + m + '(' + u.v('CP') + ')'), (b, g, u) => pcall('api.' + m + '(' + u.v('CP') + ')'));

  // ---------------- 記錄 ----------------
  both('kibo_log', (b, g, u) => "api.log('" + (u.f('LEVEL') || 'info') + "', " + u.v('MSG', "''") + ');\n', (b, g, u) => {
    const fnm = { info: 'rospy.loginfo', warn: 'rospy.logwarn', err: 'rospy.logerr' }[u.f('LEVEL') || 'info'];
    return fnm + "('%s', " + u.v('MSG', "''") + ')\n';
  });

  // ---------------- 自訂函式：JS 版要變成 async，呼叫時 await ----------------
  for (const t of ['procedures_defreturn', 'procedures_defnoreturn']) {
    const orig = JS.forBlock[t];
    JS.forBlock[t] = function (b, g) {
      const r = orig.call(this, b, g);
      const name = g.getProcedureName(b.getFieldValue('NAME'));
      const key = '%' + name;
      if (g.definitions_[key]) g.definitions_[key] = g.definitions_[key].replace(/(^|\n)function ([^\n]*)\n([\s\S]*)\n\}/, '$1async function $2\n  api.enter();\n  try {\n$3\n  } finally { api.leave(); }\n}');
      return r;
    };
  }
  const callFn = JS.forBlock['procedures_callreturn'];
  const origCall = function (b, g) { const n = b.getFieldValue('NAME'); return Blockly.Procedures.getDefinition(n, b.workspace) ? callFn.call(this, b, g) : ['api.no_function(' + JSON.stringify(n) + ')', JO.FUNCTION_CALL]; };
  JS.forBlock['procedures_callreturn'] = function (b, g) { const [c] = origCall.call(this, b, g); return ['(await ' + c + ')', JO.ATOMIC]; };
  JS.forBlock['procedures_callnoreturn'] = function (b, g) { const [c] = origCall.call(this, b, g); return 'await ' + c + ';\n'; };

  // 用 i 數數、走訪清單：迴圈裡面改了變數或清單，結果也要和 Python 一樣
  const loop = (b, g, iter) => {
    const x = g.nameDB_.getDistinctName('x_', Blockly.Names.NameType.VARIABLE);
    const body = g.addLoopTrap(g.statementToCode(b, 'DO'), b);
    return 'for (const ' + x + ' of ' + iter + ') {\n' + g.INDENT + g.getVariableName(b.getFieldValue('VAR')) + ' = ' + x + ';\n' + body + '}\n';
  };
  JS.forBlock.controls_for = function (b, g) {
    const n = (k) => g.valueToCode(b, k, JO.NONE) || '0';
    return loop(b, g, 'api.count(' + n('FROM') + ', ' + n('TO') + ', ' + (g.valueToCode(b, 'BY', JO.NONE) || '1') + ')');
  };
  JS.forBlock.controls_forEach = function (b, g) { return loop(b, g, g.valueToCode(b, 'LIST', JO.NONE) || '[]'); };

  JS.forBlock.controls_repeat_ext = function (b, g) { // 次數有小數時只取整數部分（Python 的 int()）
    const x = g.nameDB_.getDistinctName('n_', Blockly.Names.NameType.VARIABLE);
    return 'for (let ' + x + ' = api.times(' + (g.valueToCode(b, 'TIMES', JO.NONE) || '0') + '); ' + x + ' > 0; ' + x + '--) {\n' + g.addLoopTrap(g.statementToCode(b, 'DO'), b) + '}\n';
  };

  // 迴圈保護：JS 每圈讓出一次（像 Scratch），避免無窮迴圈卡死瀏覽器；也用來逐塊高亮
  PY.INDENT = '    ';
  JS.INFINITE_LOOP_TRAP = 'await __yield(%1);\n';
  JS.STATEMENT_PREFIX = '__hl(%1);\n';
  JS.addReservedWords('__yield,__hl,__at,__back,user_main');

  // 填錯格時要說清楚（例如「有幾項」放了數字），不能默默算錯。Python 遇到這些情況也會出錯。
  // 只包住變數或算出來的東西，直接寫的數字不用檢查。
  const CHECK = {
    need_list: { lists_getIndex: ['VALUE', '取第幾項'], lists_setIndex: ['LIST', '改清單'], lists_sort: ['LIST', '排序'], lists_reverse: ['LIST', '反轉'],
      kibo_append: ['LIST', '在清單最後面加入'], kibo_remove: ['LIST', '從清單刪掉'], kibo_list_stat: ['LIST', '總和／最大／最小'], kibo_list_copy: ['LIST', '複製一份清單'] },
    need_seq: { lists_length: ['VALUE', '有幾項'], lists_isEmpty: ['VALUE', '是空的'], text_length: ['VALUE', '□ 的長度（幾個字）'], lists_indexOf: ['VALUE', '排第幾'] },
    need_vec: { kibo_vec_arith: ['A,B', '向量 □ ＋／－ □'], kibo_vec_scale: ['V', '向量 □ × 數字'], kibo_vec_dot: ['A,B', '內積'], kibo_vec_cross: ['A,B', '外積'], kibo_vec_len: ['V', '□ 的長度'],
      kibo_vec_norm: ['V', '□ 的單位向量'], kibo_vec_dist: ['A,B', '座標 □ 到座標 □ 的距離'], kibo_vec_clamp: ['V', '把 □ 的長度限制在 □ 以內'], kibo_world_to_body: ['V', '把 □ 轉成機體座標'], kibo_body_to_world: ['V', '把 □ 轉成世界座標'],
      kibo_send_wrench: ['F,T', '送出推力'], kibo_move_to: ['POS', '飛到 位置 □'], kibo_look_at: ['POS,TARGET', '把相機對準'], kibo_quat_axis_angle: ['AXIS', '繞 □ 旋轉'] },
    need_quat: { kibo_world_to_body: ['Q', '依照姿態 □'], kibo_body_to_world: ['Q', '依照姿態 □'], kibo_move_to: ['Q', '飛到 … 姿態 □'], kibo_look_at: ['REF', '參考姿態 □'], kibo_quat_mul: ['A,B', '□ ⊗ □'], kibo_quat_inv: ['Q', '□ 的反轉'],
      kibo_quat_angle: ['A,B', '□ 和 □ 相差幾度'], kibo_quat_error: ['CUR,TGT', '姿態誤差向量'], kibo_quat_slerp: ['A,B', '從 □ 轉到 □'], kibo_camera_dir: ['Q', '相機方向'], kibo_quat_get: ['Q', '四元數 □ 的 x／y／z／w'] },
    need_xyz: { kibo_vec_get: ['V', '□ 的 x／y／z'] },
    need_cp: { kibo_cp_prop: ['CP', '檢查點 □ 的 …'], kibo_is_goal: ['CP', '□ 是終點嗎'], kibo_judge_dist: ['CP', '現在到 □ 的距離'], kibo_judge_center: ['CP', '現在對 □ 的置中角'], kibo_judge_roll: ['CP', '現在對 □ 的 roll 誤差'], kibo_judge_level: ['CP', '現在通知 □ 會拿到的等級'] },
    need_cut: { kibo_slice: ['LIST', '第幾項到第幾項'] },
    need_text: { text_changeCase: ['TEXT', '變成大寫／小寫'], text_trim: ['TEXT', '去掉空格'], text_count: ['SUB,TEXT', '計算 □ 在 □ 出現幾次'], text_replace: ['FROM,TO,TEXT', '把 □ 換成 □'], lists_split: ['INPUT,DELIM', '把文字分成清單'] },
    need_idx: { kibo_list_at: ['N', '□ 第 □ 項的值'], kibo_slice: ['A,B', '第 □ 項到第 □ 項'], kibo_cp_info: ['N', '第 □ 個檢查點'] },
    need_id: { kibo_move_to_id: ['ID', ''], kibo_pd_fly: ['ID', ''] },
    need_iter: { controls_forEach: ['LIST', '對 □ 裡的每一個'] },
    need_num: { kibo_wait: ['SEC', '等待 □ 秒'], kibo_pd_fly: ['KP,KD', '用 PD 控制飛到檢查點 … KP □ KD □'], kibo_send_wrench_xyz: ['FX,FY,FZ,TX,TY,TZ', '送出推力'], kibo_vec: ['X,Y,Z', '向量 x y z'], kibo_vec_scale: ['S', '向量 × 數字 □'], kibo_vec_clamp: ['MAX', '長度限制在 □ 以內'],
      kibo_quat: ['X,Y,Z,W', '四元數 x y z w'], kibo_quat_axis_angle: ['DEG', '旋轉 □ 度'], kibo_quat_slerp: ['T', '轉了 □'], controls_for: ['FROM,TO,BY', '用 i 從 □ 數到 □'], controls_repeat_ext: ['TIMES', '重複 □ 次'], math_arithmetic: ['A,B', '加減乘除'], math_modulo: ['DIVIDEND,DIVISOR', '餘數'],
      math_single: ['NUM', '平方根／絕對值'], math_trig: ['NUM', '三角函數'], math_atan2: ['X,Y', 'atan2'], math_change: ['DELTA', '將 □ 改變 □'], math_random_int: ['FROM,TO', '隨機整數 □ 到 □'], lists_getIndex: ['AT', '第 □ 項'], lists_setIndex: ['AT', '第 □ 項'], math_round: ['NUM', '四捨五入'], math_constrain: ['VALUE,LOW,HIGH', '限制在 □ 到 □ 之間'],
      kibo_idiv: ['A,B', '商'], kibo_add3: ['A,B,C', '三個數相加'], kibo_square: ['X', '平方'], kibo_minmax: ['A,B', '比較小／比較大'], kibo_round_n: ['X,N', '四捨五入'], kibo_range: ['A,B', '整數清單'] },
  };
  // 「如果 □」這種格子放了清單、文字時，空的算不成立（和 Python 一樣）
  const COND = { controls_if: /^IF\d+$/, controls_whileUntil: /^BOOL$/, logic_negate: /^BOOL$/, logic_ternary: /^IF$/, kibo_loop_until: /^COND$/, kibo_wait_until: /^COND$/, procedures_ifreturn: /^CONDITION$/ };
  // 哪一塊的哪一格要檢查什麼：RULE[積木][格子] = [檢查函式, 說明]
  const RULE = {};
  for (const [fnName, types] of Object.entries(CHECK)) for (const [type, [inputs, what]] of Object.entries(types))
    for (const n of inputs.split(',')) (RULE[type] = RULE[type] || {})[n] = [fnName, what];
  const v2c = JS.valueToCode;
  JS.valueToCode = function (b, name, order) {
    let r = RULE[b.type] && RULE[b.type][name];
    if (b.type === 'lists_split' && name === 'INPUT' && b.getFieldValue('MODE') === 'JOIN') r = ['need_list', '把清單接成文字'];
    if (r) {
      const code = v2c.call(this, b, name, JO.NONE) || (r[0] === 'need_cp' ? 'null' : '');
      return code && !(/^need_(num|idx|id)$/.test(r[0]) && /^-?\d+(\.\d+)?$/.test(code)) ? 'api.' + r[0] + '(' + code + ", '" + r[1] + "')" : code;
    }
    const c = COND[b.type] && COND[b.type].test(name) && b.getInputTargetBlock(name);
    return c && !isBool(c) ? 'api.truth(' + v2c.call(this, b, name, JO.NONE) + ')' : v2c.call(this, b, name, order);
  };

  // 只產生「帽子積木」與「自訂函式」底下的程式，散落的積木不執行（和 Scratch 一樣）
  function gen(ws, g) {
    g.init(ws);
    const parts = [];
    let hats = 0;
    for (const b of ws.getTopBlocks(true)) {
      if (b.type === 'kibo_on_start') { hats++; if (hats > 1) continue; }
      else if (!b.type.startsWith('procedures_def')) continue;
      let c = g.blockToCode(b);
      if (Array.isArray(c)) c = c[0];
      if (c) parts.push(c);
    }
    let code = parts.join('\n');
    code = g.finish(code);
    return { code, hats };
  }
  // 記住「現在算到哪一塊」：算橢圓積木前記下它，算完再記回外面那塊。出錯時才知道叉叉要畫在哪裡。
  // 直接寫的數字、文字、變數不會出錯，不用記（也不會讓程式變慢）。
  const PLAIN = new Set(['math_number', 'text', 'variables_get', 'logic_boolean', 'logic_null', 'lists_create_empty']);
  function genJS(ws) {
    const orig = JS.blockToCode;
    JS.blockToCode = function (b, ...rest) {
      const c = orig.call(this, b, ...rest);
      if (!b || !Array.isArray(c) || !c[0] || PLAIN.has(b.type)) return c;
      const p = b.getParent();
      return ['__back(' + JSON.stringify(p ? p.id : b.id) + ', (__at(' + JSON.stringify(b.id) + '), ' + c[0] + '))', JO.FUNCTION_CALL];
    };
    try { return gen(ws, JS); } finally { JS.blockToCode = orig; }
  }
  function genPython(ws) {
    const saved = PY.STATEMENT_PREFIX; PY.STATEMENT_PREFIX = null; PY.INFINITE_LOOP_TRAP = null;
    const r = gen(ws, PY);
    PY.STATEMENT_PREFIX = saved;
    return r;
  }
  window.KiboGen = { genJS, genPython };
})();
