import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { spawn } from 'node:child_process'; import { mkdtempSync, rmSync } from 'node:fs';
export async function open({ preload, readyOnly = false, w = 960, h = 540, url = 'http://localhost:4173/' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'heist-prof-')), port = 9400 + Math.floor(Math.random() * 300);
  const p = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, `--window-size=${w},${h}`, '--no-first-run', '--mute-audio', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=gl', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 80 && !t; i++) { await new Promise((r) => setTimeout(r, 250)); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => 0); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map(), errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.slice(0, 300)); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
  const shot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).result.data, 'base64');
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  if (preload) await send('Page.addScriptToEvaluateOnNewDocument', { source: preload });
  await send('Page.navigate', { url }); for (let i = 0; i < 300; i++) { await new Promise((r) => setTimeout(r, 300)); if (await ev(readyOnly ? '!!window.__heist?.ready' : '!!window.__heist?.ready&&!!window.__heist.loadedMs').catch(() => 0)) break; if (i > 5 && errors.length) { console.log('did not load:', errors); p.kill(); process.exit(1); } }
  return { ev, shot, send, errors, pid: p.pid, close() { try { ws.close(); } catch {} p.kill(); setTimeout(() => { try { rmSync(dir, { recursive: true, force: true }); } catch {} }, 800); } };
}
