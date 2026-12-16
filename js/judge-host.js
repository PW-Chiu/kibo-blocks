// 排行榜頁用的「評分沙盒」：把模擬器的程式碼整包放進沙盒 iframe，在裡面跑學生的程式。
// - sandbox="allow-scripts"：不同來源，學生程式碰不到老師的登入資料。
// - CSP default-src 'none'：沙盒裡不能連網路，保密的題目傳不出去。
// - 每一份程式都用全新的沙盒，跑完就丟掉，學生之間不會互相影響。
(function () {
  const FILES = ['vendor/blockly/blockly_compressed.js', 'vendor/blockly/blocks_compressed.js', 'vendor/blockly/javascript_compressed.js',
    'vendor/blockly/python_compressed.js', 'vendor/blockly/msg/zh-hant.js', 'js/lang-tw.js', 'missions/missions.js', 'js/layouts.js', 'js/kmath.js',
    'js/sim.js', 'js/blocks.js', 'js/generators.js', 'js/runtime.js', 'js/judge.js'];
  let html = null;
  async function load() {
    const v = Date.now();
    const src = await Promise.all(FILES.map(async (f) => {
      const r = await fetch(f + '?v=' + v); if (!r.ok) throw new Error('讀不到 ' + f);
      return '<script>' + (await r.text()).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--') + '</' + 'script>';
    }));
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'">' +
      '</head><body>' + src.join('\n') + '</body></html>';
  }
  async function run(job) {
    if (!html) html = load().catch((e) => { html = null; throw e; });
    const doc = await html, id = Math.random().toString(36).slice(2);
    return new Promise((resolve) => {
      const f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts'); f.hidden = true; f.srcdoc = doc;
      const end = (d) => { clearTimeout(timer); window.removeEventListener('message', on); f.remove(); resolve(d); };
      const on = (e) => {
        if (e.source !== f.contentWindow) return;
        const d = e.data || {};
        if (d.kind === 'judge-ready') f.contentWindow.postMessage({ ...job, kind: 'judge', id }, '*');
        else if (d.kind === 'judged' && d.id === id) end(d);
      };
      const timer = setTimeout(() => end({ ok: false, error: '程式跑太久，評分逾時' }), 30000 + job.rounds.length * 30000);
      window.addEventListener('message', on);
      document.body.appendChild(f);
    });
  }
  window.KiboJudge = { run };
})();
