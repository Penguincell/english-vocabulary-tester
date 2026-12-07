const path = require('path');
const cdp = require('./cdp.js');
const sleep = cdp.sleep;

const ROOT = path.resolve(__dirname, '..');
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/');
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);
const TAG = process.env.TAG || 'mobile';

(async () => {
  const { proc, target } = await cdp.launch({
    port: 9411, url: URL, width: W, height: H, profile: path.join(ROOT, '_work', '.edge-run'),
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
  await c.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: W < 600 });
  await c.send('Page.reload', { ignoreCache: true });
  await sleep(1200);

  const out = [];
  const ev = async (label, expr) => {
    const v = await cdp.evaluate(c, expr);
    out.push(label + ' => ' + JSON.stringify(v));
    return v;
  };

  await cdp.evaluate(c, "document.querySelector('[data-book=\"cet4\"]').click()");
  await sleep(300);
  await ev('home.overflow', '({sw:document.documentElement.scrollWidth, iw:window.innerWidth, ok:document.documentElement.scrollWidth<=window.innerWidth+1})');
  await ev('home.cet', "document.querySelector('.cet-card').innerText.replace(/\\n/g,' | ')");
  await cdp.shot(c, path.join(ROOT, 'docs', TAG + '-home.png'));

  // 词义：找一个 4 义项的词
  await ev('mean.pick', "(()=>{const w=VOCAB.find(x=>x.senses.length===4);APP.session=null;APP.screen='mean';startSession('mean');APP.session.ids=[w.id];APP.session.i=0;APP.session.q=null;render();return w.word})()");
  await sleep(300);
  await ev('mean.opts', "({n:document.querySelectorAll('.opt').length, correct:APP.session.q.options.filter(o=>o.correct).length, all:APP.session.q.allCount})");
  await ev('mean.wordFit', "(()=>{const b=document.querySelector('.word-head .big');return {fs:getComputedStyle(b).fontSize, fits:b.scrollWidth<=b.parentElement.clientWidth+1}})()");
  await cdp.shot(c, path.join(ROOT, 'docs', TAG + '-mean.png'));

  // 故意选错：只选第一个干扰项
  await cdp.evaluate(c, "(()=>{const q=APP.session.q;const wrong=q.options.findIndex(o=>!o.correct);APP.session.selected[wrong]=true;render();document.querySelector('[data-act=\"submit\"]').click();})()");
  await sleep(400);
  await ev('mean.explain.len', "document.querySelector('.explain') ? document.querySelector('.explain').innerText.length : -1");
  await ev('mean.explain.text', "document.querySelector('.explain').innerText.replace(/\\n+/g,' | ')");
  await cdp.evaluate(c, "document.querySelector('.explain').scrollIntoView({block:'center'})");
  await sleep(300);
  await cdp.shot(c, path.join(ROOT, 'docs', TAG + '-explain.png'));

  // 默写：最长词
  await ev('dict.longest', "(()=>{const ids=VOCAB.map((w,i)=>[w.word.length,i]).sort((a,b)=>b[0]-a[0]);const id=ids[0][1];APP.session={mode:'dict',ids:[id],i:0,correct:0,wrong:0,skipped:0,records:[],startedAt:Date.now(),answered:false,hinted:true,selected:{}};APP.screen='dict';render();const b=document.getElementById('slots');return {word:VOCAB[id].word,n:b.children.length,wrap:b.scrollWidth<=b.clientWidth+1,fs:getComputedStyle(b.children[0]).fontSize}})()");
  await cdp.shot(c, path.join(ROOT, 'docs', TAG + '-dict-long.png'));

  // 默写：普通词 + 判错态
  await ev('dict.sample', "(()=>{const id=VOCAB.findIndex(w=>w.word.length===8);APP.session={mode:'dict',ids:[id],i:0,correct:0,wrong:0,skipped:0,records:[],startedAt:Date.now(),answered:false,hinted:false,selected:{}};APP.screen='dict';render();return VOCAB[id].word})()");
  await sleep(200);
  await cdp.evaluate(c, "(()=>{const el=document.getElementById('answer');el.value='abcdefgh';el.dispatchEvent(new Event('input'));})()");
  await sleep(150);
  await cdp.shot(c, path.join(ROOT, 'docs', TAG + '-dict.png'));

  // 生词本
  await cdp.evaluate(c, "for(let i=0;i<5;i++){const st=statOf(i);st.nb=true;st.nbAt=Date.now()-i*86400000;st.d.w=2;saveState();} APP.session=null; APP.screen='notebook'; render();");
  await sleep(300);
  await ev('nb.chips', "[...document.querySelectorAll('.daychip')].map(x=>x.innerText.replace(/\\n/g,' '))");
  await cdp.shot(c, path.join(ROOT, 'docs', TAG + '-notebook.png'));

  out.push('ERRORS => ' + JSON.stringify(errs.slice(0, 5)));
  console.log(out.join('\n'));
  c.close();
  proc.kill();
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
