import { createHash } from 'node:crypto';
import { readdir, rename, unlink } from 'node:fs/promises';
import { build } from 'esbuild';
import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
const files = {
  'lagoon.webp': 'assets/lagoon.webp',
  'raft.webp': 'assets/raft.webp',
  'kitten.webp': 'assets/kitten.webp',
  'lilita.woff2': 'node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2',
  'maru.woff': 'assets/maru.woff',
  'icon.svg': 'assets/icon.svg',
  'style.css': 'style.css',
  'index.html': 'index.html',
};
await Promise.all(Object.entries(files).map(([to, from]) => copyFile(from, 'dist/' + to)));
const notices = await Promise.all(
  [
    'node_modules/three/LICENSE',
    'node_modules/@fontsource/lilita-one/LICENSE',
    'assets/Maru-OFL.txt',
  ].map((f) => readFile(f, 'utf8'))
);
const licenses = notices.join('\n\n');
await writeFile('dist/THIRD-PARTY.txt', licenses);
await writeFile('dist/.nojekyll', '');
await build({
  entryPoints: ['src/main.js'],
  outfile: 'dist/game.js',
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  legalComments: 'inline',
});
if (process.argv.includes('--standalone')) {
  let html = await readFile('dist/index.html', 'utf8');
  const css = await readFile('dist/style.css', 'utf8');
  const script = await readFile('dist/game.js', 'utf8');
  html = html.replace(
    /<link rel="stylesheet" href="\.\/style\.css"\s*\/?\>/,
    () => '<style>' + css + '</style>'
  );
  for (const [name, mime] of Object.entries({
    'lagoon.webp': 'image/webp',
    'raft.webp': 'image/webp',
    'kitten.webp': 'image/webp',
    'icon.svg': 'image/svg+xml',
    'lilita.woff2': 'font/woff2',
    'maru.woff': 'font/woff',
  })) {
    html = html.replaceAll(
      './' + name,
      'data:' + mime + ';base64,' + (await readFile('dist/' + name)).toString('base64')
    );
  }
  html = html.replace(
    '<script src="./game.js"></script>',
    () =>
      '<script>\n/*\n' + licenses + '\n*/\n' + script.replace(/<\/script/gi, '<\\/script') + '</script>'
  );
  if (html.includes('href="./') || html.includes('src="./') || html.includes("url('./")) {
    throw new Error('The standalone build has unresolved external assets');
  }
  await writeFile('NewDice.html', html);
}

// Keep a newly deployed HTML page from loading a cached, older rendering engine.
let page = await readFile('dist/index.html', 'utf8');
const keep = new Set();
for (const [stem, ext] of [['game', 'js'], ['style', 'css']]) {
  const name = stem + '.' + ext;
  const bytes = await readFile('dist/' + name);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  const versioned = stem + '-' + hash + '.' + ext;
  keep.add(versioned);
  await rename('dist/' + name, 'dist/' + versioned);
  page = page.replace('./' + name, './' + versioned);
}
await writeFile('dist/index.html', page);
for (const name of await readdir('dist')) {
  if (/^(game-[0-9a-f]{12}\.js|style-[0-9a-f]{12}\.css)$/.test(name) && !keep.has(name)) {
    await unlink('dist/' + name);
  }
}
