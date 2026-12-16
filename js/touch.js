// 手機／平板的觸控規則（和 iPhone 主畫面一樣）：
//   - 手指滑動 → 只移動畫面，就算碰到積木也不會拖走它
//   - 點一下積木 → 和平常一樣（改數字、開下拉選單、選取）
//   - 已經選中（有黃框）的積木 → 按下去就直接能拖
//   - 按住沒選中的積木不動約 0.3 秒 → 選中它（亮起黃框），接著就能拖動
//   - 繼續按住不動（總共約半秒）→ 跳出選單（複製、刪除…）；這時手指一移動，選單就收起來、改成拖動
//   - 兩指靠攏縮小、分開放大，兩指一起移動可以搬畫面；手指按在積木上也可以
// 滑鼠操作完全不受影響。
(function () {
  const ws = window.KiboWS;
  if (!ws) return;
  const svg = ws.getParentSvg();
  const HOLD_MS = 320, MOVE_PX = 12, MENU_MS = 500, MENU_AFTER_HOLD_MS = 200;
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
  function handOver(e, menu, hold) {
    const h = held = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, hold, shown: false };
    Blockly.Touch.longStop();
    if (menu) h.timer = setTimeout(() => {
      const b = Blockly.common.getSelected();
      if (held !== h || h.moved || ws.isDragging() || !b || !b.showContextMenu) return;
      h.shown = true;
      // 選單開在手指旁邊，放開時才不會誤按到
      b.showContextMenu(new PointerEvent('pointerdown', { clientX: h.x + 24, clientY: h.y + 12 }));
      if (navigator.vibrate) navigator.vibrate(15);
    }, hold ? MENU_AFTER_HOLD_MS : MENU_MS);
    // 拖曳時 Blockly 會搬動或藏起手指底下的積木，iPad 會因此收不到後面的移動 → 改由整個工作區接收
    try { area.setPointerCapture(e.pointerId); } catch (_) {}
  }
  // 上一次觸控沒有正常結束（漏掉「放開」）→ 清乾淨，不然之後怎麼按都沒反應
  function resetStale() {
    cancelPress(); if (held) clearTimeout(held.timer); held = null;
    const sel = Blockly.common.getSelected();
    ws.cancelCurrentGesture();
    Blockly.Touch.clearTouchIdentifier();
    if (sel && !(sel.isDisposed && sel.isDisposed()) && Blockly.common.getSelected() !== sel) Blockly.common.setSelected(sel);
  }

  // ---- 兩指縮放：靠攏縮小、分開放大，兩指中間的位置不會跑掉 ----
  const fingers = new Map(); // 按在積木區的手指
  let pinch = null;
  const inWs = (t) => !!(t && t.closest && svg.contains(t) && !t.closest('.blocklyFlyout, .blocklyTrash, .blocklyZoom'));
  const span = () => { const [a, b] = [...fingers.values()]; return { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const ctm = () => ws.getCanvas().getScreenCTM(); // 工作區座標 → 螢幕座標：x × a + e、y × d + f
  window.addEventListener('pointerdown', (e) => {
    if (passing || e.pointerType !== 'touch') return;
    if (e.isPrimary) { fingers.clear(); pinch = null; }
    if (!inWs(e.target)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size < 2) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const g = ws.getGesture(null), dragger = g && g.getCurrentDragger();
    if (fingers.size > 2 || (dragger && dragger === g.dragger)) { fingers.delete(e.pointerId); return; } // 正在拖積木：第二根手指不理它
    resetStale(); Blockly.hideChaff();
    const s = span(), m = ctm();
    pinch = { d: s.d, scale: ws.scale, x: (s.x - m.e) / m.a, y: (s.y - m.f) / m.d };
  }, true);
  window.addEventListener('pointermove', (e) => {
    const f = !passing && fingers.get(e.pointerId); if (!f) return;
    f.x = e.clientX; f.y = e.clientY;
    if (!pinch) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const s = span();
    ws.setScale(pinch.scale * s.d / pinch.d);
    const m = ctm();
    ws.scroll(ws.scrollX + s.x - (pinch.x * m.a + m.e), ws.scrollY + s.y - (pinch.y * m.d + m.f));
  }, { capture: true, passive: false });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, (e) => {
    if (passing || !fingers.delete(e.pointerId)) return;
    if (pinch) { e.stopImmediatePropagation(); fingers.clear(); pinch = null; }
  }, true);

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
    if (passing || !held || e.pointerId !== held.id || held.moved) return;
    const d = Math.hypot(e.clientX - held.x, e.clientY - held.y);
    if (held.shown && d <= MOVE_PX) { e.stopPropagation(); return; } // 選單開著時，手指微微晃動不算
    if (d <= 5) return;
    held.moved = true;
    if (held.shown) { const b = Blockly.common.getSelected(); Blockly.ContextMenu.hide(); if (b && Blockly.common.getSelected() !== b) Blockly.common.setSelected(b); }
  }, true);
  window.addEventListener('pointerup', (e) => {
    if (passing || !held || e.pointerId !== held.id) return;
    const h = held; held = null;
    clearTimeout(h.timer);
    if ((h.hold || h.shown) && !h.moved) { // 只是按住選中或叫出選單：不要當成點擊，不然會跳出數字鍵盤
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
      handOver({ pointerId: p.id, clientX: p.x, clientY: p.y }, true, true);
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

  // 選單的「複製」：複製完選中新的那塊，直接就能拖走（原本會留在舊的那塊）
  const dup = Blockly.ContextMenuRegistry.registry.getItem('blockDuplicate');
  if (dup) dup.callback = (scope) => {
    const data = scope.block && scope.block.toCopyData(); if (!data) return;
    const c = Blockly.clipboard.paste(data, scope.block.workspace);
    if (c) setTimeout(() => { if (!c.isDisposed()) { Blockly.common.setSelected(c); c.bringToFront(); } }, 0);
  };
})();
