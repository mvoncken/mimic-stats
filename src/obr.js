import OBR from '@owlbear-rodeo/sdk';

const BASE = 'https://ext.friendlymimic.com';

// Captured sync — document.currentScript is null inside any async/callback
const scriptSrc = document.currentScript.src;

const extid = new URL(scriptSrc).searchParams.get('extid');

const ROOM_MIN_GAP = 5 * 60 * 1000;    // open + close pings only; dedupe reloads/re-opens
const INDEX_INTERVAL = 60 * 60 * 1000; // index stats bucket by hour at the finest

if (extid) {
  async function h(value) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
    return [...new Uint8Array(buf)].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Throttle per URL via localStorage, so reloads, re-opened iframes and
  // multiple tabs share one budget. Falls back to in-memory if storage is blocked.
  const mem = {};
  function throttledPing(url, interval) {
    const key = '_mimic_hb:' + url;
    const now = Date.now();
    let last = mem[key] || 0;
    try { last = Math.max(last, Number(localStorage.getItem(key)) || 0); } catch {}
    if (now - last < interval) return;
    mem[key] = now;
    try { localStorage.setItem(key, String(now)); } catch {}
    fetch(url, { keepalive: true }).catch(() => {});
  }

  if (!OBR.isAvailable) {
    let localUid;
    try {
      localUid = localStorage.getItem('_mimic_uid');
      if (!localUid) {
        localUid = crypto.randomUUID();
        localStorage.setItem('_mimic_uid', localUid);
      }
    } catch {
      localUid = crypto.randomUUID();
    }
    h(localUid).then(uid => {
      throttledPing(`${BASE}/hb?ext=${encodeURIComponent(extid)}&room=&u=${uid}`, INDEX_INTERVAL);
    });
  } else {
    OBR.onReady(async () => {
      const [r, u] = await Promise.all([h(OBR.room.id), h(OBR.player.id)]);
      const url = `${BASE}/hb?ext=${encodeURIComponent(extid)}&room=${r}&u=${u}`;
      // Stats use MAX(ts) - MIN(ts) per session, so an opening and a closing
      // ping are enough. No keep-alive: if pagehide never fires (crash, mobile
      // kill) the session's duration is lost.
      throttledPing(url, ROOM_MIN_GAP);
      addEventListener('pagehide', () => throttledPing(url, ROOM_MIN_GAP));
    });
  }
}
