// 工具箱：Scratch 風格的分類。數字輸入都先放好「影子積木」，拖出來就能直接改數字
(function () {
  const C = window.KIBO_COLORS;
  const N = (v) => ({ shadow: { type: 'math_number', fields: { NUM: v } } });
  const VEC = (x, y, z) => ({ shadow: { type: 'kibo_vec', inputs: { X: N(x), Y: N(y), Z: N(z) } } });
  const blk = (type, inputs, extra) => Object.assign({ kind: 'block', type }, inputs ? { inputs } : {}, extra || {});
  function auto(type, more, fields) {
    const sh = window.KIBO_SHADOWS[type] || {};
    const inputs = {};
    for (const [k, v] of Object.entries(sh)) inputs[k] = N(v);
    return blk(type, Object.assign(inputs, more || {}), fields ? { fields } : undefined);
  }
  const T = (t) => ({ shadow: { type: 'text', fields: { TEXT: t } } });
  const label = (text) => ({ kind: 'label', text });

  // 只放三個核心觀念需要的積木：① 路線演算法 ② PD 推力控制 ③ 到達判斷＋通知評審
  // 「公式」分類只給公式和步驟，積木要學生自己照著拉
  const FORMULAS = [
    label('🧭 ① 路線演算法：找最近的檢查點（最近鄰居法）'),
    label('想像在教室找離你最近的同學：一個一個看，比較誰最近'),
    label('1. 未走清單 = 檢查點 ID 清單，先把終點的 ID 刪掉'),
    label('2. 重複直到「未走清單 是空的」：'),
    label('3.     最短距離 = 99999（很大的數，表示還沒找到）'),
    label('4.     對 未走清單 裡的每一個「正在看的ID」：'),
    label('5.         如果 從 目前位置 到 它 的距離 < 最短距離'),
    label('6.         那麼 最短距離 = 這個距離，最近的ID = 它'),
    label('7.     飛到 最近的ID → 通知評審 → 從 未走清單 刪掉它'),
    label('8. 最後飛到終點、通知終點、通知任務完成'),
    label('挑戰：只看距離最近，就一定最快嗎？'),
    label('── 距離怎麼算？──'),
    label('簡單：用「從 A 到 B 的距離」，填 ID 就算好'),
    label('想比時間：把「從 A 到 B 的 距離」選成「內建時間」或「PD 時間」'),
    label('自己算：dx = A 的 x − B 的 x（dy、dz 也一樣）'),
    label('距離 = 平方根( dx 的平方 + dy 的平方 + dz 的平方 )'),
    label('積木在哪裡：取 x y z 在「向量」，加減、平方、平方根在「運算」，'),
    label('兩點的距離和時間在「任務」，刪掉清單的東西在「清單」'),
    { kind: 'sep', gap: 40 },
    label('🎮 ② PD 推力控制'),
    label('內建控制器是「先移動、到了才轉動」；自己寫 PD 才能邊走邊轉'),
    label('簡單：用「動作」的「用 PD 控制飛到檢查點」，只要填 KP、KD（會自動煞車）'),
    label('── 想自己從頭寫 PD 的話 ──'),
    label('Kd 太小會衝過頭，要自己調參數'),
    label('位置誤差 = 目標位置 − 目前位置'),
    label('力 = Kp × 位置誤差 − Kd × 速度（建議 Kp ≈ 1、Kd ≈ 4～6）'),
    label('扭力 = 0.02 × 姿態誤差向量 − 0.025 × 角速度'),
    label('力最大約 0.45 N（用「把…的長度限制在…以內」）'),
    label('力要先「轉成機體座標」才能送出'),
    label('每算一次就「等待一個控制週期」，一直重複到抵達'),
    { kind: 'sep', gap: 40 },
    label('✅ ③ 到達判斷 → 通知評審'),
    label('評審的 Lv3 門檻：距離 ≤ 0.10 m、置中角 ≤ 10°、roll ≤ 10°（三個都要過）'),
    label('到了 = 距離 < 0.05 m 而且 速率 < 0.015 m/s 而且 置中角 < 8° 而且 roll < 8°'),
    label('（比門檻再嚴一點，留一點空間給晃動）'),
    label('注意：有些目標姿態下，姿態只差幾度，roll 就會差到 30° 以上！'),
    label('積木在哪裡：距離、置中角、roll 在「評分」，速率在「感測」，< 和「而且」在「運算」'),
    { kind: 'sep', gap: 40 },
    label('🏆 分數公式'),
    label('總分 = (檢查點分數 + 終點 30 分) × (2 − 用時 ÷ 300)'),
    label('每個檢查點：Lv3 = 10 分、Lv2 = 8 分、Lv1 = 5 分'),
    label('8 個檢查點（包括終點）80 分 + 終點 30 分 = 110 分，再乘時間倍率'),
  ];

  const toolbox = {
    kind: 'categoryToolbox',
    contents: [
      { kind: 'category', name: '事件', colour: C.event, contents: [
        label('程式從這裡開始（只能放一個）'),
        blk('kibo_on_start'),
      ] },
      { kind: 'category', name: '印出 print', colour: C.log, contents: [
        label('印出來的東西在積木區下面的「print 輸出」'),
        blk('kibo_log', { MSG: { shadow: { type: 'text', fields: { TEXT: '你好，Kibo！' } } } }),
        label('想印座標：把「感測」的「目前位置」放進去'),
        label('文字和數值一起印：先用「文字」的「組合文字」接起來，再放進去'),
      ] },
      { kind: 'category', name: '任務', colour: C.mission, contents: [
        label('計時從「任務開始」算到「任務完成」'),
        blk('kibo_mission_start'), blk('kibo_mission_finish'),
        label('檢查點資料（想看清單長怎樣：按「顯示舞台」→「📋 檢查點資料」）'),
        label('三張清單，順序都一樣（第 1 個座標 = 第 1 個 ID 的座標）'),
        blk('kibo_list_ids'), blk('kibo_list_positions'), blk('kibo_list_quats'),
        label('拿第幾個'),
        auto('kibo_cp_info', null, { PROP: 'id' }), auto('kibo_cp_info', null, { PROP: 'position' }),
        label('知道 ID，查座標和方向（ID 可以打數字，也可以放變數）'),
        blk('kibo_id_info', { ID: N(1) }, { fields: { PROP: 'position' } }), blk('kibo_id_info', { ID: N(1) }, { fields: { PROP: 'x' } }), blk('kibo_id_info', { ID: N(1) }, { fields: { PROP: 'quaternion' } }),
        label('排路線用：A 到 B 多遠、要飛幾秒（填 ID 或目前位置）'),
        blk('kibo_leg_dist', { A: N(1), B: N(2) }), blk('kibo_leg_time', { A: N(1), B: N(2) }),
        label('終點'),
        blk('kibo_goal_id'),
        label('通知評審：會停在這裡等評審回覆（約 1 秒）'),
        blk('kibo_notify_cp', { ID: N(1) }),
        label('進階：一個檢查點的全部資料包在一起'),
        blk('kibo_get_checkpoints'), blk('kibo_find_cp', { ID: N(1) }), blk('kibo_cp_prop'),
      ] },
      { kind: 'category', name: '感測', colour: C.sense, contents: [
        label('機器人現在的狀態（每秒更新 20 次）'),
        label('我在哪裡？位置 = [x, y, z]'),
        blk('kibo_position'), blk('kibo_position_axis', null, { fields: { AXIS: '0' } }), blk('kibo_position_axis', null, { fields: { AXIS: '1' } }), blk('kibo_position_axis', null, { fields: { AXIS: '2' } }),
        label('朝哪邊、多快？姿態 = [x, y, z, w]'),
        blk('kibo_orientation'), blk('kibo_velocity'), blk('kibo_speed'), blk('kibo_angvel'),
        label('時間'), blk('kibo_mission_time'),
      ] },
      { kind: 'category', name: '動作', colour: C.motion, contents: [
        label('PD 控制：只要填 KP、KD，會自動煞車、邊飛邊轉'),
        blk('kibo_pd_fly', { ID: N(1), KP: N(1), KD: N(4.5) }),
        label('送出推力：力和扭力都用機體座標'),
        blk('kibo_send_wrench', { F: VEC(0, 0, 0), T: VEC(0, 0, 0) }), blk('kibo_stop_wrench'),
        blk('kibo_rate_sleep'),
        label('內建控制器 /ctl/command（官方範例用的；先移動、到了才轉動，很慢）'),
        blk('kibo_move_to_id', { ID: N(1) }),
        blk('kibo_move_to'),
      ] },
      { kind: 'category', name: '控制', colour: C.control, contents: [
        blk('kibo_loop_until'), blk('controls_whileUntil', null, { fields: { MODE: 'UNTIL' } }), blk('controls_forEach'),
        blk('controls_for', { FROM: N(1), TO: N(10), BY: N(1) }), blk('controls_repeat_ext', { TIMES: N(3) }),
        blk('controls_if'), blk('controls_if', null, { extraState: { hasElse: true } }), blk('controls_if', null, { extraState: { elseIfCount: 1, hasElse: true } }),
        label('迴圈的其他用法'),
        blk('controls_whileUntil', null, { fields: { MODE: 'WHILE' } }),
        label('想一直重複：把「運算」的「成立（True）」放進上面那塊'),
        blk('controls_flow_statements', null, { fields: { FLOW: 'BREAK' } }), blk('controls_flow_statements', null, { fields: { FLOW: 'CONTINUE' } }),
        label('等待和出錯處理'),
        auto('kibo_wait'), blk('kibo_try'),
      ] },
      { kind: 'category', name: '運算', colour: '#59C059', contents: [
        label('加減乘除'),
        blk('math_number'), blk('math_arithmetic', { A: N(1), B: N(1) }, { fields: { OP: 'ADD' } }), blk('math_arithmetic', { A: N(1), B: N(1) }, { fields: { OP: 'MINUS' } }),
        blk('math_arithmetic', { A: N(1), B: N(1) }, { fields: { OP: 'MULTIPLY' } }), blk('math_arithmetic', { A: N(1), B: N(1) }, { fields: { OP: 'DIVIDE' } }),
        auto('kibo_add3'),
        label('算距離會用到：平方、平方根（取出 x y z 在「向量」）'),
        auto('kibo_square'), blk('math_single', { NUM: N(9) }, { fields: { OP: 'ROOT' } }),
        blk('math_single', { NUM: N(-5) }, { fields: { OP: 'ABS' } }),
        label('比較和判斷'),
        blk('logic_compare', { A: N(0), B: N(0) }, { fields: { OP: 'LT' } }), blk('logic_compare', { A: N(0), B: N(0) }, { fields: { OP: 'EQ' } }), blk('logic_operation'), blk('logic_negate'),
        label('「…在…裡面」：清單、字典、文字都能用'),
        blk('kibo_in'), blk('logic_boolean'), blk('logic_null'), blk('logic_ternary'),
        label('其他'),
        auto('kibo_idiv'), blk('math_modulo', { DIVIDEND: N(7), DIVISOR: N(3) }), blk('math_arithmetic', { A: N(2), B: N(3) }, { fields: { OP: 'POWER' } }),
        blk('math_round', { NUM: N(3.1) }), auto('kibo_round_n'), auto('kibo_minmax'), auto('kibo_cast'),
        blk('math_constrain', { VALUE: N(50), LOW: N(1), HIGH: N(100) }), blk('math_random_int', { FROM: N(1), TO: N(10) }), blk('math_random_float'),
        label('三角函數（單位是度）'),
        blk('math_trig', { NUM: N(45) }), blk('math_atan2', { X: N(1), Y: N(1) }), blk('math_constant'),
      ] },
      { kind: 'category', name: '文字', colour: '#5B67A5', contents: [
        blk('text'), blk('text_join'), blk('text_append', { TEXT: T('') }), blk('text_length', { VALUE: T('Kibo') }),
        blk('text_count', { SUB: T('o'), TEXT: T('Kibo') }),
        blk('text_replace', { FROM: T('o'), TO: T('0'), TEXT: T('Kibo') }), blk('text_changeCase', { TEXT: T('Kibo') }), blk('text_trim', { TEXT: T(' Kibo ') }),
        blk('lists_split', { INPUT: T('1,2,3'), DELIM: T(',') }, { fields: { MODE: 'SPLIT' } }),
        label('拿第幾個字在「清單」；數字變文字、「…在…裡面」在「運算」'),
      ] },
      { kind: 'category', name: '向量', colour: C.vector, contents: [
        label('向量 = [x, y, z]，單位：公尺、m/s、N'),
        auto('kibo_vec'), blk('kibo_vec_arith'), auto('kibo_vec_scale'), blk('kibo_vec_get'), blk('kibo_vec_dist'), auto('kibo_vec_clamp'),
        blk('kibo_vec_len'), blk('kibo_vec_norm'),
        label('轉成機體座標：姿態放「感測」的「目前姿態」'),
        blk('kibo_world_to_body'),
      ] },
      { kind: 'category', name: '姿態', colour: C.quat, contents: [
        label('前面放「感測」的「目前姿態」，後面放目標姿態'),
        blk('kibo_quat_error'),
        blk('kibo_quat_angle'),
      ] },
      { kind: 'category', name: '評分', colour: C.judge, contents: [
        label('和評審同一套演算法：先自己檢查，合格再通知'),
        label('空格放「任務」最下面的「ID 為…的檢查點」'),
        blk('kibo_judge_dist'), blk('kibo_judge_center'), blk('kibo_judge_roll'),
      ] },
      { kind: 'category', name: '公式', colour: '#607D8B', contents: FORMULAS },
      { kind: 'sep' },
      { kind: 'category', name: '變數', colour: '#FF8C1A', custom: 'VARIABLE' },
      { kind: 'category', name: '清單', colour: '#FF661A', contents: [
        label('清單的位置從 1 開始數'),
        auto('kibo_list_at'),
        label('建立清單'),
        blk('lists_create_empty'), blk('lists_create_with', { ADD0: N(1), ADD1: N(2), ADD2: N(3) }), auto('kibo_range'), blk('kibo_list_copy'),
        label('加入和刪掉'),
        blk('kibo_append'), blk('kibo_remove'),
        label('查清單（「…在…裡面」在「運算」）'),
        blk('lists_isEmpty'), blk('lists_length'), blk('kibo_list_stat'), auto('kibo_slice'),
        blk('lists_sort'), blk('lists_reverse'),
        label('更多'),
        blk('lists_getIndex', { AT: N(1) }),
        blk('lists_getIndex', { AT: N(1) }, { extraState: { isStatement: true }, fields: { MODE: 'REMOVE', WHERE: 'FROM_START' } }),
        blk('lists_indexOf'),
        blk('lists_setIndex', null, { fields: { MODE: 'INSERT', WHERE: 'LAST' } }),
        blk('lists_setIndex', { AT: N(1) }, { fields: { MODE: 'SET', WHERE: 'FROM_START' } }),
      ] },
      { kind: 'category', name: '字典', colour: '#9C6B30', contents: [
        label('字典：用「鑰匙」找「值」，例如用檢查點 ID 找分數'),
        blk('kibo_dict_new'), blk('kibo_dict_set'), blk('kibo_dict_get'), blk('kibo_dict_del'),
        blk('kibo_dict_list', null, { fields: { OP: 'keys' } }), blk('kibo_dict_list', null, { fields: { OP: 'values' } }),
      ] },
      { kind: 'category', name: '函式', colour: '#FF6680', custom: 'PROCEDURE' },
    ],
  };
  window.KIBO_TOOLBOX = toolbox;

  // ---------- 積木的顏色 = 它所在分類的顏色 ----------
  // 一種積木只放在一個分類。分類裡找不到的（Blockly 自動產生的變數、函式積木，和舊專案的積木）看名字開頭
  const colourOf = (name) => toolbox.contents.find((c) => c.name === name).colour, home = {};
  for (const c of toolbox.contents) for (const b of c.contents || []) {
    if (b.kind !== 'block') continue;
    if (home[b.type] && home[b.type] !== c.colour) console.error('這塊積木放在兩個分類：' + b.type + '、' + c.name);
    home[b.type] = c.colour;
  }
  const PREFIX = [[/^(variables_|math_change)/, '變數'], [/^procedures_/, '函式'], [/^controls_/, '控制'], [/^(math_|logic_)/, '運算'], [/^text/, '文字'], [/^lists_/, '清單']];
  for (const [type, def] of Object.entries(Blockly.Blocks)) {
    const p = PREFIX.find(([re]) => re.test(type)), colour = home[type] || (p && colourOf(p[1]));
    if (!colour || !def.init) continue;
    const init = def.init; def.init = function () { init.call(this); this.setColour(colour); };
  }
  // 預先放好的格子（例如推力裡的「向量 x y z」）跟著外面那塊的顏色；學生自己放進去的不會變
  if (Blockly.BlockSvg) {
    const setParent = Blockly.BlockSvg.prototype.setParent;
    Blockly.BlockSvg.prototype.setParent = function (parent) { setParent.call(this, parent); if (parent && this.isShadow()) this.setColour(parent.getColour()); };
  }
})();
