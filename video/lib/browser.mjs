// Opens a film in headless Chrome. The page lives on a made-up origin whose every request is answered from a few
// folders on disk; anything else is refused and reported, so a film cannot load from or send to the network.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { probe } from './probe.mjs';

export const VIDEO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ORIGIN = 'http://vcw.localhost';       // Chrome knows .localhost without asking anybody. A name under .local makes it search the local network, and macOS asks the user to allow that
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
export const die = (msg, code = 2) => { console.error(msg); process.exit(code); };

export function findChrome() {
  if (process.env.VCW_CHROME) return fs.existsSync(process.env.VCW_CHROME) ? process.env.VCW_CHROME : die(`VCW_CHROME points to ${process.env.VCW_CHROME}, which does not exist`);
  const home = os.homedir(), mac = process.platform === 'darwin', win = process.platform === 'win32', c = [];
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(home, mac ? 'Library/Caches/ms-playwright' : win ? 'AppData/Local/ms-playwright' : '.cache/ms-playwright');
  const ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
  for (const kind of ['chromium_headless_shell-', 'chromium-']) for (const d of ls(cache).filter(d => d.startsWith(kind)).sort().reverse()) for (const sub of ls(path.join(cache, d)))
    for (const exe of ['chrome-headless-shell', 'headless_shell', 'chrome-headless-shell.exe', 'chrome', 'chrome.exe', 'Chromium.app/Contents/MacOS/Chromium', 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing']) c.push(path.join(cache, d, sub, exe));
  if (mac) for (const a of ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser']) for (const r of ['/Applications', path.join(home, 'Applications')]) c.push(`${r}/${a}.app/Contents/MacOS/${a}`);
  else if (win) for (const r of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)) c.push(path.join(r, 'Google/Chrome/Application/chrome.exe'), path.join(r, 'Microsoft/Edge/Application/msedge.exe'));
  else for (const d of (process.env.PATH || '').split(':')) for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) c.push(path.join(d, n));
  return c.find(p => fs.existsSync(p)) || null;
}

export async function launch() {
  let chromium; try { ({ chromium } = await import('playwright-core')); } catch { die(`playwright-core is not installed. Run: cd "${VIDEO}" && pnpm install   (or npm install)`); }
  const exe = findChrome(); if (!exe) die('No Chrome or Chromium found. Install one, or set VCW_CHROME to its executable.');
  const start = gpu => chromium.launch({ executablePath: exe, headless: true, args: [...gpu, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  if (process.platform === 'darwin' && !process.env.VCW_NO_GPU) {      // the graphics chip is four times as fast; software drawing is the way back
    let b; try { b = await start(['--use-angle=metal']); const p = await b.newPage(), ok = await p.evaluate(() => !!document.createElement('canvas').getContext('webgl2')); await p.close(); if (ok) return b; } catch { /* no usable graphics chip here */ }
    await b?.close().catch(() => {});
  }
  return start([]);
}

export const OWN = ['fair', 'stock'];                       // the films that come with this skill
/** film: one of OWN, or the folder of another one. invite: false for a film that does not end with the name of this skill. @returns {{ page, info, problems }} problems fills up as the page runs: errors and refused requests */
export async function openFilm(browser, { facts, film = 'stock', aspect = 'portrait', lang = 'en', only, acts, invite = true }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage(), problems = [], ours = OWN.includes(film), roots = { ...Object.fromEntries(['engine', 'host', ...OWN].map(d => [d, path.join(VIDEO, d)])), film: ours ? null : fs.realpathSync(film) };
  const add = (kind, message) => { if (!problems.some(p => p.message === message)) problems.push({ kind, message }); };
  await ctx.route('**/*', async route => {
    const u = new URL(route.request().url()); if (u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
    if (u.origin !== ORIGIN) { add('network', `the film asked for ${u.origin}${u.pathname}. Films may only load files from their own folder or /engine/`); return route.abort(); }
    if (u.pathname === '/favicon.ico') return route.fulfill({ status: 204 });
    const [, top, ...rest] = decodeURIComponent(u.pathname).split('/'), root = roots[top]; let file = root && path.join(root, ...rest);
    try { file = fs.realpathSync(file); if (!file.startsWith(root + path.sep) || !fs.statSync(file).isFile()) throw 0; } catch { add('missing', `the film asked for ${u.pathname}, which does not exist`); return route.fulfill({ status: 404, body: '' }); }
    const headers = { 'content-security-policy': "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:" };
    return route.fulfill({ status: 200, contentType: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', headers, body: fs.readFileSync(file) });
  });
  if (ctx.routeWebSocket) await ctx.routeWebSocket(/.*/, ws => { add('network', `the film opened a socket to ${ws.url()}`); ws.close(); });
  page.on('pageerror', e => add('error', (e.stack || e.message).split('\n').slice(0, 4).join('\n').replaceAll(ORIGIN, '')));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) add('error', m.text().slice(0, 400)); });
  await page.addInitScript(probe); await page.addInitScript(d => { window.__FACTS__ = d; }, facts);
  const whole = !ours && fs.existsSync(path.join(film, 'index.html')), q = new URLSearchParams({ aspect, lang, ...(ours ? { film } : {}), ...(only ? { only } : {}), ...(acts ? { acts } : {}), ...(invite ? {} : { invite: 'no' }) });
  await page.goto(`${ORIGIN}${whole ? '/film/index.html' : '/host/host.html'}?${q}`);
  let info; const slow = new Promise((_, no) => setTimeout(() => no(new Error('the film was not ready after 60 s')), 6e4).unref());
  try { info = await Promise.race([page.evaluate(() => { if (!window.film?.ready) throw new Error('window.film.ready is missing: see "A whole film of your own" in docs/FILM.md'); return window.film.ready; }), slow]); } catch (e) { add('error', e.message.replaceAll(ORIGIN, '').replace(/^page.evaluate: /, '').split('\n').slice(0, 6).join('\n')); }
  return { page, info, problems, ctx };
}
