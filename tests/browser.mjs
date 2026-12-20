import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

process.env.PORT = '0';
const { server } = await import('../preview.mjs');
if (!server.listening) await once(server, 'listening');
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: process.env.NO_WEBGL
      ? ['--disable-webgl']
      : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  // Advance the game clock without waiting 90 seconds or adding hooks in production.
  await p.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    window.storageWrites = [];
    Storage.prototype.setItem = function (key, value) {
      window.storageWrites.push(key);
      return setItem.call(this, key, value);
    };
    const draw = window.requestAnimationFrame.bind(window);
    window.painted = () => new Promise((resolve) => draw(() => draw(() => resolve())));
    const next = [];
    let at = performance.now();
    Object.defineProperty(performance, 'now', { value: () => at, configurable: true });
    window.requestAnimationFrame = (cb) => {
      next.push(cb);
      return next.length;
    };
    window.advance = (ms) => {
      at += ms;
      for (const cb of next.splice(0)) cb(at);
    };
  });
  await p.goto('http://127.0.0.1:' + server.address().port + '/newdice-three/');
  assert.equal(
    await p.locator('#board').getAttribute('data-renderer'),
    process.env.NO_WEBGL ? 'canvas2d' : 'webgl2'
  );
  const advance = async (time) => p.evaluate((time) => window.advance(time), time);
  const read = (sel) => p.locator(sel).textContent();
  const press = (k) => p.keyboard.press(k);
  const touch = async (sel) => {
    const item = p.locator(sel).last();
    await item.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
    await p.evaluate(() => window.painted());
    const box = await item.boundingBox();
    assert.ok(box, sel);
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    // Touch-to-click dispatch may be deferred independently of the animation clock.
    await p.waitForTimeout(400);
  };
  const click = (s) => touch('button[data-action=' + s + ']:visible');
  const shot = async (name) => {
    if (process.env.CHECK_VISUALS)
      await p.screenshot({ path: process.env.CHECK_VISUALS + '/' + name + '.png' });
  };
  const size = async (width, height) => {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(350);
    await advance(1200);
  };
  await advance(1200);
  await click('sound');
  assert.equal(await p.locator('#sound').getAttribute('aria-label'), '音をオンにする');
  await click('help');
  await click('tutorial');
  await advance(5);
  await shot('intro');
  await press('ArrowLeft');
  await advance(500);
  assert.equal(await read('#score'), '0');
  await touch('#markers .suggest');
  await advance(700);
  assert.equal(await read('#score'), '40');
  await advance(15000);
  const cdp = await p.context().newCDPSession(p);
  const send = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 3 }],
    });
  await send('touchStart', 165, 469);
  await send('touchMove', 165, 414);
  await send('touchEnd');
  await advance(800);
  assert.equal(await read('#score'), '120');
  await advance(1500);
  assert.equal(await read('#panelTitle'), '練習クリア！');
  console.log('Passed two lesson steps via touch and swipe');
  await shot('completed');
  // The completion dialog should also work with its default keyboard action.
  assert.equal(await p.evaluate(() => document.activeElement.dataset.action), 'start');
  await press('Enter');
  await advance(200);
  assert.equal(await read('#time'), '1:30');
  await press('ArrowRight');
  await advance(300);
  assert.equal(await read('#score'), '40');
  await press('ArrowUp');
  await advance(300);
  const finalScore = await read('#score');
  assert.ok(Number(finalScore) >= 120);
  await click('pause');
  const frozen = await read('#time');
  await advance(15000);
  assert.equal(await read('#time'), frozen);
  await click('confirm');
  await click('back');
  await click('resume');
  await advance(2000);
  assert.notEqual(await read('#time'), frozen);
  await click('hint');
  await advance(150);
  await press('Space');
  await advance(100);
  assert.equal(await p.locator('#markers>span').count(), 0);
  await advance(92000);
  assert.ok(['タイムアップ！', '盤面がいっぱい！'].includes(await read('#panelTitle')));
  const high = await p.evaluate(() => localStorage.getItem('newdice.v1.best'));
  assert.ok(Number(high) >= 120);
  await shot('scoreboard');

  // Replay the two moves recorded at 0.20 s and 0.50 s in both directions.
  const result = () =>
    p.locator('#panelTitle, #dialog .achieve, #dialog p, #dialog .stats').allTextContents();
  const original = await result();
  const writes = () => p.evaluate(() => window.storageWrites);
  const saved = await writes();
  assert.deepEqual(saved, ['newdice.v1.sound', 'newdice.v1.best']);
  const replay = p.locator('#replayView');
  const slider = p.locator('#seek');
  const position = async () => Number(await slider.inputValue());
  const atTime = async (seconds) => {
    const actual = await position();
    assert.ok(Math.abs(actual - seconds) < 0.001, `expected ${seconds}s, got ${actual}s`);
  };
  const seek = (seconds) =>
    slider.evaluate((el, t) => {
      el.value = String(t);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, seconds);
  const checkExit = async () => {
    assert.equal(await replay.isVisible(), false);
    assert.equal(await p.locator('#dialog').isVisible(), true);
    assert.equal(await p.locator('button[data-action=replay]').count(), 0);
    assert.equal(await position(), 0);
    assert.equal(await slider.getAttribute('max'), null);
    assert.equal(await slider.getAttribute('aria-valuetext'), null);
    assert.equal(await read('#played'), '');
    assert.equal(await read('#length'), '');
    assert.deepEqual(await writes(), saved);
  };
  await click('replay');
  assert.ok(await replay.isVisible());
  const duration = Number(await slider.getAttribute('max'));
  assert.ok(duration > 0.5 && duration <= 90);
  assert.equal(await position(), 0);
  assert.equal(await read('#rate'), '1×');
  assert.equal(await read('#score'), '0');
  await advance(350);
  await atTime(0.35);
  assert.equal(await read('#score'), '40');
  await click('freeze');
  const pausedAt = await position();
  await advance(3000);
  assert.equal(await position(), pausedAt);
  assert.equal(await read('#score'), '40');
  await shot('replay');
  await press('Space');
  await advance(350);
  await atTime(0.7);
  assert.equal(await read('#score'), finalScore);
  await press('Space');
  const pausedAgain = await position();
  await advance(3000);
  assert.equal(await position(), pausedAgain);
  await click('reverse');
  await advance(350);
  assert.equal(await read('#score'), '40');
  await advance(500);
  assert.equal(await position(), 0);
  assert.equal(await read('#score'), '0');

  // A live board would score 40 from either of these inputs.
  await touch('#markers .suggest');
  await press('d');
  await advance(500);
  assert.equal(await position(), 0);
  assert.equal(await read('#score'), '0');
  await click('reverse');
  await advance(1000);
  await atTime(duration - 1);
  assert.equal(await read('#score'), finalScore);
  await click('forward');
  await advance(2000);
  await atTime(duration);
  await click('forward');
  await advance(350);
  assert.equal(await read('#score'), '40');
  await touch('#seek');
  const midpoint = await position();
  assert.ok(Math.abs(midpoint - duration / 2) < 1);
  await advance(2000);
  await atTime(midpoint);
  await seek(0.8);
  assert.equal(await read('#score'), finalScore);
  assert.match(await read('#pops'), /WAVE!/);
  await seek(0.1);
  assert.equal(await read('#score'), '0');
  assert.equal(await read('#pops'), '');

  await click('speed');
  assert.equal(await read('#rate'), '2×');
  await press('l');
  await advance(300);
  await atTime(0.7);
  assert.equal(await read('#score'), finalScore);
  await press('j');
  await advance(200);
  await atTime(0.3);
  assert.equal(await read('#score'), '40');
  await press('End');
  await atTime(duration);
  await press('ArrowLeft');
  await atTime(duration - 1);
  await press('Home');
  await press('ArrowRight');
  await atTime(1);
  await press('Home');
  await atTime(0);
  await click('leaveReplay');
  await checkExit();
  assert.deepEqual(await result(), original);
  assert.equal(await read('#score'), finalScore);

  await click('start');
  await advance(70000);
  assert.equal(await read('#panelTitle'), '盤面がいっぱい！');
  await click('replay');
  await advance(1000);
  assert.ok(await replay.isVisible());
  assert.equal(await read('#rate'), '1×');
  await atTime(1);
  assert.equal(await read('#score'), '0');
  await press('Escape');
  await checkExit();
  assert.equal(await read('#panelTitle'), '盤面がいっぱい！');
  console.log('Passed replay, freeze, reverse, seek, input isolation and disposal on both exits');
  await click('home');
  await p.reload();
  await advance(1400);
  assert.equal(await read('#best'), high);
  assert.equal(await p.locator('#sound').getAttribute('aria-label'), '音をオンにする');
  console.log(
    'Passed score, pause, cancel quit, resume, hint, release, full board, retry, personal record and mute on refresh'
  );
  await size(568, 320);
  await shot('smalltitle');
  await click('start');
  await advance(5);
  await shot('smallplay');
  await press('Escape');
  await shot('smallpause');
  await click('confirm');
  await click('home');
  await size(320, 568);
  await shot('smallportrait');
  await size(768, 1024);
  await shot('tablet');
  await size(1060, 704);
  await shot('desktop2');
  await p.context().setOffline(true);
  await p.goto(pathToFileURL(resolve('NewDice.html')).href);
  await advance(1005);
  await click('start');
  await advance(1);
  await press('ArrowRight');
  await advance(500);
  assert.equal(await read('#score'), '40');
  await advance(92000);
  await click('replay');
  await advance(1000);
  await p.evaluate(() => window.dispatchEvent(new Event('blur')));
  await advance(2000);
  await atTime(1);
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  assert.equal(await replay.isVisible(), false);
  assert.equal(await p.locator('button[data-action=replay]').count(), 0);
  assert.equal(await read('#score'), '40');
  assert.deepEqual(errors, []);
  console.log('Passed standalone offline file, no errors');
} finally {
  if (browser) await browser.close();
  server.close();
}
