// 範例程式（用小工具組出 Blockly 的 JSON 存檔格式）
(function () {
  const B = (type, o = {}) => Object.assign({ type }, o);
  const num = (n) => B('math_number', { fields: { NUM: n } });
  const txt = (t) => B('text', { fields: { TEXT: t } });
  const get = (name) => B('variables_get', { fields: { VAR: { name } } });
  const set = (name, value) => B('variables_set', { fields: { VAR: { name } }, inputs: { VALUE: { block: value } } });
  const I = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) r[k] = { block: v }; return r; };
  // 把多個敘述積木串成一條（next 鏈）
  function seq(...blocks) {
    blocks = blocks.flat().filter(Boolean);
    const tail = (b) => { while (b.next) b = b.next.block; return b; }; // 本身就是一串時，接在它的最後一塊後面
    for (let i = blocks.length - 2; i >= 0; i--) tail(blocks[i]).next = { block: blocks[i + 1] };
    return blocks[0];
  }
  const join = (...parts) => B('text_join', { extraState: { itemCount: parts.length }, inputs: I(Object.fromEntries(parts.map((p, i) => ['ADD' + i, p]))) });
  const log = (msg) => B('kibo_log', { inputs: I({ MSG: msg }) });
  const idInfo = (id, p) => B('kibo_id_info', { fields: { PROP: p }, inputs: I({ ID: id }) });
  const firstId = () => B('lists_getIndex', { fields: { MODE: 'GET', WHERE: 'FROM_START' }, inputs: I({ VALUE: B('kibo_list_ids'), AT: num(1) }) });
  const cmp = (op, a, b) => B('logic_compare', { fields: { OP: op }, inputs: I({ A: a, B: b }) });
  const and = (a, b) => B('logic_operation', { inline: false, fields: { OP: 'AND' }, inputs: I({ A: a, B: b }) });
  const or = (a, b) => B('logic_operation', { inline: false, fields: { OP: 'OR' }, inputs: I({ A: a, B: b }) });
  const arith = (op, a, b) => B('math_arithmetic', { fields: { OP: op }, inputs: I({ A: a, B: b }) });
  const hat = (body, x = 30, y = 30) => B('kibo_on_start', body ? { x, y, inputs: I({ DO: body }) } : { x, y });
  const forEach = (v, list, body) => B('controls_forEach', { fields: { VAR: { name: v } }, inputs: I({ LIST: list, DO: body }) });
  const ifThen = (cond, body) => B('controls_if', { inputs: I({ IF0: cond, DO0: body }) });
  const removeFrom = (listVar, item) => B('lists_getIndex', { extraState: { isStatement: true }, fields: { MODE: 'REMOVE', WHERE: 'FROM_START' },
    inputs: I({ VALUE: get(listVar), AT: B('lists_indexOf', { fields: { END: 'FIRST' }, inputs: I({ VALUE: get(listVar), FIND: item }) }) }) });
  // 找最近的檢查點（最近鄰居法）：學生看得到每一步，可以自己改成更好的演算法
  const findNearest = () => seq(
    set('最短距離', num(99999)),
    forEach('正在看的ID', get('未走清單'), seq(
      set('距離', B('kibo_leg_dist', { inputs: I({ A: B('kibo_position'), B: get('正在看的ID') }) })),
      ifThen(cmp('LT', get('距離'), get('最短距離')), seq(set('最短距離', get('距離')), set('最近的ID', get('正在看的ID')))),
    )),
  );
  // 主流程：未走清單 → 一直找最近的去 → 最後去終點
  const routeMain = (visit) => [
    set('未走清單', B('kibo_list_ids')),
    set('終點ID', B('kibo_goal_id')),
    removeFrom('未走清單', get('終點ID')),
    B('controls_whileUntil', { fields: { MODE: 'UNTIL' }, inputs: I({
      BOOL: B('lists_isEmpty', { inputs: I({ VALUE: get('未走清單') }) }),
      DO: seq(callProc('找最近的', {}), set('檢查點ID', get('最近的ID')), visit(), removeFrom('未走清單', get('最近的ID'))),
    }) }),
    set('檢查點ID', get('終點ID')), visit(),
  ];
  const vec = (x, y, z) => B('kibo_vec', { inputs: I({ X: num(x), Y: num(y), Z: num(z) }) });
  const defProc = (name, params, body, x, y) => B('procedures_defnoreturn', { x, y, fields: { NAME: name }, extraState: params.length ? { params: params.map((p) => ({ name: p })) } : undefined, inputs: I({ STACK: body }) });
  const callProc = (name, args) => B('procedures_callnoreturn', { extraState: { name, params: Object.keys(args) }, inputs: I(Object.fromEntries(Object.values(args).map((a, i) => ['ARG' + i, a]))) });

  const examples = {};

  // PD 控制一步：力 = Kp×位置誤差 − Kd×速度；扭力 = 0.02×姿態誤差 − 0.025×角速度
  const step = () => seq(
    set('位置誤差', B('kibo_vec_arith', { fields: { OP: 'sub' }, inputs: I({ A: get('目標位置'), B: B('kibo_position') }) })),
    set('力', B('kibo_vec_clamp', { inputs: I({
      V: B('kibo_vec_arith', { fields: { OP: 'sub' }, inputs: I({
        A: B('kibo_vec_scale', { inputs: I({ V: get('位置誤差'), S: get('Kp') }) }),
        B: B('kibo_vec_scale', { inputs: I({ V: B('kibo_velocity'), S: get('Kd') }) }),
      }) }),
      MAX: num(0.45),
    }) })),
    set('扭力', B('kibo_vec_clamp', { inputs: I({
      V: B('kibo_vec_arith', { fields: { OP: 'sub' }, inputs: I({
        A: B('kibo_vec_scale', { inputs: I({ V: B('kibo_quat_error', { inputs: I({ CUR: B('kibo_orientation'), TGT: get('目標姿態') }) }), S: num(0.02) }) }),
        B: B('kibo_vec_scale', { inputs: I({ V: B('kibo_angvel'), S: num(0.025) }) }),
      }) }),
      MAX: num(0.03),
    }) })),
    B('kibo_send_wrench', { inputs: I({ F: B('kibo_world_to_body', { inputs: I({ V: get('力'), Q: B('kibo_orientation') }) }), T: get('扭力') }) }),
  );
  // 到達判斷：距離 < 0.05 而且 速率 < 0.015 而且 置中角 < 8° 而且 roll < 8°（比評審的 Lv3 門檻再嚴一點）
  const arrived = () => and(cmp('LT', B('kibo_judge_dist', { inputs: I({ CP: B('kibo_find_cp', { inputs: I({ ID: get('檢查點ID') }) }) }) }), num(0.05)),
    and(cmp('LT', B('kibo_speed'), num(0.015)),
      and(cmp('LT', B('kibo_judge_center', { inputs: I({ CP: B('kibo_find_cp', { inputs: I({ ID: get('檢查點ID') }) }) }) }), num(8)),
        cmp('LT', B('kibo_judge_roll', { inputs: I({ CP: B('kibo_find_cp', { inputs: I({ ID: get('檢查點ID') }) }) }) }), num(8)))));
  const flyNotify = () => seq(
    set('目標位置', idInfo(get('檢查點ID'), 'position')),
    set('目標姿態', idInfo(get('檢查點ID'), 'quaternion')),
    log(join(txt('飛往檢查點 '), get('檢查點ID'))),
    B('kibo_loop_until', { inputs: I({ COND: arrived(), DO: callProc('PD控制一步', {}) }) }),
    B('kibo_stop_wrench'),
    B('kibo_notify_cp', { inputs: I({ ID: get('檢查點ID') }) }),
  );

  // 官方範例（使用手冊 6.4.3）：任務開始 → 拿清單第 1 個檢查點 → 內建控制器移動過去 → 通知通過 → 任務完成
  examples.official = {
    title: '0. 官方範例：用內建控制器飛到第 1 個點',
    desc: '最精簡的比賽程式：通知任務開始 → 拿第 1 個檢查點的 ID → 內建控制器飛過去 → 通知評審 → 通知任務完成。',
    ws: { blocks: { languageVersion: 0, blocks: [hat(seq(
      B('kibo_mission_start'),
      set('檢查點ID', firstId()),
      B('kibo_move_to_id', { inputs: I({ ID: get('檢查點ID') }) }),
      B('kibo_notify_cp', { inputs: I({ ID: get('檢查點ID') }) }),
      B('kibo_mission_finish'),
    ))] } },
  };

  examples.one = {
    title: '1. 用 PD 控制飛到一個檢查點',
    desc: '拿清單裡的第 1 個檢查點，用 PD 控制飛過去，到了就通知評審。先搞懂 PD 控制和到達判斷。',
    ws: { blocks: { languageVersion: 0, blocks: [
      hat(seq(
        set('Kp', num(1.0)), set('Kd', num(4.5)),
        B('kibo_mission_start'),
        set('檢查點ID', firstId()),
        callProc('飛到並通知', {}),
        log(join(txt('完成！用時 '), B('kibo_mission_time'), txt(' 秒'))),
      ), 30, 30),
      defProc('PD控制一步', [], step(), 30, 400),
      defProc('飛到並通知', [], flyNotify(), 620, 30),
    ] } },
  };

  // 飛到並通知（用官方內建控制器，一個積木就飛過去）
  const flyNotifyBuiltin = () => seq(
    log(join(txt('飛往檢查點 '), get('檢查點ID'))),
    B('kibo_move_to_id', { inputs: I({ ID: get('檢查點ID') }) }),
    B('kibo_notify_cp', { inputs: I({ ID: get('檢查點ID') }) }),
  );
  examples.full = {
    title: '2. 完整任務：找最近的 ＋ 內建控制器',
    desc: '自己寫「找最近的檢查點」演算法排路線，用官方內建控制器（一個積木）一個一個飛過去，最後到終點。想想看：怎麼排路線會更快？',
    ws: { blocks: { languageVersion: 0, blocks: [
      hat(seq(
        B('kibo_mission_start'),
        routeMain(() => callProc('飛到並通知', {})),
        B('kibo_mission_finish'),
        log(join(txt('完成！總用時 '), B('kibo_mission_time'), txt(' 秒'))),
      ), 30, 30),
      defProc('找最近的', [], findNearest(), 620, 300),
      defProc('飛到並通知', [], flyNotifyBuiltin(), 620, 30),
    ] } },
  };

  // 最短路線：7 個點的 5040 種排法全部試一遍（終點固定放最後）
  const APP = (l, x) => B('kibo_append', { inputs: I({ LIST: get(l), X: x }) });
  const COPY = (l) => B('kibo_list_copy', { inputs: I({ LIST: get(l) }) });
  const LEN = (l) => B('lists_length', { inputs: I({ VALUE: get(l) }) });
  const REPEAT = (n, body) => B('controls_repeat_ext', { inputs: I({ TIMES: n, DO: body }) });
  const NOTIN = (x, l) => B('logic_negate', { inputs: I({ BOOL: B('kibo_in', { inputs: I({ X: get(x), C: get(l) }) }) }) });
  const DIST = (a, b) => B('kibo_leg_dist', { inputs: I({ A: a, B: b }) });
  examples.best = {
    title: '3. 最短路線：全部排法都試一遍',
    desc: '7 個點有 5040 種排法，全部算一遍總距離，留下最短的那一條再飛。按執行後要先算一下，機器人才會開始動。',
    ws: { blocks: { languageVersion: 0, blocks: [
      hat(seq(
        set('起點', B('kibo_position')),
        set('終點ID', B('kibo_goal_id')),
        set('未走清單', B('kibo_list_ids')),
        B('kibo_remove', { inputs: I({ LIST: get('未走清單'), X: get('終點ID') }) }),
        callProc('列出所有路線', {}),
        callProc('挑最短的路線', {}),
        log(join(txt('最短路線 '), get('路線'), txt('，總距離 '), get('最短距離'))),
        B('kibo_mission_start'),
        forEach('檢查點ID', get('路線'), callProc('飛到並通知', {})),
        set('檢查點ID', get('終點ID')), callProc('飛到並通知', {}),
        B('kibo_mission_finish'),
        log(join(txt('完成！總用時 '), B('kibo_mission_time'), txt(' 秒'))),
      ), 30, 30),
      defProc('列出所有路線', [], seq(
    set('所有路線', B('lists_create_empty')), APP('所有路線', B('lists_create_empty')),
    REPEAT(LEN('未走清單'), seq(
      set('更長的路線', B('lists_create_empty')),
      forEach('舊路線', get('所有路線'), forEach('下一點', get('未走清單'),
        ifThen(NOTIN('下一點', '舊路線'), seq(
          set('新路線', COPY('舊路線')), APP('新路線', get('下一點')), APP('更長的路線', get('新路線')),
        )),
      )),
      set('所有路線', get('更長的路線')),
    )),
  ), 560, 30),
      defProc('挑最短的路線', [], seq(
    set('最短距離', num(9999)),
    forEach('候選路線', get('所有路線'), seq(
      set('總距離', num(0)), set('上一個點', get('起點')),
      forEach('下一點', get('候選路線'), seq(
        set('總距離', arith('ADD', get('總距離'), DIST(get('上一個點'), get('下一點')))),
        set('上一個點', get('下一點')),
      )),
      set('總距離', arith('ADD', get('總距離'), DIST(get('上一個點'), get('終點ID')))),
      ifThen(cmp('LT', get('總距離'), get('最短距離')), seq(set('最短距離', get('總距離')), set('路線', get('候選路線')))),
    )),
  ), 560, 520),
      defProc('飛到並通知', [], flyNotifyBuiltin(), 30, 640),
    ] } },
  };

  examples.empty = {
    title: '（空白專案）',
    desc: '只有一個開始積木。',
    ws: { blocks: { languageVersion: 0, blocks: [hat(null)] } },
  };
  window.KIBO_EXAMPLES = examples;
})();
