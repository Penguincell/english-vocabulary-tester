const path = require('path');
const cdp = require('./cdp.js');
const sleep = cdp.sleep;

const ROOT = path.resolve(__dirname, '..');
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');

(async () => {
  const { proc, target } = await cdp.launch({
    port: 9431, url: URL, width: 430, height: 900, profile: path.join(ROOT, '_work', '.edge-pack'),
  });
  const page = (target.find((t) => t.type === 'page') || target[0]).webSocketDebuggerUrl;
  const c = await cdp.connect(page);
  const errs = [];
  c.on((ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push(m.params.entry.text);
  });
  await c.send('Runtime.enable');
  await c.send('Log.enable');
  await c.send('Page.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
  await c.send('Page.reload', { ignoreCache: true });
  await sleep(1200);

  const out = [];
  const ev = async (label, expr) => {
    const v = await cdp.evaluate(c, expr);
    out.push(label + ' => ' + JSON.stringify(v));
    return v;
  };

  await cdp.evaluate(c, "for(let i=0;i<3;i++){const st=statOf(i);st.nb=true;st.nbAt=Date.now();saveState();} APP.screen='notebook'; render();");
  await sleep(300);
  await ev('nb.buttons', "[...document.querySelectorAll('.nb-ai button')].map(b=>b.textContent)");
  await cdp.evaluate(c, "window.__saved=null; const old=URL.createObjectURL; URL.createObjectURL=function(b){return 'blob:x';}; HTMLAnchorElement.prototype.click=function(){window.__saved=this.download;}; document.querySelector('[data-act=\"export-todo\"]').click();");
  await sleep(300);
  await ev('export.file', "window.__saved");
  await ev('toast', "(document.querySelector('#toast')||{}).textContent");

  // 模拟导入：直接把 localStorage 写进去，看解析是否切换
  await cdp.evaluate(c, "localStorage.setItem('cet4-logic-extra', JSON.stringify({punctual:{core:'导入测试核心',s:[{n:'A'},{n:'B'}]}}));" +
    "(()=>{const id=VOCAB.findIndex(w=>w.word==='punctual');APP.session={mode:'mean',ids:[id],i:0,correct:0,wrong:0,skipped:0,records:[],startedAt:Date.now(),answered:false,hinted:false,selected:{}};APP.screen='mean';APP.session.q=null;render();document.querySelector('[data-act=\"dunno\"]').click();})()");
  await sleep(400);
  await ev('import.effect', "(document.querySelector('.ex-core')||{}).innerText");

  out.push('ERRORS => ' + JSON.stringify(errs.slice(0, 5)));
  console.log(out.join('\n'));
  c.close();
  proc.kill();
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
