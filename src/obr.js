import OBR from '@owlbear-rodeo/sdk';

const BASE = 'https://ext.friendlymimic.com';

// Captured sync — document.currentScript is null inside any async/callback
const scriptSrc = document.currentScript.src;

const extid = new URL(scriptSrc).searchParams.get('extid');

if (extid) {
  async function h(value) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
    return [...new Uint8Array(buf)].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  if (!OBR.isAvailable) {
    let localUid = localStorage.getItem('_mimic_uid');
    if (!localUid) {
      localUid = crypto.randomUUID();
      localStorage.setItem('_mimic_uid', localUid);
    }
    h(localUid).then(uid => {
      fetch(`${BASE}/hb?extid=${encodeURIComponent(extid)}&roomid=&uid=${uid}`, { keepalive: true }).catch(() => {});
    });
  } else {
    OBR.onReady(async () => {
      const [r, u] = await Promise.all([h(OBR.room.id), h(OBR.player.id)]);
      const url = `${BASE}/hb?extid=${encodeURIComponent(extid)}&roomid=${r}&uid=${u}`;

      function ping() {
        fetch(url, { keepalive: true }).catch(() => {});
      }

      ping();
      setInterval(ping, 15 * 60 * 1000);
      addEventListener('pagehide', ping);
    });
  }
}
