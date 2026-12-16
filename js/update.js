// 🔄 老師更新了網頁：每分鐘（和切回這個分頁時）檢查一次版本，有新版就在上方提示「更新」。
(function () {
  if (!window.KIBO_VERSION || window.KIBO_VERSION === 'dev') return;
  let shown = false;
  function banner() {
    if (shown) return; shown = true;
    const d = document.createElement('div'); d.id = 'updBar';
    d.innerHTML = '🔄 老師更新了網頁！按「更新」換成新版（現在的積木會不見，需要的話先按 💾 存檔）。 <button id="updGo">更新</button> <button id="updLater">等一下</button>';
    document.body.prepend(d);
    document.getElementById('updGo').onclick = () => { window.KiboUpdating = true; location.reload(); };
    document.getElementById('updLater').onclick = () => { d.remove(); shown = false; };
  }
  async function check() {
    try {
      const d = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json();
      if (d.v && d.v !== window.KIBO_VERSION) banner();
    } catch (_) {}
  }
  setInterval(check, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();
