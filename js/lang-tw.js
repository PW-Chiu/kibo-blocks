// 把 Blockly 內建積木的文字改成台灣常用說法（參考台灣版 Scratch 的用語）
(function () {
  Object.assign(Blockly.Msg, {
    // 變數
    VARIABLES_SET: '將 %1 設為 %2',
    VARIABLES_GET_CREATE_SET: '建立「將 %1 設為」',
    VARIABLES_SET_CREATE_GET: '建立「%1」',
    MATH_CHANGE_TITLE: '將 %1 改變 %2',
    NEW_VARIABLE: '建立一個變數',
    NEW_VARIABLE_TITLE: '新變數的名稱：',
    RENAME_VARIABLE: '重新命名變數…',
    VARIABLE_ALREADY_EXISTS_FOR_A_PARAMETER: '已經有名為「%1」的變數，它是函式「%2」的參數。',
    // 控制
    CONTROLS_REPEAT_TITLE: '重複 %1 次',
    CONTROLS_REPEAT_INPUT_DO: '',
    CONTROLS_WHILEUNTIL_OPERATOR_WHILE: '重複執行 只要',
    CONTROLS_WHILEUNTIL_OPERATOR_UNTIL: '重複執行 直到',
    CONTROLS_WHILEUNTIL_INPUT_DO: '',
    CONTROLS_FOR_TITLE: '用 %1 從 %2 數到 %3，每次加 %4',
    CONTROLS_FOR_INPUT_DO: '',
    CONTROLS_FOREACH_TITLE: '對 %2 裡的每一個 %1',
    CONTROLS_FOREACH_INPUT_DO: '',
    CONTROLS_FLOW_STATEMENTS_OPERATOR_BREAK: '跳出迴圈',
    CONTROLS_FLOW_STATEMENTS_OPERATOR_CONTINUE: '直接跳到下一圈',
    CONTROLS_FLOW_STATEMENTS_WARNING: '注意：這個積木只能放在迴圈裡面。',
    CONTROLS_IF_MSG_IF: '如果',
    CONTROLS_IF_MSG_THEN: '那麼',
    CONTROLS_IF_MSG_ELSE: '否則',
    CONTROLS_IF_MSG_ELSEIF: '否則 如果',
    // 邏輯
    LOGIC_BOOLEAN_TRUE: '成立（True）',
    LOGIC_BOOLEAN_FALSE: '不成立（False）',
    LOGIC_NEGATE_TITLE: '%1 不成立',
    LOGIC_NULL: '空值（None）',
    LOGIC_OPERATION_AND: '而且',
    LOGIC_OPERATION_OR: '或',
    LOGIC_TERNARY_CONDITION: '如果',
    LOGIC_TERNARY_IF_TRUE: '成立時取',
    LOGIC_TERNARY_IF_FALSE: '不成立時取',
    // 數學
    MATH_RANDOM_FLOAT_TITLE_RANDOM: '隨機小數（0～1）',
    MATH_RANDOM_INT_TITLE: '隨機整數 %1 到 %2',
    MATH_CONSTRAIN_TITLE: '把 %1 限制在 %2 到 %3 之間',
    MATH_MODULO_TITLE: '%1 除以 %2 的餘數',
    MATH_ATAN2_TITLE: 'atan2 X:%1 Y:%2',
    MATH_IS_POSITIVE: '是正數',
    MATH_SINGLE_OP_ROOT: '平方根',
    MATH_ROUND_OPERATOR_ROUNDDOWN: '無條件捨去',
    MATH_ROUND_OPERATOR_ROUNDUP: '無條件進位',
    MATH_ONLIST_OPERATOR_SUM: '清單的總和',
    MATH_ONLIST_OPERATOR_MIN: '清單的最小值',
    MATH_ONLIST_OPERATOR_MAX: '清單的最大值',
    // 文字
    TEXT_JOIN_TITLE_CREATEWITH: '組合文字',
    TEXT_LENGTH_TITLE: '%1 的字數',
    TEXT_APPEND_TITLE: '在文字 %1 後面接上 %2',
    TEXT_REPLACE_MESSAGE0: '把 %3 裡的 %1 換成 %2',
    TEXT_COUNT_MESSAGE0: '%1 在 %2 裡出現幾次',
    TEXT_CHANGECASE_OPERATOR_UPPERCASE: '變成大寫',
    TEXT_CHANGECASE_OPERATOR_LOWERCASE: '變成小寫',
    TEXT_CHANGECASE_OPERATOR_TITLECASE: '每個字的字首大寫',
    TEXT_TRIM_OPERATOR_BOTH: '去掉前後空格',
    TEXT_TRIM_OPERATOR_LEFT: '去掉前面空格',
    TEXT_TRIM_OPERATOR_RIGHT: '去掉後面空格',
    LISTS_SPLIT_LIST_FROM_TEXT: '把文字分成清單',
    LISTS_SPLIT_TEXT_FROM_LIST: '把清單接成文字',
    LISTS_SPLIT_WITH_DELIMITER: '用分隔符號',
    // 清單
    LISTS_CREATE_EMPTY_TITLE: '空的清單',
    LISTS_CREATE_WITH_INPUT_WITH: '建立清單，內容為',
    LISTS_LENGTH_TITLE: '%1 有幾項',
    LISTS_ISEMPTY_TITLE: '%1 是空的',
    LISTS_INLIST: '清單',
    LISTS_GET_INDEX_INPUT_IN_LIST: '從',
    LISTS_SET_INDEX_INPUT_IN_LIST: '',
    LISTS_GET_SUBLIST_INPUT_IN_LIST: '清單',
    LISTS_GET_INDEX_GET: '取得',
    LISTS_GET_INDEX_GET_REMOVE: '取出並刪除',
    LISTS_GET_INDEX_REMOVE: '刪除',
    LISTS_GET_INDEX_FROM_START: '第',
    LISTS_GET_INDEX_FROM_END: '倒數第',
    LISTS_GET_INDEX_FIRST: '第一項',
    LISTS_GET_INDEX_LAST: '最後一項',
    LISTS_GET_INDEX_RANDOM: '隨機一項',
    LISTS_GET_INDEX_TAIL: '',
    ORDINAL_NUMBER_SUFFIX: '項', // 只有「第 n」後面才會出現，不會變成「第一項 項」
    LISTS_SET_INDEX_SET: '把',
    LISTS_SET_INDEX_INSERT: '在',
    LISTS_SET_INDEX_INPUT_TO: '改成',
    LISTS_INDEX_OF_FIRST: '排第幾',
    LISTS_INDEX_OF_LAST: '最後一次排第幾',
    LISTS_REVERSE_MESSAGE0: '反轉 %1',
    LISTS_SORT_ORDER_ASCENDING: '由小到大',
    LISTS_SORT_ORDER_DESCENDING: '由大到小',
    LISTS_SORT_TITLE: '把 %3 %1 %2 排序',
    LISTS_REPEAT_TITLE: '把 %1 重複 %2 次做成清單',
    // 函式（自訂積木）
    PROCEDURES_DEFNORETURN_TITLE: '定義',
    PROCEDURES_DEFRETURN_TITLE: '定義',
    PROCEDURES_DEFNORETURN_PROCEDURE: '做某件事',
    PROCEDURES_DEFRETURN_PROCEDURE: '算出某個值',
    PROCEDURES_DEFRETURN_RETURN: '回傳',
    PROCEDURES_BEFORE_PARAMS: '參數：',
    PROCEDURES_CALL_BEFORE_PARAMS: '參數：',
    PROCEDURES_MUTATORCONTAINER_TITLE: '參數',
    PROCEDURES_MUTATORARG_TITLE: '參數名稱：',
    PROCEDURES_ALLOW_STATEMENTS: '允許放積木',
    PROCEDURES_IFRETURN_WARNING: '注意：這個積木只能放在函式定義裡面。',
    PROCEDURES_HIGHLIGHT_DEF: '找到函式定義',
    PROCEDURES_DEFNORETURN_COMMENT: '',
    PROCEDURES_DEFRETURN_COMMENT: '',
    // 右鍵選單
    ADD_COMMENT: '加入註解',
    REMOVE_COMMENT: '移除註解',
    DUPLICATE_BLOCK: '複製',
    DELETE_BLOCK: '刪除積木',
    DELETE_X_BLOCKS: '刪除 %1 個積木',
    DELETE_ALL_BLOCKS: '要刪除全部 %1 個積木嗎？',
    CLEAN_UP: '整理積木',
    COLLAPSE_BLOCK: '收合積木',
    COLLAPSE_ALL: '收合全部積木',
    EXPAND_BLOCK: '展開積木',
    EXPAND_ALL: '展開全部積木',
    DISABLE_BLOCK: '停用積木',
    ENABLE_BLOCK: '啟用積木',
    INLINE_INPUTS: '輸入排成一行',
    EXTERNAL_INPUTS: '輸入分行排列',
    HELP: '說明',
    UNDO: '復原',
    REDO: '重做',
  });

  // 清單積木：內建的詞序是英文的，這裡改成中文唸得順的順序。
  // 輸入和欄位的名稱都不變，所以以前存的專案照樣能開。
  const B = Blockly.Blocks;
  // 「終點 在 未走清單 排第幾」
  B.lists_indexOf.init = function () {
    this.setStyle('list_blocks');
    this.setOutput(true, 'Number');
    this.appendValueInput('FIND');
    this.appendValueInput('VALUE').setCheck('Array').appendField('在');
    this.appendDummyInput().appendField(new Blockly.FieldDropdown([[Blockly.Msg.LISTS_INDEX_OF_FIRST, 'FIRST'], [Blockly.Msg.LISTS_INDEX_OF_LAST, 'LAST']]), 'END');
    this.setInputsInline(true);
    this.setTooltip('找出這個東西在清單裡排第幾（從 1 開始數）。找不到時是 0。');
  };
  // 「從 未走清單 刪除 第 1 項」
  const getInit = B.lists_getIndex.init;
  B.lists_getIndex.init = function () {
    getInit.call(this);
    this.setTooltip(() => ({
      GET: '看看清單裡的這一項是什麼，清單不會變。',
      GET_REMOVE: '把這一項拿出來用，同時從清單裡刪掉。',
      REMOVE: '把這一項從清單裡刪掉。',
    }[this.getFieldValue('MODE')] + '位置從 1 開始數。'));
  };
  // 「路線 裡 把 第 1 項 改成 X」／「路線 裡 在 最後一項 的後面加入 X」
  const setInit = B.lists_setIndex.init;
  B.lists_setIndex.init = function () {
    setInit.call(this);
    const mode = this.getField('MODE'), where = this.getField('WHERE');
    mode.getParentInput().insertFieldAt(0, '裡');
    const label = this.getInput('TO').fieldRow[0];
    const word = (m, w) => label.setValue(m === 'SET' ? '改成' : w === 'LAST' ? '的後面加入' : '的前面加入');
    const oldWhere = where.getValidator();
    mode.setValidator((v) => { word(v, where.getValue()); });
    where.setValidator(function (v) { word(mode.getValue(), v); return oldWhere ? oldWhere.call(this, v) : undefined; });
    word(mode.getValue(), where.getValue());
    this.setTooltip(() => (mode.getValue() === 'SET' ? '把清單裡的這一項換成別的內容。' : '在清單裡多加一項。') + '位置從 1 開始數。');
  };
})();
