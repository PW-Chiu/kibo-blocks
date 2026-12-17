// 積木定義：每一塊對應比賽程式裡的一個 API 或邏輯；tooltip 說明它在真正的 ROS 程式裡做什麼
(function () {
  const C = {
    event: '#FFBF00', mission: '#9966FF', sense: '#5CB1D6', motion: '#4C97FF', control: '#FFAB19',
    vector: '#0FBD8C', quat: '#CF63CF', judge: '#C2185B', log: '#8C8C8C',
  };
  window.KIBO_COLORS = C;
  // 新的自訂函式不要自動加「描述此函式…」註解
  Blockly.Msg.PROCEDURES_DEFNORETURN_COMMENT = '';
  Blockly.Msg.PROCEDURES_DEFRETURN_COMMENT = '';
  const V = 'input_value';
  const num = (name) => ({ type: V, name, check: 'Number' });
  const any = (name) => ({ type: V, name });
  const bool = (name) => ({ type: V, name, check: 'Boolean' });
  const dd = (name, opts) => ({ type: 'field_dropdown', name, options: opts });
  const stmt = (o) => Object.assign({ previousStatement: null, nextStatement: null, inputsInline: true }, o);
  const val = (o, out) => Object.assign({ output: out === undefined ? null : out, inputsInline: true }, o);

  const defs = [
    // ---------------- 任務 ----------------
    stmt({ type: 'kibo_mission_start', message0: '📣 通知評審：任務開始', colour: C.mission,
      tooltip: '呼叫服務 /event/mission_start。評審從這一刻開始計時，分數 = (檢查點分數 + 終點 30) × (2 − 用時/300)。' }),
    stmt({ type: 'kibo_mission_finish', message0: '🏁 通知評審：任務完成', colour: C.mission,
      tooltip: '呼叫服務 /event/mission_finished。計時在這一刻停止，評審同時檢查機器人是不是還在終點範圍內。' }),
    val({ type: 'kibo_get_checkpoints', message0: '檢查點清單（全部資料）', colour: C.mission,
      tooltip: '呼叫服務 /mission/get_checkpoints，把回傳的 JSON 解析成清單。每個元素是一個檢查點（含 ID、位置、目標姿態、marker 位置、計分範圍）。' }, 'Array'),
    val({ type: 'kibo_list_ids', message0: '檢查點 ID 清單', colour: C.mission,
      tooltip: '只有 ID 的清單，例如 [2, 5, 6, 12]。ID 就是檢查點的號碼，飛過去、通知評審都用它。' }, 'Array'),
    val({ type: 'kibo_list_positions', message0: '檢查點座標清單', colour: C.mission,
      tooltip: '只有座標的清單，每一項是 [x, y, z]。順序和「檢查點 ID 清單」一樣：第 1 個座標就是第 1 個 ID 的座標。' }, 'Array'),
    val({ type: 'kibo_list_quats', message0: '檢查點方向清單', colour: C.mission,
      tooltip: '只有方向（姿態）的清單，每一項是 [x, y, z, w]。順序和「檢查點 ID 清單」一樣。' }, 'Array'),
    val({ type: 'kibo_id_info', message0: '檢查點 ID %1 的 %2', args0: [num('ID'), dd('PROP', [['座標', 'position'], ['座標 x', 'x'], ['座標 y', 'y'], ['座標 z', 'z'], ['方向', 'quaternion']])], colour: C.mission,
      tooltip: '用 ID 查這個檢查點在哪裡。座標 = [x, y, z]；方向 = [x, y, z, w]。' }),
    // ---------------- Python 基本功能 ----------------
    val({ type: 'kibo_in', message0: '%1 在 %2 裡面', args0: [any('X'), any('C')], colour: '#59C059',
      tooltip: '檢查清單裡有沒有這一項（也可以檢查文字、字典的鑰匙）。Python：x in 清單' }, 'Boolean'),
    val({ type: 'kibo_idiv', message0: '%1 除以 %2 的商（整數）', args0: [num('A'), num('B')], colour: '#59C059', tooltip: '7 除以 3 的商是 2。Python：7 // 3' }, 'Number'),
    val({ type: 'kibo_round_n', message0: '%1 四捨五入到小數 %2 位', args0: [num('X'), num('N')], colour: '#59C059', tooltip: 'Python：round(數字, 位數)' }, 'Number'),
    val({ type: 'kibo_minmax', message0: '%1 和 %2 中 %3', args0: [num('A'), num('B'), dd('OP', [['比較小的', 'min'], ['比較大的', 'max']])], colour: '#59C059', tooltip: 'Python：min(a, b)、max(a, b)' }, 'Number'),
    val({ type: 'kibo_cast', message0: '把 %1 變成 %2', args0: [any('X'), dd('T', [['整數 int', 'int'], ['小數 float', 'float'], ['文字 str', 'str']])], colour: '#59C059', tooltip: '變成整數會直接去掉小數點後面的部分。Python：int()、float()、str()' }),
    val({ type: 'kibo_range', message0: '從 %1 到 %2 的整數清單', args0: [num('A'), num('B')], colour: '#FF661A', tooltip: '從 1 到 5 = [1, 2, 3, 4, 5]。Python：list(range(1, 6))' }, 'Array'),
    stmt({ type: 'kibo_append', message0: '在清單 %1 最後面加入 %2', args0: [{ type: V, name: 'LIST', check: 'Array' }, any('X')], colour: '#FF661A', tooltip: 'Python：清單.append(x)' }),
    stmt({ type: 'kibo_remove', message0: '從清單 %1 刪掉 %2', args0: [{ type: V, name: 'LIST', check: 'Array' }, any('X')], colour: '#FF661A', tooltip: '填「要刪掉的東西」，不是第幾項。只刪第一個找到的；清單裡沒有的話會出錯。Python：清單.remove(x)' }),
    val({ type: 'kibo_slice', message0: '%1 的第 %2 項到第 %3 項', args0: [{ type: V, name: 'LIST', check: ['Array', 'String'] }, num('A'), num('B')], colour: '#FF661A', tooltip: '切出一段，變成新的清單（文字也可以）。Python：清單[a-1:b]' }),
    val({ type: 'kibo_list_stat', message0: '%1 的 %2', args0: [{ type: V, name: 'LIST', check: 'Array' }, dd('OP', [['總和', 'sum'], ['最大值', 'max'], ['最小值', 'min']])], colour: '#FF661A', tooltip: 'Python：sum()、max()、min()' }, 'Number'),
    val({ type: 'kibo_list_copy', message0: '複製一份清單 %1', args0: [{ type: V, name: 'LIST', check: 'Array' }], colour: '#FF661A', tooltip: '用「將 A 設為 B」時，A 和 B 是同一張清單，改一個另一個也會變。想要兩張分開的清單就要複製。Python：list(清單)' }, 'Array'),
    val({ type: 'kibo_dict_new', message0: '空的字典', colour: '#9C6B30', tooltip: '字典用「鑰匙」找「值」，例如用檢查點 ID 找分數。Python：{}' }),
    stmt({ type: 'kibo_dict_set', message0: '字典 %1 的鑰匙 %2 設為 %3', args0: [any('D'), any('K'), any('X')], colour: '#9C6B30', tooltip: 'Python：字典[鑰匙] = 值' }),
    val({ type: 'kibo_dict_get', message0: '字典 %1 的鑰匙 %2 的值', args0: [any('D'), any('K')], colour: '#9C6B30', tooltip: 'Python：字典[鑰匙]' }),
    stmt({ type: 'kibo_dict_del', message0: '從字典 %1 刪掉鑰匙 %2', args0: [any('D'), any('K')], colour: '#9C6B30', tooltip: 'Python：del 字典[鑰匙]' }),
    val({ type: 'kibo_dict_list', message0: '字典 %1 的所有 %2', args0: [any('D'), dd('OP', [['鑰匙', 'keys'], ['值', 'values']])], colour: '#9C6B30', tooltip: '變成一張清單。Python：list(字典.keys())、list(字典.values())' }, 'Array'),
    stmt({ type: 'kibo_try', message0: '試著執行 %1', args0: [{ type: 'input_statement', name: 'DO' }], message1: '如果出錯就執行 %1', args1: [{ type: 'input_statement', name: 'ERR' }], colour: '#FFAB19', tooltip: '裡面的積木出錯時，程式不會停掉，改去執行下面那一段。Python：try … except' }),
    val({ type: 'kibo_list_at', message0: '%1 第 %2 項的值', args0: [{ type: V, name: 'LIST', check: ['Array', 'String'] }, num('N')], colour: '#FF661A',
      tooltip: '看清單裡第幾項是什麼，從 1 開始數。例如 [2, 5, 6] 第 2 項的值是 5。不會改變清單。（Python 的 index 從 0 開始，程式會自動幫你減 1）' }),
    val({ type: 'kibo_leg_dist', message0: '從 %1 到 %2 的 %3', args0: [any('A'), any('B'), dd('OP', [['距離', 'dist'], ['內建時間', 'time'], ['PD 時間', 'pd']])], colour: C.mission,
      tooltip: '距離：兩點之間的直線距離（公尺）。內建時間：用內建控制器飛過去要幾秒，包含轉到檢查點的姿態和停穩的 3 秒。PD 時間：用「🎯 用 PD 控制飛到檢查點」大約要幾秒，包含加速、煞車和轉彎，= 16.8 × √距離 + 0.25 × 要轉的角度（弧度）− 1.9。兩格都可以直接填檢查點的 ID，也可以填「目前位置」或座標。' }, 'Number'),
    val({ type: 'kibo_leg_time', message0: '從 %1 到 %2 的飛行時間（自己推）', args0: [any('A'), any('B')], colour: C.mission,
      tooltip: '估計要飛幾秒：全力加速、一半路程後煞車，再加 3 秒停下來通知。= 2 × √(距離 ÷ 0.012) + 3。兩格都可以填 ID、「目前位置」或座標。這是自己控制推力（煞車曲線）時的估計。用內建控制器的話，請選「從 □ 到 □ 的 內建時間」。' }, 'Number'),
    val({ type: 'kibo_goal_id', message0: '終點的檢查點 ID', colour: C.mission,
      tooltip: 'get_checkpoints 回傳的 goalpoint_id。終點必須最後一個通知，然後送出任務完成。' }, 'Number'),
    val({ type: 'kibo_find_cp', message0: 'ID 為 %1 的檢查點', args0: [num('ID')], colour: C.mission,
      tooltip: '從檢查點清單裡找出這個 ID 的檢查點；找不到時是 None。' }, 'Checkpoint'),
    val({ type: 'kibo_cp_prop', message0: '%1 的 %2', args0: [any('CP'), dd('PROP', [['ID', 'id'], ['座標', 'position'], ['座標 x', 'x'], ['座標 y', 'y'], ['座標 z', 'z'], ['方向', 'quaternion']])], colour: C.mission,
      tooltip: '讀出檢查點的資料。座標 = 機器人中心要到的地方 [x, y, z]；座標 x／y／z = 只拿其中一個數字；方向 = 到了以後要轉成的姿態 [x, y, z, w]。' }),
    val({ type: 'kibo_cp_info', message0: '第 %1 個檢查點的 %2', args0: [num('N'), dd('PROP', [['ID', 'id'], ['座標 x', 'x'], ['座標 y', 'y'], ['座標 z', 'z'], ['座標', 'position'], ['方向', 'quaternion']])], colour: C.mission,
      tooltip: '直接拿清單裡第幾個檢查點的資料（從 1 開始數）。注意：「第 1 個」是清單的順序，不是 ID！例如第 1 個檢查點的 ID 可能是 5。' }),
    val({ type: 'kibo_is_goal', message0: '%1 是終點嗎？', args0: [any('CP')], colour: C.mission,
      tooltip: '這個檢查點的 ID 是否等於 goalpoint_id。' }, 'Boolean'),
    val({ type: 'kibo_sort_route', message0: '把 %1 排成 %2 的順序（終點放最後）', args0: [any('LIST'), dd('MODE', [['最近的先走', 'nearest'], ['原本', 'keep']])], colour: C.mission,
      tooltip: '路線規劃：「最近的先走」從目前位置開始，每次挑最近的下一個檢查點（貪婪法）。冠軍程式用的是 Held-Karp 動態規劃，可以自己用清單積木挑戰！' }, 'Array'),
    stmt({ type: 'kibo_notify_cp', message0: '📍 通知評審：通過檢查點 ID %1', args0: [num('ID')], colour: C.mission,
      tooltip: '送出 action /event/checkpoint_passed，並停在這裡等評審回覆（約 1 秒）。評審會檢查：距離、相機置中角、繞視線 roll，三項取最差等級。' }),
    val({ type: 'kibo_notify_cp_ok', message0: '通知評審：通過檢查點 ID %1，成功了嗎？', args0: [num('ID')], colour: C.mission,
      tooltip: '和「通知通過檢查點」相同，但會回傳評審結果 success（成功 = True）。' }, 'Boolean'),
    val({ type: 'kibo_reply_received', message0: '已經收到評審回覆了嗎？', colour: C.mission,
      tooltip: '背景送出的通知是否已經有回覆。回覆一定在評審讀完姿態之後，所以收到回覆後就可以放心離開。' }, 'Boolean'),
    val({ type: 'kibo_last_result', message0: '最近一次回覆的 %1', args0: [dd('WHAT', [['成功了嗎？', 'success'], ['訊息', 'message']])], colour: C.mission,
      tooltip: 'checkpoint_passed 的 Result：success（布林）與 message（文字，例如 checkpoint accepted: band=3）。' }),

    // ---------------- 感測 ----------------
    val({ type: 'kibo_nav_ready', message0: '已經收到定位資料了嗎？', colour: C.sense,
      tooltip: '是否已經收到 /sensor_fusion/navigation（20 Hz 的位置、姿態、速度）。' }, 'Boolean'),
    val({ type: 'kibo_position', message0: '目前位置', colour: C.sense,
      tooltip: '機器人現在的座標 [x, y, z]，單位公尺。當清單用時：第 1 項 = x、第 2 項 = y、第 3 項 = z。（/sensor_fusion/navigation 的 pose.pose.position）' }, ['Vector', 'Array']),
    val({ type: 'kibo_position_axis', message0: '目前位置的 %1', args0: [dd('AXIS', [['座標 x', '0'], ['座標 y', '1'], ['座標 z', '2']])], colour: C.sense,
      tooltip: '目前位置的一個分量（公尺）。' }, 'Number'),
    val({ type: 'kibo_orientation', message0: '目前姿態', colour: C.sense,
      tooltip: '機器人現在朝哪邊，四元數 [x, y, z, w]。當清單用時：第 1～4 項 = x、y、z、w。（pose.pose.orientation）機體 +X 是相機方向。' }, ['Quaternion', 'Array']),
    val({ type: 'kibo_velocity', message0: '目前速度', colour: C.sense,
      tooltip: 'twist.linear，世界座標速度（m/s）。' }, ['Vector', 'Array']),
    val({ type: 'kibo_speed', message0: '目前速率', colour: C.sense,
      tooltip: '速度向量的長度（m/s）。機器人推力很小：最大加速度只有約 0.02 m/s²。' }, 'Number'),
    val({ type: 'kibo_angvel', message0: '目前角速度', colour: C.sense,
      tooltip: 'twist.angular，機體座標角速度（rad/s）。' }, ['Vector', 'Array']),
    val({ type: 'kibo_ang_speed', message0: '目前角速率', colour: C.sense,
      tooltip: '角速度向量的長度（rad/s）。' }, 'Number'),
    val({ type: 'kibo_mission_time', message0: '任務計時（秒）', colour: C.sense,
      tooltip: '從通知任務開始到現在的秒數，就是評分公式裡的 T。' }, 'Number'),
    val({ type: 'kibo_ros_time', message0: 'ROS 時間（秒）', colour: C.sense,
      tooltip: 'rospy.Time.now().to_sec()。' }, 'Number'),
    val({ type: 'kibo_is_shutdown', message0: 'ROS 正在關閉嗎？', colour: C.sense,
      tooltip: 'rospy.is_shutdown()。迴圈都要檢查它，比賽結束時程式才停得下來。' }, 'Boolean'),

    // ---------------- 動作 ----------------
    stmt({ type: 'kibo_send_wrench', message0: '🚀 送出推力：力 %1 扭力 %2（機體座標）', args0: [any('F'), any('T')], colour: C.motion,
      tooltip: '發布 /ctl/wrench（WrenchStamped）。力的單位是 N、扭力是 N·m，都是機體座標。8 顆風扇共用：力大約 0.55 N、扭力約 0.04 就飽和；同時要大推力和大扭力時兩邊都會打折。指令延遲約 0.1 秒。' }),
    stmt({ type: 'kibo_send_wrench_xyz', message0: '🚀 送出推力：力 x %1 y %2 z %3 扭力 x %4 y %5 z %6', args0: [num('FX'), num('FY'), num('FZ'), num('TX'), num('TY'), num('TZ')], colour: C.motion,
      tooltip: '和上一塊一樣，直接填 6 個數字。' }),
    stmt({ type: 'kibo_pd_fly', message0: '🎯 用 PD 控制飛到檢查點 ID %1 KP %2 KD %3', args0: [num('ID'), num('KP'), num('KD')], colour: C.motion,
      tooltip: '一塊積木就用推力飛過去，邊飛邊轉，停穩了才往下執行。力 = KP × 位置誤差 − KD × 速度。KP 越大推得越用力，KD 越大飛得越慢、越穩。快到的時候會自動煞車，所以不容易衝過頭。轉成機體座標、扭力、等待、到達判斷都幫你做好了。建議從 KP = 1、KD = 4.5 開始。超過 120 秒還沒到就會放棄，往下執行。' }),
    stmt({ type: 'kibo_stop_wrench', message0: '🛑 推力歸零', colour: C.motion,
      tooltip: '送出全部為 0 的 wrench。注意：太空裡沒有摩擦力，推力歸零後機器人會繼續漂！' }),
    stmt({ type: 'kibo_move_to', message0: '🧭 用內建控制器飛到 位置 %1 姿態 %2', args0: [any('POS'), any('Q')], colour: C.motion,
      tooltip: '送出 action /ctl/command（MOVE_TO_ABSOLUTE_TARGET），由內建控制器帶到目標。內建控制器非常精準：沿著直線移動、不會衝過頭，到了才轉動、不會轉過頭；不會邊走邊轉，所以很慢。想邊走邊轉，要自己用推力寫 PD 控制並調好參數。' }),
    stmt({ type: 'kibo_move_to_id', message0: '🧭 用內建控制器飛到檢查點 ID %1', args0: [num('ID')], colour: C.motion,
      tooltip: '官方寫好的控制器：只要填檢查點的 ID，就會自己查座標和方向，沿直線飛過去，停好再轉到正確方向。很準、不會衝過頭，但比較慢。' }),
    stmt({ type: 'kibo_move_to_cp', message0: '🧭 用內建控制器飛到檢查點 %1', args0: [any('CP')], colour: C.motion,
      tooltip: '一個積木就飛到這個檢查點：官方內建控制器（/ctl/command）非常精準，沿著直線飛過去、不會衝過頭，停好後才轉成檢查點的目標姿態、不會轉過頭，轉好才往下執行。缺點是很慢。' }),
    val({ type: 'kibo_last_move_ok', message0: '上次用內建控制器移動，成功了嗎？', colour: C.motion,
      tooltip: '最近一次內建移動是否回傳 TERMINATE_SUCCESS。' }, 'Boolean'),
    stmt({ type: 'kibo_stop_moving', message0: '✋ 叫內建控制器停下來', colour: C.motion,
      tooltip: '送出 /ctl/command（STOP_MOVING）：減速停下並保持姿態。' }),
    stmt({ type: 'kibo_rate_sleep', message0: '⏱ 等待一個控制週期（1/20 秒）', colour: C.motion,
      tooltip: 'rospy.Rate(20).sleep()。控制迴圈每圈都要等一下，讓新的定位資料進來、推力有時間作用。' }),
    stmt({ type: 'kibo_wait', message0: '⏳ 等待 %1 秒', args0: [num('SEC')], colour: C.control,
      tooltip: 'rospy.sleep(秒)。等待時推力維持上一次送出的值。' }),

    // ---------------- 控制（補充 Scratch 風格） ----------------
    stmt({ type: 'kibo_forever', message0: '每個控制週期 重複執行 %1 %2', args0: [{ type: 'input_dummy' }, { type: 'input_statement', name: 'DO' }], colour: C.control, nextStatement: undefined, inputsInline: false,
      tooltip: 'while not rospy.is_shutdown(): ... rate.sleep()。每圈結束自動等一個控制週期（20 Hz）。' }),
    stmt({ type: 'kibo_loop_until', message0: '每個控制週期 重複執行 直到 %1 %2', args0: [bool('COND'), { type: 'input_statement', name: 'DO' }], colour: C.control, inputsInline: false,
      tooltip: '控制迴圈：先檢查條件，不成立就執行一次、等一個控制週期，再檢查。條件成立就離開。' }),
    stmt({ type: 'kibo_wait_until', message0: '等待直到 %1', args0: [bool('COND')], colour: C.control,
      tooltip: '每個控制週期檢查一次，條件成立才往下走。' }),

    // ---------------- 運算（自己拼距離公式用） ----------------
    val({ type: 'kibo_square', message0: '%1 的平方', args0: [num('X')], colour: '#59C059',
      tooltip: '自己乘自己，例如 3 的平方 = 3 × 3 = 9。負數的平方會變成正數。' }, 'Number'),
    val({ type: 'kibo_add3', message0: '%1 + %2 + %3', args0: [num('A'), num('B'), num('C')], colour: '#59C059',
      tooltip: '三個數字加起來。' }, 'Number'),

    // ---------------- 向量 ----------------
    val({ type: 'kibo_vec', message0: '向量 x %1 y %2 z %3', args0: [num('X'), num('Y'), num('Z')], colour: C.vector,
      tooltip: '建立三維向量 [x, y, z]。' }, ['Vector', 'Array']),
    val({ type: 'kibo_vec_get', message0: '%1 的 %2', args0: [any('V'), dd('AXIS', [['x', '0'], ['y', '1'], ['z', '2']])], colour: C.vector,
      tooltip: '取出位置（或向量）裡的 x、y 或 z，是一個數字。例如「目前位置 的 x」。' }, 'Number'),
    val({ type: 'kibo_vec_arith', message0: '%1 %2 %3', args0: [any('A'), dd('OP', [['+', 'add'], ['−', 'sub']]), any('B')], colour: C.vector,
      tooltip: '向量相加或相減。「目標位置 − 目前位置」就是要走的方向和距離。' }, ['Vector', 'Array']),
    val({ type: 'kibo_vec_scale', message0: '%1 × 數字 %2', args0: [any('V'), num('S')], colour: C.vector,
      tooltip: '向量乘上一個數字（例如 PD 控制的增益 Kp）。' }, ['Vector', 'Array']),
    val({ type: 'kibo_vec_dot', message0: '%1 • %2（內積）', args0: [any('A'), any('B')], colour: C.vector,
      tooltip: '內積 = |A||B|cosθ。用來求「朝目標方向的速度」。' }, 'Number'),
    val({ type: 'kibo_vec_cross', message0: '%1 × %2（外積）', args0: [any('A'), any('B')], colour: C.vector,
      tooltip: '外積：同時垂直 A 和 B 的向量。' }, ['Vector', 'Array']),
    val({ type: 'kibo_vec_len', message0: '%1 的長度', args0: [any('V')], colour: C.vector,
      tooltip: '向量長度 √(x²+y²+z²)。' }, 'Number'),
    val({ type: 'kibo_vec_norm', message0: '%1 的單位向量', args0: [any('V')], colour: C.vector,
      tooltip: '方向相同、長度為 1 的向量。' }, ['Vector', 'Array']),
    val({ type: 'kibo_vec_dist', message0: '座標 %1 到座標 %2 的距離', args0: [any('A'), any('B')], colour: C.vector,
      tooltip: '兩個位置之間的直線距離（公尺）。它幫你算好了 √(x 相減的平方 + y 相減的平方 + z 相減的平方)。' }, 'Number'),
    val({ type: 'kibo_vec_clamp', message0: '把 %1 的長度限制在 %2 以內', args0: [any('V'), num('MAX')], colour: C.vector,
      tooltip: '太長就縮短到指定長度，方向不變。用來限制推力不超過飽和值。' }, ['Vector', 'Array']),
    val({ type: 'kibo_world_to_body', message0: '把 %1 轉成機體座標（依照姿態 %2）', args0: [any('V'), any('Q')], colour: C.vector,
      tooltip: '推力要用機體座標送出！把世界座標的向量轉成機器人自己看到的方向。' }, ['Vector', 'Array']),
    val({ type: 'kibo_body_to_world', message0: '把 %1 轉成世界座標（依照姿態 %2）', args0: [any('V'), any('Q')], colour: C.vector,
      tooltip: '把機體座標的向量轉成世界座標。' }, ['Vector', 'Array']),

    // ---------------- 姿態（四元數） ----------------
    val({ type: 'kibo_quat', message0: '四元數 x %1 y %2 z %3 w %4', args0: [num('X'), num('Y'), num('Z'), num('W')], colour: C.quat,
      tooltip: '建立四元數 [x, y, z, w]。不旋轉 = (0, 0, 0, 1)。' }, ['Quaternion', 'Array']),
    val({ type: 'kibo_quat_get', message0: '%1 的 %2', args0: [any('Q'), dd('C', [['x', '0'], ['y', '1'], ['z', '2'], ['w', '3']])], colour: C.quat,
      tooltip: '四元數的一個分量。' }, 'Number'),
    val({ type: 'kibo_quat_mul', message0: '%1 ⊗ %2', args0: [any('A'), any('B')], colour: C.quat,
      tooltip: '四元數相乘＝先做 A 的旋轉，再在 A 的座標裡做 B 的旋轉。' }, ['Quaternion', 'Array']),
    val({ type: 'kibo_quat_inv', message0: '%1 的反轉', args0: [any('Q')], colour: C.quat,
      tooltip: '反方向的旋轉。' }, ['Quaternion', 'Array']),
    val({ type: 'kibo_quat_angle', message0: '%1 和 %2 相差幾度', args0: [any('A'), any('B')], colour: C.quat,
      tooltip: '從一個姿態轉到另一個姿態，最少要轉幾度。' }, 'Number'),
    val({ type: 'kibo_quat_error', message0: '從 %1 轉到 %2 的姿態誤差向量', args0: [any('CUR'), any('TGT')], colour: C.quat,
      tooltip: '機體座標的旋轉向量（方向 = 旋轉軸、長度 = 弧度）。姿態 PD 控制：扭力 = Kp × 誤差向量 − Kd × 角速度。' }, ['Vector', 'Array']),
    val({ type: 'kibo_quat_axis_angle', message0: '繞 %1 旋轉 %2 度的四元數', args0: [any('AXIS'), num('DEG')], colour: C.quat,
      tooltip: '用旋轉軸和角度建立四元數。' }, ['Quaternion', 'Array']),
    val({ type: 'kibo_quat_slerp', message0: '從 %1 轉到 %2，轉了 %3（0～1）時的姿態', args0: [any('A'), any('B'), num('T')], colour: C.quat,
      tooltip: '球面插值：比例 0 = A、1 = B、0.5 = 正中間。' }, ['Quaternion', 'Array']),
    val({ type: 'kibo_camera_dir', message0: '姿態 %1 的相機方向', args0: [any('Q')], colour: C.quat,
      tooltip: '機體 +X 軸在世界座標的方向，也就是相機看出去的方向。' }, ['Vector', 'Array']),
    val({ type: 'kibo_look_at', message0: '站在 %1 把相機對準 %2 的姿態（參考姿態 %3）', args0: [any('POS'), any('TARGET'), any('REF')], colour: C.quat,
      tooltip: '從參考姿態做最小的轉動，讓相機剛好指向目標，並保留繞視線的 roll。站得不在檢查點正中心時，用它重新對準 marker。' }, ['Quaternion', 'Array']),

    // ---------------- 評分 ----------------
    val({ type: 'kibo_judge_dist', message0: '現在到 %1 的距離', args0: [any('CP')], colour: C.judge,
      tooltip: '機體中心到檢查點的距離（公尺）。Lv3 ≤ 0.10、Lv2 ≤ 0.20、Lv1 ≤ 0.30。' }, 'Number'),
    val({ type: 'kibo_judge_center', message0: '現在對 %1 的置中角', args0: [any('CP')], colour: C.judge,
      tooltip: '相機方向和「機體中心→marker」的夾角（度）。Lv3 ≤ 10°。' }, 'Number'),
    val({ type: 'kibo_judge_roll', message0: '現在對 %1 的 roll 誤差', args0: [any('CP')], colour: C.judge,
      tooltip: '繞視線的旋轉和目標姿態差幾度（與官方 judge.py 同演算法）。Lv3 ≤ 10°。某些姿態下 1° 的姿態誤差會被放大成 5～8° 的 roll！' }, 'Number'),
    val({ type: 'kibo_judge_level', message0: '現在通知 %1 會拿到的等級', args0: [any('CP')], colour: C.judge,
      tooltip: '照評審規則算出的等級：三項取最差，3 = Lv3（10 分）、2 = Lv2（8 分）、1 = Lv1（5 分）、0 = 失敗。' }, 'Number'),

    // ---------------- 記錄 ----------------
    stmt({ type: 'kibo_log', message0: '🖨️ print 印出 %1', args0: [any('MSG')], colour: C.log,
      tooltip: 'rospy.loginfo / logwarn / logerr。比賽時 log 是你唯一看得到程式在做什麼的地方。' }),
  ];
  Blockly.common.defineBlocksWithJsonArray(defs);

  // 帽子積木（像 Scratch 的綠旗）
  Blockly.Blocks['kibo_on_start'] = {
    init() {
      this.jsonInit({ message0: '🚩 當 程式開始執行 時', message1: '%1', args1: [{ type: 'input_statement', name: 'DO' }], colour: C.event,
        tooltip: '收到 /ib2_user/start 時從這裡開始執行（官方範本的 __callback_start → __run_user_flow）。整個程式只能有一個。' });
      this.hat = 'cap';
    },
  };
  // 預設數字影子積木，讓積木拖出來就能用
  window.KIBO_SHADOWS = {
    kibo_find_cp: { ID: 1 }, kibo_notify_cp: { ID: 1 }, kibo_notify_cp_ok: { ID: 1 },
    kibo_pd_fly: { ID: 1, KP: 1, KD: 4.5 },
    kibo_send_wrench_xyz: { FX: 0, FY: 0, FZ: 0, TX: 0, TY: 0, TZ: 0 },
    kibo_list_at: { N: 1 }, kibo_idiv: { A: 7, B: 3 }, kibo_round_n: { X: 3.14159, N: 2 }, kibo_minmax: { A: 1, B: 2 }, kibo_cast: { X: 3.7 }, kibo_range: { A: 1, B: 5 }, kibo_slice: { A: 1, B: 3 }, kibo_cp_info: { N: 1 }, kibo_id_info: { ID: 1 }, kibo_move_to_id: { ID: 1 }, kibo_square: { X: 3 }, kibo_add3: { A: 1, B: 1, C: 1 }, kibo_wait: { SEC: 1 }, kibo_vec: { X: 0, Y: 0, Z: 0 }, kibo_vec_scale: { S: 1 }, kibo_vec_clamp: { MAX: 0.5 },
    kibo_quat: { X: 0, Y: 0, Z: 0, W: 1 }, kibo_quat_axis_angle: { DEG: 90 }, kibo_quat_slerp: { T: 0.5 },
  };
})();
