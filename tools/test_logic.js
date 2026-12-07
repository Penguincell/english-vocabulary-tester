// 纯逻辑自测（不需要浏览器）
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];

function stub() {
  return {
    innerHTML: '', textContent: '', value: '', className: '',
    style: {}, classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    querySelector() { return null; }, querySelectorAll() { return []; },
    focus() {}, appendChild() {}, removeChild() {}, closest() { return null; },
    scrollWidth: 0, clientWidth: 0, children: [],
  };
}
global.document = {
  querySelector() { return stub(); }, querySelectorAll() { return []; },
  getElementById() { return stub(); },
  addEventListener() {}, createElement() { return stub(); },
  body: { appendChild() {}, removeChild() {} },
};
global.window = { addEventListener() {}, scrollTo() {} };
global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
global.confirm = () => true;
global.URL = { createObjectURL: () => '', revokeObjectURL() {} };
global.setTimeout = () => 0;

const API = {};
eval(js + '\n;API.VOCAB=VOCAB;API.makeOptions=makeOptions;API.senseParts=senseParts;' +
  'API.wordShort=wordShort;API.explainHtml=explainHtml;API.sensesHtml=sensesHtml;' +
  'API.startSession=startSession;API.APP=APP;API.STATE=STATE;API.buildQueue=buildQueue;' +
  'API.quoteOfToday=quoteOfToday;API.examInfo=examInfo;API.cetCard=cetCard;API.dayKey=dayKey;');

const VOC = API.VOCAB;
console.log('词条数', VOC.length);
console.log('senseParts("n. 锁 v. 锁住，锁定") =>', JSON.stringify(API.senseParts('n. 锁 v. 锁住，锁定')));
console.log('senseParts("adj. 准时的，守时的") =>', JSON.stringify(API.senseParts('adj. 准时的，守时的')));

const byWord = {};
VOC.forEach((w) => { byWord[w.word] = w; });
['lock', 'spit', 'key', 'round', 'adult'].forEach((k) => {
  const w = byWord[k];
  if (!w) return console.log(k, 'MISSING');
  console.log(k, '| short:', API.wordShort(w), '| 义项数:', w.senses.length);
});

let bad = 0; const dist = {};
for (let t = 0; t < 300; t++) {
  const w = VOC[Math.floor(Math.random() * VOC.length)];
  const q = API.makeOptions(w.id);
  const n = q.options.length;
  const cor = q.options.filter((o) => o.correct).length;
  dist[cor] = (dist[cor] || 0) + 1;
  if (n < 2 || n > 5) { bad++; console.log('BAD total', w.word, n); }
  if (cor < 1 || cor > 4) { bad++; console.log('BAD correct', w.word, cor); }
  if (cor > w.senses.length) { bad++; console.log('BAD 超过义项数', w.word, cor, w.senses.length); }
  const txt = q.options.map((o) => o.text);
  if (new Set(txt).size !== txt.length) { bad++; console.log('BAD 重复选项', w.word, txt); }
  q.options.forEach((o) => {
    if (!o.parts || !o.parts.length) { bad++; console.log('BAD 无 parts', w.word, o.text); }
  });
}
console.log('随机 300 题：正确项数量分布', dist, '问题', bad);

const rc = {};
for (let t = 0; t < 40; t++) {
  const q = API.makeOptions(byWord['round'] ? byWord['round'].id : 0);
  const c = q.options.filter((o) => o.correct).length;
  rc[c] = (rc[c] || 0) + 1;
}
console.log('round（' + (byWord['round'] ? byWord['round'].senses.length : 0) + ' 义项）正确项分布', rc);

const ex = API.explainHtml(byWord['lock'] || VOC[0], [0, 1]);
console.log('explain 长度', ex.length, '| 有逐条', ex.indexOf('ex-item') > 0, '| 有记忆线', ex.indexOf('ex-chain') > 0);
['file', 'mad', 'scale'].forEach((k) => {
  const w = byWord[k];
  if (!w) return;
  const txt = API.explainHtml(w, w.senses.map((_, i) => i))
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  console.log('\n=== ' + k + ' ===\n' + txt);
});

console.log('examInfo', JSON.stringify(API.examInfo()));
console.log('卡片', API.cetCard().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
console.log('今日一句', API.quoteOfToday());

const q1 = API.buildQueue('mean');
console.log('队列长度', q1.length, '| 前 5', q1.slice(0, 5).map((i) => VOC[i].word));

// 导入解析包：localStorage 里有 extra 时应当优先使用
const fake = { village: { core: '导入的核心逻辑X', s: [{ n: '第一条' }, { n: '第二条' }] } };
global.localStorage.getItem = (k) => (k === 'cet4-logic-extra' ? JSON.stringify(fake) : null);
const vw = VOC.find((w) => w.word === 'village');
console.log('导入包生效:', API.explainHtml(vw, [0]).indexOf('导入的核心逻辑X') > 0);
