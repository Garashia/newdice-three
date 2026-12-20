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
  await press('ArrowUp');
  await advance(300);
  assert.ok(Number(await read('#score')) >= 120);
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
  await click('start');
  await advance(70000);
  assert.equal(await read('#panelTitle'), '盤面がいっぱい！');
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
  assert.deepEqual(errors, []);
  console.log('Passed standalone offline file, no errors');
} finally {
  if (browser) await browser.close();
  server.close();
}
