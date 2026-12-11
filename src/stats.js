// All aggregation happens in memory: each endpoint runs a single query that
// uses idx_ping_extid_ts, so D1 rows read == rows in the requested range.

const DAY_MS = 24 * 60 * 60 * 1000;

export const dayKey = ts => new Date(ts).toISOString().slice(0, 10);

// Monday (UTC) of the ISO week containing ts.
export const weekKey = ts => {
  const d = new Date(ts);
  return dayKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * DAY_MS);
};

// Sessions are sliced by (roomid, uid, UTC-12 day): DMs keep rooms open for
// days, and users can attend multiple sessions in one week. UTC-12 shifts the
// day boundary to noon UTC so US evening sessions don't split across two days.
const sessionDay = ts => dayKey(ts - 12 * 60 * 60 * 1000);

// Rooms with exactly one user. roomUsers: Map roomid -> Set of uids.
function countSolo(roomUsers) {
  let n = 0;
  for (const users of roomUsers.values()) if (users.size === 1) n++;
  return n;
}

function bucketList(map, withRooms) {
  return [...map.keys()].sort().map(date => {
    const b = map.get(date);
    return withRooms
      ? { date, rooms: b.rooms.size, solo_rooms: countSolo(b.rooms), users: b.users.size }
      : { date, users: b.users.size };
  });
}

// rows: [{ts, roomid, uid}] for one extid. bucketFns: { name: ts => key }.
export function aggregate(rows, bucketFns = {}) {
  const rooms = new Set();
  const users = new Set();
  const roomUsers = new Map();
  const sessions = new Map();
  const noRoomUsers = new Set();
  const buckets = {};
  const noRoomBuckets = {};
  for (const name in bucketFns) {
    buckets[name] = new Map();
    noRoomBuckets[name] = new Map();
  }

  for (const { ts, roomid, uid } of rows) {
    if (roomid === '') {
      noRoomUsers.add(uid);
      for (const name in bucketFns) {
        const key = bucketFns[name](ts);
        let b = noRoomBuckets[name].get(key);
        if (!b) noRoomBuckets[name].set(key, b = { users: new Set() });
        b.users.add(uid);
      }
      continue;
    }

    rooms.add(roomid);
    users.add(uid);

    let ru = roomUsers.get(roomid);
    if (!ru) roomUsers.set(roomid, ru = new Set());
    ru.add(uid);

    const sk = `${roomid}|${uid}|${sessionDay(ts)}`;
    const s = sessions.get(sk);
    if (!s) sessions.set(sk, { min: ts, max: ts });
    else { if (ts < s.min) s.min = ts; if (ts > s.max) s.max = ts; }

    for (const name in bucketFns) {
      const key = bucketFns[name](ts);
      let b = buckets[name].get(key);
      // rooms: roomid -> Set of uids, so solo rooms can be counted per bucket.
      if (!b) buckets[name].set(key, b = { rooms: new Map(), users: new Set() });
      let bru = b.rooms.get(roomid);
      if (!bru) b.rooms.set(roomid, bru = new Set());
      bru.add(uid);
      b.users.add(uid);
    }
  }

  const solo = countSolo(roomUsers);

  // Cap at 12h guards against forgotten open tabs. Single-ping slices (closing
  // ping lost or day boundary crossed) have no measurable duration; leave them
  // out of the average.
  let durSum = 0, durCount = 0;
  for (const { min, max } of sessions.values()) {
    const dur = Math.min((max - min) / 3600000, 12);
    if (dur > 0) { durSum += dur; durCount++; }
  }

  const result = {
    rooms: rooms.size,
    solo_rooms: solo,
    users: users.size,
    avg_duration_hours: durCount ? Math.round(durSum / durCount * 10) / 10 : 0,
    no_room: { users: noRoomUsers.size },
  };
  for (const name in bucketFns) {
    result[name] = bucketList(buckets[name], true);
    result.no_room[name] = bucketList(noRoomBuckets[name], false);
  }
  return result;
}

export async function getToday(db, extids) {
  if (!extids.length) return { rows_read: 0, data: [] };
  const since = Date.now() - DAY_MS;
  const { results, meta } = await db
    .prepare(`SELECT ts, extid, roomid, uid FROM ping WHERE extid IN (${extids.map(() => '?').join(',')}) AND ts >= ?`)
    .bind(...extids, since)
    .all();

  const byExt = new Map(extids.map(id => [id, []]));
  for (const row of results) byExt.get(row.extid)?.push(row);
  return { rows_read: meta.rows_read, data: extids.map(extid => ({ extid, ...aggregate(byExt.get(extid)) })) };
}

// from/to: inclusive 'YYYY-MM-DD' UTC days.
export async function getExt(db, extid, from, to) {
  const { results, meta } = await db
    .prepare('SELECT ts, roomid, uid FROM ping WHERE extid = ? AND ts >= ? AND ts < ?')
    .bind(extid, Date.parse(from), Date.parse(to) + DAY_MS)
    .all();
  return { rows_read: meta.rows_read, data: { extid, from, to, ...aggregate(results, { days: dayKey, weeks: weekKey }) } };
}
