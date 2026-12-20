import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
};
const port = Number(process.env.PORT || 4173);
export const server = createServer(async (req, res) => {
  const file = req.url.split('?')[0].replace(/^\/(newdice-three\/)?/, '') || 'index.html';
  try {
    if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(file)) throw Error();
    const data = await readFile('dist/' + file);
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}).listen(port, '127.0.0.1', () =>
  console.log('http://127.0.0.1:' + server.address().port + '/newdice-three/')
);
