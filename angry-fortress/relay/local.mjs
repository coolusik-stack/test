// The friend-match relay on your own computer, speaking the same protocol as the Cloudflare one
// (both run src/room.js). The tests use it; you can too:
//   node relay/local.mjs 8787      then open the game with ?relay=ws://<this computer>:8787
import { WebSocketServer } from 'ws';
import { RelayRoom } from './src/room.js';

const ROOM = /^\/r\/(dotori-[a-z0-9]{4})$/;

// `delay` holds every message back that many ms each way (a phone on a slow network, for the tests)
export function startRelay(port = 0, { delay = 0 } = {}) {
  let shut = 0; // until when nobody gets in
  // (messages of one socket stay in order, whatever each one's delay)
  const queue = (ws, dir, f) => { if (!delay) { f(); return; } const k = '_q' + dir, at = Math.max((ws[k] || 0) + 1, Date.now() + delay * (0.8 + Math.random() * 0.4)); ws[k] = at; setTimeout(f, at - Date.now()); };
  const rooms = new Map(); // name -> { sockets:Set, room:RelayRoom }
  const meta = new WeakMap();
  const roomOf = (name) => {
    let r = rooms.get(name);
    if (!r) {
      const sockets = new Set();
      r = {
        sockets,
        room: new RelayRoom({
          sockets: () => [...sockets],
          meta: (ws) => meta.get(ws),
          setMeta: (ws, m) => meta.set(ws, m),
          seen: (ws) => ws._pinged || 0,
          send: (ws, text) => queue(ws, 'out', () => { if (ws.readyState === 1) ws.send(text); }),
          close: (ws, code, reason) => { try { ws.close(code, reason); } catch { /* gone */ } },
        }),
      };
      rooms.set(name, r);
    }
    return r;
  };
  const wss = new WebSocketServer({ port, host: '0.0.0.0' });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://relay');
    const m = ROOM.exec(url.pathname);
    if (!m) { ws.close(4404, 'not found'); return; }
    if (Date.now() < shut) { ws.terminate(); return; }
    const r = roomOf(m[1]);
    r.sockets.add(ws);
    r.room.join(ws, { role: url.searchParams.get('role'), sid: url.searchParams.get('sid'), now: Date.now() });
    ws.on('message', (data, isBinary) => {
      const text = isBinary ? '' : data.toString();
      if (text === 'ping') ws._pinged = Date.now();
      queue(ws, 'in', () => { if (r.sockets.has(ws)) r.room.message(ws, text, Date.now()); });
    });
    ws.on('close', () => {
      r.room.leave(ws);
      r.sockets.delete(ws);
      if (!r.sockets.size) rooms.delete(m[1]);
    });
    ws.on('error', () => {});
  });
  return new Promise((resolve) => {
    wss.on('listening', () => {
      const url = `ws://127.0.0.1:${wss.address().port}`;
      resolve({
        url,
        rooms,
        // cut every socket without a goodbye, like a phone losing its signal
        drop() { for (const c of wss.clients) c.terminate(); },
        // ... and out of reach for a while
        outage(ms) { shut = Date.now() + ms; for (const c of wss.clients) c.terminate(); },
        close: () => new Promise((done) => { for (const c of wss.clients) c.terminate(); wss.close(() => done()); }),
      });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const relay = await startRelay(Number(process.argv[2]) || 8787);
  console.log(`dotori relay on ${relay.url} (open the game with ?relay=ws://<this computer's address>:${relay.url.split(':').pop()})`);
}
