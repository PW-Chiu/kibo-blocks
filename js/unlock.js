// 老師專用：Python 匯出功能平常鎖住。網址後面加上 #unlock 並輸入密碼才會打開。
// 模板是用密碼加密的（AES-256-GCM），沒有密碼就算看得到這個檔案也解不開。
(function () {
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function decrypt(pw) {
    const e = await (await fetch('js/pytemplate.enc.json', { cache: 'no-store' })).json();
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(e.salt), iterations: e.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(e.iv) }, key, b64(e.data)));
  }
  async function unlock() {
    if (!window.crypto || !crypto.subtle) { alert('這個網址不能解鎖（請用 https 網址或 localhost 開啟）。'); return; }
    const pw = prompt('請輸入老師密碼：');
    if (!pw) return;
    let src;
    try { src = await decrypt(pw.trim()); } catch (_) { alert('密碼不對。'); return; }
    const s = document.createElement('script');
    s.src = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    s.onload = () => {
      document.getElementById('btnPy').hidden = false;
      document.querySelector('[data-tab="code"]').hidden = false;
      history.replaceState(null, '', location.pathname + location.search);
    };
    document.head.appendChild(s);
  }
  function check() { if (location.hash === '#unlock') unlock(); }
  window.addEventListener('hashchange', check);
  window.addEventListener('load', () => setTimeout(check, 300));
})();
