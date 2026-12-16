// 手機／平板的觸控規則（和 iPhone 主畫面一樣）：
//   - 手指滑動 → 只移動畫面，就算碰到積木也不會拖走它
//   - 點一下積木 → 和平常一樣（改數字、開下拉選單、選取）
//   - 已經選中（有黃框）的積木 → 按下去就直接能拖
//   - 按住沒選中的積木不動約 0.3 秒 → 選中它（亮起黃框），接著就能拖動
//   - 按住選中的積木一秒以上、沒移動就放開 → 跳出選單（複製、刪除…）
//   - 兩指縮放 → 照原本的方式
// 滑鼠操作完全不受影響。
(function () {
  const ws = window.KiboWS;
  if (!ws) return;
  const svg = ws.getParentSvg();
  const HOLD_MS = 320, MOVE_PX = 12, MENU_MS = 900;
  const area = ws.getInjectionDiv();
  let press = null;   // 目前這根手指的狀態
  let passing = false; // 正在把事件交還給 Blockly

  function blockAt(target) {
    const el = target && target.closest ? target.closest('[data-id]') : null;
    return el ? ws.getBlockById(el.getAttribute('data-id')) : null;
  }
  // 把一個觸控事件「重新送給」Blockly 處理
  function replay(type, target, x, y, id) {
    passing = true;
    try {
      target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: true,
        clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, composed: true }));
    } finally { passing = false; }
  }
  function cancelPress() { if (press) { clearTimeout(press.timer); press = null; } }

  // ---- 讓拖曳不會中途斷掉 ----
  let held = null; // 交給 Blockly 的那根手指：{ id, x, y, t, moved, menu }
  const onBlocks = (t) => !!(t && t.closest && area.contains(t) && (t.closest('.blocklyDraggable') || t.classList.contains('blocklyMainBackground')));
  // Blockly 按住 0.75 秒會跳選單並取消拖曳，積木就拉不動了 → 關掉那個計時，改成「放開時」才跳選單
  function handOver(e, menu) {
    held = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), moved: false, menu };
    Blockly.Touch.longStop();
    // 拖曳時 Blockly 會搬動或藏起手指底下的積木，iPad 會因此收不到後面的移動 → 改由整個工作區接收
    try { area.setPointerCapture(e.pointerId); } catch (_) {}
  }
  // 上一次觸控沒有正常結束（漏掉「放開」）→ 清乾淨，不然之後怎麼按都沒反應
  function resetStale() {
    cancelPress(); held = null;
    const sel = Blockly.common.getSelected();
    ws.cancelCurrentGesture();
    Blockly.Touch.clearTouchIdentifier();
    if (sel && !(sel.isDisposed && sel.isDisposed()) && Blockly.common.getSelected() !== sel) Blockly.common.setSelected(sel);
  }
  window.addEventListener('pointerdown', (e) => {
    if (passing || e.pointerType === 'mouse' || !area.contains(e.target)) return;
    if (!e.isPrimary) return; // isPrimary = 螢幕上沒有別根手指
    const stuck = ws.isDragging(); // 積木還卡在拖曳中：清掉時它會搬家，所以這次「按下」要重新送一次
    resetStale();
    if (stuck) {
      e.stopImmediatePropagation(); e.preventDefault();
      const t = document.elementFromPoint(e.clientX, e.clientY);
      if (t) t.dispatchEvent(new PointerEvent('pointerdown', { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true,
        clientX: e.clientX, clientY: e.clientY, button: 0, buttons: 1, bubbles: true, cancelable: true, composed: true }));
    }
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && (held || press)) resetStale(); });
  // Blockly 處理完「按下」之後（冒泡階段）接手；Blockly 會擋住冒泡，所以在下一個 microtask 做
  window.addEventListener('pointerdown', (e) => {
    if (passing || e.pointerType === 'mouse' || !onBlocks(e.target)) return;
    const b = blockAt(e.target), ev = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY };
    setTimeout(() => { if (!press && ws.getGesture(null) && !held && e.isPrimary) handOver(ev, !!b); }, 0);
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (held && e.pointerId === held.id && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 5) held.moved = true;
  }, true);
  window.addEventListener('pointerup', (e) => {
    if (passing || !held || e.pointerId !== held.id) return;
    const h = held; held = null;
    const g = ws.getGesture(null);
    if (h.menu && !h.moved && Date.now() - h.t >= MENU_MS && g && !g.isDragging()) {
      e.stopPropagation(); e.preventDefault();
      g.handleRightClick(e);
    } else if (h.hold && !h.moved) { // 只是按住選中就放開：維持選中就好，不要跳出數字鍵盤
      e.stopPropagation(); e.preventDefault();
      ws.cancelCurrentGesture();
    }
  }, true);
  window.addEventListener('pointercancel', (e) => { if (held && e.pointerId === held.id) held = null; }, true);

  svg.addEventListener('pointerdown', (e) => {
    if (passing || e.pointerType !== 'touch') return;
    if (press) { cancelPress(); return; } // 第二根手指：放棄，交給 Blockly 縮放
    const block = blockAt(e.target);
    if (!block || block.isInFlyout) return; // 空白處：Blockly 自己會移動畫面
    let own = block; while (own && own.isShadow() && own.getParent()) own = own.getParent(); // 數字格屬於外面那塊
    if (Blockly.common.getSelected() === own) return; // 已選中：直接交給 Blockly 拖動
    e.stopPropagation(); e.preventDefault(); // 先攔下來，看是滑動、點一下、還是按住
    const p = { id: e.pointerId, target: e.target, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      sx: ws.scrollX, sy: ws.scrollY, mode: 'wait', block: own };
    p.timer = setTimeout(() => {
      if (press !== p || p.mode !== 'wait') return;
      // 按住夠久 → 交給 Blockly 開始拖積木
      p.mode = 'drag';
      Blockly.common.setSelected(p.block);
      if (navigator.vibrate) navigator.vibrate(15);
      replay('pointerdown', p.target, p.x, p.y, p.id);
      press = null;
      handOver({ pointerId: p.id, clientX: p.x, clientY: p.y }, true);
      held.hold = true;
    }, HOLD_MS);
    press = p;
  }, true);

  window.addEventListener('pointermove', (e) => {
    if (passing || !press || e.pointerId !== press.id) return;
    const p = press;
    p.x = e.clientX; p.y = e.clientY;
    const dx = p.x - p.x0, dy = p.y - p.y0;
    if (p.mode === 'wait' && Math.hypot(dx, dy) >= MOVE_PX) { p.mode = 'pan'; clearTimeout(p.timer); }
    if (p.mode === 'pan') { ws.scroll(p.sx + dx, p.sy + dy); e.preventDefault(); e.stopPropagation(); }
  }, { capture: true, passive: false });

  function end(e) {
    if (passing || !press || e.pointerId !== press.id) return;
    const p = press; cancelPress();
    e.stopPropagation();
    if (p.mode === 'wait' && e.type === 'pointerup') { // 點一下 → 照平常的點擊處理
      replay('pointerdown', p.target, p.x0, p.y0, p.id);
      replay('pointerup', p.target, p.x0, p.y0, p.id);
    }
  }
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
  // ---- 點選積木後，旁邊出現「複製」按鈕（平板沒有 Ctrl+C、也沒有右鍵） ----
  const host = document.getElementById('blocklyDiv'), btn = document.createElement('button');
  btn.id = 'dupBtn'; btn.hidden = true; btn.textContent = '📋 複製'; btn.title = '複製這塊積木';
  host.appendChild(btn);
  let touching = false, fingerDown = false, queued = false;
  function placeBtn() {
    queued = false;
    const b = touching && !fingerDown && !ws.isDragging() && !Blockly.WidgetDiv.isVisible() && !Blockly.DropDownDiv.isVisible() && Blockly.common.getSelected();
    if (!b || b.workspace !== ws || b.type === 'kibo_on_start' || !b.getRootBlock || b.isShadow() || !b.isDeletable() || !b.isMovable() || !b.isDuplicatable()) { btn.hidden = true; return; }
    const h = host.getBoundingClientRect(), r = b.pathObject.svgPath.getBoundingClientRect();
    const tb = ws.getToolbox(), left = (tb ? tb.getWidth() : 0) + 6;
    if (r.bottom < h.top || r.top > h.bottom || r.right < h.left + left || r.left > h.right) { btn.hidden = true; return; } // 積木不在畫面上
    btn.hidden = false;
    const w = btn.offsetWidth, ht = btn.offsetHeight;
    // 放在積木右邊；放不下就放上面，再不行就貼著邊
    let x = r.right - h.left + 10, y = r.top - h.top;
    if (x + w > h.width - 6) { x = r.right - h.left - w; y = r.top - h.top - ht - 10; }
    btn.style.left = Math.max(left, Math.min(x, h.width - w - 6)) + 'px';
    btn.style.top = Math.max(6, Math.min(y, h.height - ht - 6)) + 'px';
    btn._id = b.id;
  }
  const refreshBtn = () => { if (!queued) { queued = true; setTimeout(placeBtn, 30); } };
  window.addEventListener('pointerdown', (e) => {
    if (passing || btn.contains(e.target)) return;
    touching = e.pointerType !== 'mouse'; fingerDown = true; btn.hidden = true;
  }, true);
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => { fingerDown = false; setTimeout(refreshBtn, 50); }, true);
  ws.addChangeListener(refreshBtn);
  btn.addEventListener('pointerdown', (e) => e.preventDefault()); // 不要搶走選取
  btn.onclick = () => {
    const b = ws.getBlockById(btn._id), data = b && b.toCopyData(); if (!data) return;
    Blockly.Events.setGroup(true);
    const c = Blockly.clipboard.paste(data, ws);
    Blockly.Events.setGroup(false);
    if (c) { Blockly.common.setSelected(c); c.bringToFront(); } // 選中新的那塊、放到最上層，直接就能拖走
    refreshBtn();
  };
})();
