/**
 * 両アプリのローカル確認用。隣の ev-life-simulator も手元のものを使う。
 * npm ci のあと node scripts/preview-local.mjs --build
 * 生成済みの dist を開き直す場合は --build を省略できる。
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = join(root, 'dist');
const simulator = resolve(root, '../ev-life-simulator');
const port = 8217;
const address = 'http://127.0.0.1:' + port;
if (process.argv.includes('--build')) {
  const build = spawnSync(process.execPath, [
    join(root, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--output-dir', 'dist',
  ], {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, EXPO_PUBLIC_SIMULATOR_BASE_URL: '/ev-life-simulator/' },
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
for (const site of [app, simulator]) {
  if (!existsSync(join(site, 'index.html'))) throw new Error('Missing index.html in ' + site);
}
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};
const fileExists = (f) => statSync(f, { throwIfNoEntry: false })?.isFile();
createServer((req, res) => {
  const error = (status) => res.writeHead(status).end();
  if (!['GET', 'HEAD'].includes(req.method)) return error(405);
  if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host)) return error(403);
  let url;
  try { url = decodeURIComponent(new URL(req.url, address).pathname); } catch { return error(400); }
  if (url === '/' || url === '/ev-life-log' || url === '/ev-life-simulator') {
    return res.writeHead(302, { Location: url === '/' ? '/ev-life-log/' : url + '/' }).end();
  }
  const [, site, ...parts] = url.split('/');
  if (parts.some((v) => v.startsWith('.') || /[\\:\x00]/.test(v))) return error(403);
  const base = site === 'ev-life-log' ? app : site === 'ev-life-simulator' ? simulator : null;
  if (!base || (base === simulator && parts.length > 1 && !['img', 'chargers'].includes(parts[0]))) return error(404);
  const target = resolve(base, parts.join('/') || 'index.html');
  const file = [target, target + '.html', join(target, 'index.html')].find(fileExists);
  if (!file || !file.startsWith(base + sep) || !mime[extname(file)]) return error(404);
  res.writeHead(200, { 'Content-Type': mime[extname(file)], 'Cache-Control': 'no-store' });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(address + '/ev-life-log/'));
