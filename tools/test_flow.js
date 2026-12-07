const path = require('path');
const cdp = require('./cdp.js');
const sleep = cdp.sleep;

const ROOT = path.resolve(__dirname, '..');
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');

(async () => {
  const { proc, target } = await cdp.launch({
    port: 9414, url: URL, width: 430, height: 900, profile: path.join(ROOT, '_work', '.edge-flow'),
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

  // 首页：倒计时 + 每日一句（英文 + 中文出处 + 可换）
  await cdp.evaluate(c, "APP.screen='home'; APP.session=null; render();");
  await sleep(300);
  await ev('quote.en', "document.querySelector('.cet-quote').textContent");
  await ev('quote.cn', "document.querySelector('.cet-quote-cn').textContent");
  await ev('quote.swap', "(()=>{const a=document.querySelector('.cet-quote').textContent;document.querySelector('[data-quote]').click();const b=document.querySelector('.cet-quote').textContent;return {changed:a!==b, now:b}})()");
  await cdp.shot(c, path.join(ROOT, 'docs', 'mobile-home.png'));

  // 造一些生词
  await cdp.evaluate(c, "for(let i=0;i<6;i++){const st=statOf(i);st.nb=true;st.nbAt=Date.now()-i*86400000;st.d.w=2;saveState();} APP.screen='notebook'; render();");
  await sleep(250);

  // 今天筛选 / 取消
  await ev('nb.total', "document.querySelectorAll('.nb-item').length");
  await cdp.evaluate(c, "document.querySelectorAll('[data-day]')[0].click()");
  await sleep(200);
  await ev('nb.afterToday', "({n:document.querySelectorAll('.nb-item').length, on:document.querySelectorAll('.daychip.on').length})");
  await cdp.evaluate(c, "document.querySelectorAll('[data-day]')[0].click()");
  await sleep(200);
  await ev('nb.afterToggleOff', "({n:document.querySelectorAll('.nb-item').length, on:document.querySelectorAll('.daychip.on').length})");

  // 日历
  await cdp.evaluate(c, "document.querySelector('[data-cal-toggle]').click()");
  await sleep(250);
  await ev('cal.open', "!!document.querySelector('.cal-pop')");
  await ev('cal.futureDisabled', "(()=>{const cells=[...document.querySelectorAll('.cal-cell')];return {total:cells.length, off:cells.filter(x=>x.classList.contains('off')).length}})()");
  await cdp.shot(c, path.join(ROOT, 'docs', 'mobile-calendar.png'));
  await cdp.evaluate(c, "(()=>{const b=[...document.querySelectorAll('[data-cal-day]')];b[b.length-1].click();})()");
  await sleep(250);
  await ev('cal.picked', "({label:document.querySelector('[data-cal-toggle]').innerText, n:document.querySelectorAll('.nb-item').length})");

  // 默写：答错
  await ev('dict.setup', "(()=>{const id=VOCAB.findIndex(w=>w.word==='punctual');APP.session={mode:'dict',ids:[id],i:0,correct:0,wrong:0,skipped:0,records:[],startedAt:Date.now(),answered:false,hinted:false,selected:{}};APP.screen='dict';render();return VOCAB[id].word})()");
  await sleep(200);
  await cdp.evaluate(c, "(()=>{const el=document.getElementById('answer');el.value='punct Al';el.dispatchEvent(new Event('input'));document.querySelector('[data-act=\"submit\"]').click();})()");
  await sleep(300);
  await ev('dict.wrong', "({cls:document.querySelector('.answer-input').className, bad:document.querySelectorAll('.slot.bad').length, ok:document.querySelectorAll('.slot.ok').length})");
  await cdp.shot(c, path.join(ROOT, 'docs', 'mobile-dict-wrong.png'));

  // 词义：不会 → 不应自动跳题
  await cdp.evaluate(c, "(()=>{const id=VOCAB.findIndex(w=>w.word==='key');APP.session={mode:'mean',ids:[id,id],i:0,correct:0,wrong:0,skipped:0,records:[],startedAt:Date.now(),answered:false,hinted:false,selected:{}};APP.screen='mean';APP.session.q=null;render();document.querySelector('[data-act=\"dunno\"]').click();})()");
  await sleep(400);
  await ev('mean.dunno', "({fb:document.querySelector('.feedback').className, ex:!!document.querySelector('.explain'), items:document.querySelectorAll('.ex-item').length})");
  await sleep(1600);
  await ev('mean.stayAfterDunno', "({i:APP.session.i, answered:APP.session.answered, screen:APP.screen})");
  await cdp.evaluate(c, "document.querySelector('.explain').scrollIntoView({block:'start'})");
  await sleep(250);
  await cdp.shot(c, path.join(ROOT, 'docs', 'mobile-explain.png'));

  // 结果页
  await ev('result', "(()=>{APP.session=null;APP.screen='result';const s={mode:'mean',ids:[0,1,2],i:2,correct:1,wrong:2,skipped:0,records:[{id:0,result:'ok'},{id:1,result:'err',chosen:[0],correct:[0]},{id:2,result:'dunno',chosen:[],correct:[1],correctTexts:['x']}],startedAt:Date.now(),answered:true,hinted:false,selected:{}};APP.session=s;render();return document.querySelectorAll('.wrow').length})()");
  await cdp.shot(c, path.join(ROOT, 'docs', 'result.png'));

  out.push('ERRORS => ' + JSON.stringify(errs.slice(0, 5)));
  console.log(out.join('\n'));
  c.close();
  proc.kill();
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
