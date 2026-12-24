const { loadScript } = require('./helpers/loadScript');

window.$ = window.jQuery = require('jquery');
loadScript('log_panel.js');

beforeEach(() => {
  const chips = ['debug', 'info', 'warn', 'error']
    .map((level) => `<button class="log-filter-btn" data-log-level="${level}" aria-pressed="true"></button>`)
    .join('');
  document.body.innerHTML =
    `<div id="logLevelFilter">${chips}</div><div id="logPanelBody"></div>` +
    '<p id="logPanelEmpty"></p><button id="logJumpLatest" hidden></button>';
  window.logEntries = [];
});

const body = () => document.getElementById('logPanelBody');
const empty = () => document.getElementById('logPanelEmpty');
const chip = (level) => document.querySelector(`[data-log-level="${level}"]`);
const log = (level, msg) => appendLogEntry({ level, msg, timestamp: '2026-12-24T14:03:22Z' });

// jsdom does no layout, so stand in for a 100px window onto a 500px log.
function layOut(scrollTop) {
  Object.defineProperty(body(), 'scrollHeight', { value: 500 });
  Object.defineProperty(body(), 'clientHeight', { value: 100 });
  body().scrollTop = scrollTop;
}

test('a line shows its time, level as text, and message', () => {
  log('WARNING', 'No GPS <data>');
  expect([...body().firstChild.children].map((el) => el.textContent)).toEqual(['14:03:22Z', 'WARN', 'No GPS <data>']);
});

test('turning a level off hides its lines and new ones, and turning it on restores them', () => {
  log('INFO', 'a');
  chip('info').click();
  log('INFO', 'b');
  expect(body().children).toHaveLength(0);
  expect(empty().hidden).toBe(false);
  expect(empty().textContent).toBe('No messages at the selected levels.');
  chip('info').click();
  expect(body().children).toHaveLength(2);
  expect(empty().hidden).toBe(true);
});

test('follows new lines only while the reader is at the end', () => {
  layOut(400);
  log('INFO', 'a');
  expect(body().scrollTop).toBe(500);

  body().scrollTop = 50;
  log('INFO', 'b');
  expect(body().scrollTop).toBe(50);
  expect(document.getElementById('logJumpLatest').hidden).toBe(false);
});

test('keeps the history bounded', () => {
  window.LOG_MAX_ENTRIES = 10;
  for (let i = 0; i <= 12; i++) log('INFO', `line ${i}`);
  expect(body().children).toHaveLength(10);
  expect(body().lastChild.textContent).toContain('line 12');
});
