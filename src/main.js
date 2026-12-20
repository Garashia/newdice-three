import { CanvasView } from './canvas.js';
import { Game, rolled } from './game.js';
import { View } from './view.js';
import { Sound } from './audio.js';

const $ = (selector) => document.querySelector(selector);
const app = $('#app'),
  canvas = $('#board'),
  panel = $('#dialog'),
  markers = $('#markers');
const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const label = (el, str) => {
  if (el.textContent !== String(str)) el.textContent = str;
};
const get = (key) => {
  try {
    return localStorage.getItem('newdice.v1.' + key);
  } catch {
    return null;
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem('newdice.v1.' + key, String(value));
  } catch {
    /* Memory-only play. */
  }
};
let best = Number(get('best')) || 0;
const audio = new Sound();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const arrows = ['上', '右', '下', '左'];
const keys = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'KeyW', 'KeyD', 'KeyS', 'KeyA'];
let phase = 'title',
  game = null,
  cursor = { id: 0, x: 0, z: 0 },
  motion = null,
  pointer = null,
  guide = null;
let lesson = 0,
  age = 0,
  tip = '',
  tipUntil = 0,
  last = performance.now(),
  stamp = 0,
  oldMarkers = '';
let view;

function init() {
  try {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
    view = gl ? new View(canvas) : new CanvasView(canvas);
    canvas.dataset.renderer = gl ? 'webgl2' : 'canvas2d';
  } catch (err) {
    phase = 'error';
    console.error(err);
    $('#init').hidden = true;
    modal(
      '描画を開始できません',
      '<p>描画機能が利用できません。ブラウザの設定を確認するか、別のブラウザで開いてください。</p>' +
        btn('reload', '再読み込み', 'again', true)
    );
    return;
  }
  for (let i = 0; i < 18; i++) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.innerHTML = '<use href="#spark"/>';
    s.style.cssText =
      'left:' +
      ((i * 31.7 + 6) % 98) +
      '%;top:' +
      (45 + ((i * 21.1) % 53)) +
      '%;width:' +
      (8 + (i % 4) * 5) +
      'px;animation-delay:-' +
      i * 0.29 +
      's';
    $('#glints').append(s);
  }
  $('#fullBtn').hidden = !document.fullscreenEnabled;
  changeSound(get('sound') !== 'off');
  document.addEventListener('fullscreenchange', () => {
    const full = !!document.fullscreenElement;
    $('#fullBtn').innerHTML = icon(full ? 'small' : 'full');
    $('#fullBtn').setAttribute('aria-label', full ? '全画面を解除' : '全画面にする');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && phase === 'game') pause();
    last = performance.now();
    pointer = null;
  });
  window.addEventListener('blur', () => {
    pointer = null;
    if (phase === 'game') pause();
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (phase === 'game') pause();
  });
  new ResizeObserver(() => {
    view.resize();
    oldMarkers = '';
    frameDraw();
  }).observe(canvas);
  document.addEventListener('keydown', keyboard);
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', (e) => {
    if (pointer?.id === e.pointerId) pointer = null;
  });
  canvas.addEventListener('lostpointercapture', (e) => {
    if (pointer?.id === e.pointerId) pointer = null;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  home();
  frameDraw();
  $('#init').hidden = true;
  requestAnimationFrame(frame);
}

function changeSound(enabled) {
  audio.setEnabled(enabled);
  $('#sound').innerHTML = icon(enabled ? 'speaker' : 'mute');
  $('#sound').setAttribute('aria-label', enabled ? '音をオフにする' : '音をオンにする');
  if ($('#pauseSound'))
    $('#pauseSound').innerHTML =
      icon(enabled ? 'speaker' : 'mute') + (enabled ? '音をオフにする' : '音をオンにする');
}

function btn(action, text, symbol = '', primary = false) {
  return (
    '<button class="pill' +
    (primary ? ' primary' : '') +
    '" data-action="' +
    action +
    '">' +
    (symbol ? icon(symbol) : '') +
    text +
    '</button>'
  );
}
function modal(title, content, close = '') {
  pointer = null;
  panel.innerHTML =
    '<h2 id="panelTitle">' +
    title +
    '</h2>' +
    content +
    (close
      ? '<button class="close" aria-label="閉じる" data-action="' +
        close +
        '">' +
        icon('cross') +
        '</button>'
      : '');
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  panel.querySelector('button')?.focus({ preventScroll: true });
}
function switchScreen(home) {
  if (panel.open) panel.close();
  document.activeElement?.blur();
  pointer = motion = guide = null;
  tipUntil = age = lesson = 0;
  markers.replaceChildren();
  $('#pops').replaceChildren();
  oldMarkers = '';
  app.dataset.screen = home ? 'title' : 'play';
  $('#titleView').hidden = !home;
  $('#playView').hidden = home;
  view.setHome(home);
  last = performance.now();
}
function home() {
  phase = 'title';
  game = null;
  switchScreen(true);
  label($('#best'), best.toLocaleString('ja-JP'));
  audio.setMode('title');
}
function help() {
  phase = 'help';
  modal(
    'あそびかた',
    '<div class="row"><span class="example">↔</span><span>ダイスを選び、空きマスへスワイプ。数字をタップしても転がせます。</span></div>' +
      '<div class="row"><span class="example"><i>2</i><i>2</i></span><span>同じ上面を縦横に、目の数以上つなげて消そう。2なら2個、3なら3個です。</span></div>' +
      '<div class="row"><span class="example"><i class="red">1</i><i class="aqua">2</i></span><span>沈む3秒間に隣で1を出すと、その目のダイスを盤面全体から一掃！</span></div>' +
      '<p class="note">90秒でベストを目指そう。盤面が埋まると終了。4秒以内の連続消去は最大5倍！</p>' +
      btn('tutorial', '練習する', 'play', true) +
      btn('start', 'すぐにスタート'),
    'home'
  );
}

function start(training = false) {
  phase = training ? 'tutorial' : 'game';
  game = new Game(undefined, training);
  switchScreen(false);
  for (const d of game.dice) d.born = 1;
  choose(game.dice[0], 1);
  label($('#scoreLabel'), training ? '練習' : 'スコア');
  $('#bar').hidden = training;
  $('#meter').hidden = training;
  $('#timeBox svg').style.display = training ? 'none' : 'block';
  $('#pauseBtn').innerHTML = icon(training ? 'cross' : 'pause');
  $('#pauseBtn').setAttribute('aria-label', training ? '練習を終了' : '一時停止');
  audio.setMode(phase);
  audio.play('go');
  updateHud();
  frameDraw();
}

function pause() {
  if (phase !== 'game' && phase !== 'confirm') return;
  phase = 'pause';
  audio.setMode('silent');
  modal(
    '一時停止',
    '<p>同じ目を、その数以上つなげよう。<br>沈んでいる目の隣に1を出すと一掃！</p>' +
      '<p class="note">タップで選択、スワイプで転がす<br>方向キーで移動、Space で選択・解除<br>H でヒント、Esc で中断・再開</p>' +
      btn('resume', 'つづける', 'play', true) +
      '<button class="pill" id="pauseSound" data-action="sound"></button>' +
      btn('confirm', 'タイトルへ')
  );
  changeSound(audio.enabled);
}
function resume() {
  if (phase !== 'pause') return;
  phase = 'game';
  panel.close();
  document.activeElement?.blur();
  last = performance.now();
  audio.setMode('game');
}
function finish() {
  const record = game.score > best;
  if (record) {
    best = game.score;
    save('best', best);
  }
  phase = 'results';
  audio.setMode('results');
  audio.play('finish');
  modal(
    game.over === 'full' ? '盤面がいっぱい！' : 'タイムアップ！',
    '<div class="achieve"><b>' +
      game.score.toLocaleString('ja-JP') +
      '</b>点</div>' +
      '<p class="' +
      (record ? 'record' : '') +
      '">' +
      (record ? 'ベストスコア更新！' : 'ベストスコア　' + best.toLocaleString('ja-JP') + ' 点') +
      '</p>' +
      '<div class="stats"><div>消したダイス<b>' +
      game.cleared +
      '</b></div><div>最大コンボ<b>×' +
      game.maxCombo +
      '</b></div></div>' +
      btn('start', 'もう一度', 'again', true) +
      btn('home', 'タイトルへ')
  );
}
function endLesson() {
  phase = 'learned';
  audio.setMode('results');
  modal(
    '練習クリア！',
    '<div class="achieve"><b>' +
      game.score +
      '</b>点</div>' +
      '<p>「2」をそろえて40点。<br>次の「1」で離れた「2」も一掃！<br>2コンボでさらに80点。</p>' +
      '<p class="note">本番では、自分でダイスをタップして選ぼう。迷ったらヒントを使えます。</p>' +
      btn('start', 'スタート', 'play', true) +
      btn('tutorial', 'もう一度練習', 'again') +
      btn('home', 'タイトルへ')
  );
}
function showHint() {
  if (phase !== 'game' || motion) return;
  const hint = game.hint();
  if (!hint) {
    say('近くに消せる手がありません。配置を変えよう', 2);
    return;
  }
  choose(
    game.dice.find((d) => d.id === hint.id),
    hint.dir
  );
  say('黄色のマスへ' + arrows[hint.dir] + 'に転がそう', 2);
}
function choose(d, dir = null) {
  cursor = { x: d.x, z: d.z, id: d.id };
  guide = dir;
  oldMarkers = '';
  tipUntil = 0;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-action]');
  if (!b) return;
  const action = b.dataset.action;
  audio.unlock();
  if (!['start', 'tutorial', 'sound'].includes(action)) audio.play('tap');
  switch (action) {
    case 'reload':
      location.reload();
      break;
    case 'start':
      start();
      break;
    case 'tutorial':
      start(true);
      break;
    case 'help':
      help();
      break;
    case 'home':
      home();
      break;
    case 'hint':
      showHint();
      b.blur();
      break;
    case 'pause':
      if (phase === 'tutorial') home();
      else pause();
      break;
    case 'confirm':
      phase = 'confirm';
      modal(
        'プレイを終了しますか？',
        '<p>今回のスコアは保存されません。</p>' +
          btn('back', 'ポーズに戻る', '', true) +
          btn('home', '終了してタイトルへ')
      );
      break;
    case 'back':
      pause();
      break;
    case 'resume':
      resume();
      break;
    case 'sound':
      changeSound(!audio.enabled);
      save('sound', audio.enabled ? 'on' : 'off');
      audio.play('tap');
      break;
    case 'full':
      (document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
      ).catch(() => {});
      break;
  }
});
panel.addEventListener('cancel', (e) => {
  e.preventDefault();
  if (phase === 'pause') resume();
  else if (phase === 'confirm') pause();
  else if (phase !== 'error') home();
});
const active = () => phase === 'game' || phase === 'tutorial';
function say(text, duration = 1.4) {
  tip = text;
  tipUntil = age + duration;
}
function deny(text = 'そこには転がせません') {
  audio.play('block');
  say(text, 1.05);
}
function toggle() {
  if (phase === 'tutorial') return;
  if (cursor.id) {
    cursor.id = 0;
    guide = null;
  } else {
    const d = game.at(cursor.x, cursor.z);
    if (!d || d.sink) return deny('ダイスの上で選択しよう');
    choose(d);
  }
  audio.play('select');
}
function step(dir) {
  if (!active() || motion || lesson === 2) return;
  if (phase === 'tutorial' && dir !== guide) return deny('黄色いマスをタップしよう');
  if (!cursor.id) {
    const x = cursor.x + directions[dir][0],
      z = cursor.z + directions[dir][1];
    if (x < 0 || z < 0 || x >= 6 || z >= 6) return deny('ここが盤面の端です');
    cursor = { x, z, id: 0 };
    audio.play('move');
    tipUntil = 0;
    return;
  }
  const result = game.roll(cursor.id, dir);
  if (!result) return deny();
  const d = game.dice.find((v) => v.id === cursor.id);
  choose(d);
  audio.play('move');
  motion = { ...result, id: cursor.id, dir, elapsed: 0, duration: reduced.matches ? 0.04 : 0.24 };
  markers.replaceChildren();
  oldMarkers = '';
}
function landed() {
  const move = motion;
  motion = null;
  if (!move.points) return;
  audio.play(move.wave ? 'wave' : 'clear', game.combo);
  celebrate(move);
  if (phase === 'tutorial') {
    lesson++;
    if (lesson === 1) choose(game.dice[1], 0);
    else {
      cursor.id = 0;
      guide = null;
      tipUntil = age + 1.35;
    }
    return;
  }
  cursor.id = 0;
  if (
    move.id === 1 &&
    cursor.x === 2 &&
    cursor.z === 2 &&
    game.dice.find((d) => d.id === 2 && d.x === 2 && d.z === 4 && d.faces[1] === 6 && !d.sink) &&
    !game.at(2, 3)
  ) {
    choose(
      game.dice.find((d) => d.id === 2),
      0
    );
    say('上に転がして「1」で一掃しよう！', 2.7);
  } else
    say((move.wave ? '「1」で一掃！　' : '') + move.ids.length + '個消去　+' + move.points + '点', 1.15);
}
function keyboard(e) {
  if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
  if (panel.open) return;
  if (e.target.closest('button') && ['Enter', 'Space'].includes(e.code)) return;
  if (phase === 'title' && ['Enter', 'Space'].includes(e.code)) {
    e.preventDefault();
    if (!e.repeat) {
      audio.unlock();
      start();
    }
    return;
  }
  if (!active()) return;
  const dir = keys.indexOf(e.code);
  if (dir < 0 && !['Escape', 'Space', 'KeyH'].includes(e.code)) return;
  e.preventDefault();
  if (e.repeat && dir < 0) return;
  if (e.code === 'Escape') {
    if (phase === 'tutorial') home();
    else pause();
    return;
  }
  if (motion || lesson === 2) return;
  audio.unlock();
  document.activeElement?.blur();
  if (dir >= 0) step(dir % 4);
  else if (e.code === 'Space') toggle();
  else if (e.code === 'KeyH') showHint();
}

function down(e) {
  if (!active() || motion || lesson === 2 || pointer || e.button !== 0 || !e.isPrimary) return;
  audio.unlock();
  canvas.setPointerCapture(e.pointerId);
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, cell: view.pick(e.clientX, e.clientY) };
}
function up(e) {
  if (!pointer || pointer.id !== e.pointerId) return;
  const p = pointer;
  pointer = null;
  if (!active() || motion || lesson === 2) return;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  const d = p.cell && game.at(p.cell.x, p.cell.z);
  if (Math.hypot(dx, dy) > Math.max(14, view.unit * 0.24)) {
    if (phase !== 'tutorial' && d && !d.sink) choose(d);
    if (!cursor.id) return deny('転がすダイスを選んでください');
    step(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
    return;
  }
  // A tilted die can project onto the cell behind it. Give a deliberate
  // tap on a displayed destination priority over the WebGL raycast.
  for (const el of markers.children) {
    const r = el.getBoundingClientRect();
    if (p.x >= r.left - 3 && p.x <= r.right + 3 && p.y >= r.top - 3 && p.y <= r.bottom + 3) {
      step(Number(el.dataset.dir));
      return;
    }
  }
  if (!p.cell) return;
  const dir = directions.findIndex(([x, z]) => cursor.x + x === p.cell.x && cursor.z + z === p.cell.z);
  if (phase === 'tutorial') {
    if (dir >= 0) step(dir);
    else deny('黄色いマスをタップしよう');
    return;
  }
  if (d && !d.sink) {
    if (cursor.id === d.id) toggle();
    else {
      choose(d);
      audio.play('select');
    }
  } else if (d) deny('沈んでいる間は動かせません');
  else if (cursor.id && dir >= 0) step(dir);
  else if (!cursor.id) {
    cursor = { ...p.cell, id: 0 };
    audio.play('move');
  } else deny('上下左右の空きマスへ転がせます');
}

function celebrate(move) {
  const [x, y] = view.project(cursor.x, cursor.z, 1.25);
  const award = document.createElement('strong');
  award.textContent = (move.wave ? 'WAVE!  ' : '') + '+' + move.points;
  award.style.left = Math.min(view.width - 80, Math.max(x, 80)) + 'px';
  award.style.top = Math.max(68, y) + 'px';
  $('#pops').append(award);
  setTimeout(() => award.remove(), 1100);
  if (reduced.matches) return;
  for (const d of game.dice.filter((d) => move.ids.includes(d.id))) {
    const [px, py] = view.project(d.x, d.z, 0.85);
    for (let i = 0; i < 7; i++) {
      const star = document.createElement('i');
      star.textContent = i % 2 ? '✦' : '●';
      const angle = i * 0.8976;
      star.style.cssText =
        'left:' +
        px +
        'px;top:' +
        py +
        'px;color:' +
        (i % 2 ? '#ffec42' : 'white') +
        ';--dx:' +
        Math.cos(angle) * view.unit * 0.76 +
        'px;--dy:' +
        (Math.sin(angle) - 0.6) * view.unit * 0.86 +
        'px;font-size:' +
        view.unit * (i % 2 ? 0.4 : 0.18) +
        'px';
      $('#pops').append(star);
      setTimeout(() => star.remove(), 720);
    }
  }
}

function showPredictions() {
  if (motion) return;
  const die = game.dice.find((d) => d.id === cursor.id);
  const hash = [
    cursor.id,
    game.dice.length,
    game.nextId,
    guide,
    view.width,
    view.height,
    die?.x,
    die?.z,
  ].join('-');
  if (hash === oldMarkers) return;
  oldMarkers = hash;
  markers.replaceChildren();
  if (!die || die.sink) return;
  directions.forEach(([dx, dz], i) => {
    const x = die.x + dx,
      z = die.z + dz;
    if (x < 0 || z < 0 || x >= 6 || z >= 6 || game.at(x, z)) return;
    const [px, py] = view.project(x, z, i === 0 ? 0.46 : 0.23);
    const tag = document.createElement('span');
    tag.dataset.dir = String(i);
    tag.textContent = rolled(die.faces, i)[0];
    tag.className = i === guide ? 'suggest' : '';
    tag.style.cssText = 'left:' + px + 'px;top:' + py + 'px;font-size:' + view.unit * 0.37 + 'px';
    markers.append(tag);
  });
}

function updateHud() {
  const training = game.tutorial,
    secs = Math.ceil(game.remaining);
  const time = training
    ? Math.min(2, lesson + 1) + ' / 2'
    : (secs >= 60 ? '1:' : '0:') + String(secs % 60).padStart(2, '0');
  label($('#score'), game.score.toLocaleString('ja-JP'));
  label($('#time'), time);
  $('#timeBox').classList.toggle('urgent', secs <= 10);
  $('#meter i').style.transform = 'scaleX(' + game.remaining / 90 + ')';
  const total = game.dice.length;
  const count = game.combo > 1 ? 'コンボ <b>×' + game.combo + '</b>' : 'ダイス <b>' + total + ' / 36</b>';
  if ($('#capacity').innerHTML !== count) $('#capacity').innerHTML = count;
  let message;
  if (training) {
    message = [
      '右の「2」をタップして、2をそろえよう！',
      '上の「1」をタップして、離れた2も消そう！',
      '一掃成功！　2コンボで120点',
    ][lesson];
  } else if (cursor.id && guide === 1 && game.score === 0) {
    message = '右の「2」をタップして、2をそろえよう！';
  } else if (total >= 32) {
    message = '残り' + (36 - total) + 'マス！　急いで消そう';
  } else if (cursor.id) {
    message = '数字は転がした後の目。選んでタップ！';
  } else message = 'ダイスを選び、同じ目をその数だけつなげよう';
  if (tipUntil > age && (!training || lesson !== 2)) message = tip;
  label($('#caption'), message);
  $('#caption').classList.toggle('pop', tipUntil > age || total >= 32);
  showPredictions();
}

function frameDraw() {
  if (active()) updateHud();
  view.draw(game, cursor, motion, stamp, reduced.matches);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, (now - last) / 1000);
  if (document.hidden || (!active() && phase !== 'title')) {
    last = now;
    return;
  }
  if (phase === 'title' && dt < (reduced.matches ? 1 : 0.031)) return;
  last = now;
  stamp += Math.min(dt, 0.12);
  if (active()) {
    age += dt;
    const before = Math.ceil(game.remaining);
    if (phase === 'game' || lesson === 2) game.tick(dt);
    if (phase === 'game' && before > Math.ceil(game.remaining) && before <= 11) audio.play('warning');
    if (motion) {
      motion.elapsed += dt;
      if (motion.elapsed >= motion.duration) landed();
    }
    if (game.over) {
      frameDraw();
      finish();
      return;
    }
    if (lesson === 2 && age >= tipUntil) {
      endLesson();
      return;
    }
    if (guide !== null && phase === 'game') {
      const [dx, dz] = directions[guide];
      if (game.at(cursor.x + dx, cursor.z + dz) || (game.score > 0 && tipUntil < age)) guide = null;
    }
  }
  frameDraw();
}
init();
