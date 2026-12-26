// 経費メモの自動テスト(ブラウザのかわりに jsdom で、画面を組み立ててためす)
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

// アプリを1つひらく(stored = さいしょからしまってある記録)
function openApp(stored, { brokenStorage = false } = {}) {
  const dom = new JSDOM(HTML, {
    url: 'https://example.test/', runScripts: 'dangerously',
    beforeParse(window) {
      if (stored !== undefined) window.localStorage.setItem('keihi-memo', stored);
      if (brokenStorage) window.Storage.prototype.setItem = () => { throw new Error('いっぱい'); };
    },
  });
  const doc = dom.window.document;
  const add = (what, yen) => {
    doc.getElementById('what').value = what;
    doc.getElementById('yen').value = yen;
    doc.getElementById('add-btn').click();
  };
  return { dom, doc, add, total: () => doc.getElementById('total').textContent, rows: () => doc.querySelectorAll('#rows tr').length };
}

test('合計:3,300円と550円で、3,850円になる', () => {
  const app = openApp();
  app.add('インターネット代', '3300');
  app.add('文房具', '550');
  assert.strictEqual(app.rows(), 2);
  assert.strictEqual(app.total(), '3,850');
});

test('全角の数字や「,」が入っていても、ふつうの数字として足す', () => {
  const app = openApp();
  app.add('A', '３，３００');
  app.add('B', '1,000円');
  assert.strictEqual(app.total(), '4,300');
});

for (const bad of ['', 'abc', '0', '-100']) {
  test(`はじく:金額「${bad}」は追加しない`, () => {
    const app = openApp();
    app.add('まちがい', bad);
    assert.strictEqual(app.rows(), 0);
    assert.strictEqual(app.total(), '0');
    assert.match(app.doc.getElementById('msg').textContent, /1円以上/);
  });
}

test('消す:「消す」を押すと、その行が消えて合計もへる', () => {
  const app = openApp();
  app.add('A', '1000'); app.add('B', '200');
  app.doc.querySelector('.del').click();
  assert.strictEqual(app.rows(), 1);
});

test('ひらきなおしても、記録はのこる', () => {
  const first = openApp();
  first.add('A', '1000');
  const saved = first.dom.window.localStorage.getItem('keihi-memo');
  const again = openApp(saved);
  assert.strictEqual(again.rows(), 1);
  assert.strictEqual(again.total(), '1,000');
});

test('入れた字は、そのまま字として出る(コードとして動かない)', () => {
  const app = openApp();
  app.add('<img src=x onerror=alert(1)>', '100');
  assert.strictEqual(app.doc.querySelector('#rows img'), null);
  assert.match(app.doc.querySelector('#rows td:nth-child(2)').textContent, /<img/);
});

test('監視:保存に失敗したら、警告を出す', () => {
  const app = openApp(undefined, { brokenStorage: true });
  app.add('A', '1000');
  const w = app.doc.getElementById('save-warn');
  assert.strictEqual(w.hidden, false);
  assert.match(w.textContent, /保存できませんでした/);
});

test('監視:しまってあった記録がこわれていたら、警告を出して、とっておく', () => {
  const app = openApp('{こわれた');
  const w = app.doc.getElementById('save-warn');
  assert.strictEqual(w.hidden, false);
  const keys = Object.keys(app.dom.window.localStorage).filter(k => k.startsWith('keihi-memo-broken-'));
  assert.strictEqual(keys.length, 1);
});
