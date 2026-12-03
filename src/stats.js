const RANGE_MS = {
  '24h': 24 * 60 * 60 * 1000,
  '7d':  7  * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  'all': null,
};

export async function getStats(db, range) {
  const ms = RANGE_MS[range] ?? RANGE_MS['7d'];
  const since = ms != null ? Date.now() - ms : 0;

  const bucket = range === '24h'
    ? "strftime('%Y-%m-%d %H:00', datetime(ts/1000, 'unixepoch'))"
    : "date(ts/1000, 'unixepoch')";

  const { results: extids } = await db
    .prepare('SELECT DISTINCT extid FROM ping WHERE ts >= ?')
    .bind(since)
    .all();

  const result = [];

  for (const { extid } of extids) {
    const totals = await db.prepare(`
      SELECT
        COUNT(DISTINCT roomid) AS rooms,
        COUNT(DISTINCT uid)    AS users,
        (
          SELECT AVG(dur) FROM (
            -- Slice by (roomid, uid, UTC-12 day): DMs keep rooms open for days,
            -- and users can attend multiple sessions in one week. UTC-12 shifts
            -- the day boundary to noon UTC so US evening sessions don't split
            -- across two days. Cap at 12h guards against forgotten open tabs.
            SELECT MIN((MAX(ts) - MIN(ts)) / 3600000.0, 12.0) AS dur
            FROM ping
            WHERE extid = ? AND ts >= ? AND roomid != ''
            GROUP BY roomid, uid, date((ts/1000 - 43200), 'unixepoch')
          )
          -- Single-ping slices (closing ping lost or day boundary crossed)
          -- have no measurable duration; leave them out of the average.
          WHERE dur > 0
        ) AS avg_duration_hours
      FROM ping
      WHERE extid = ? AND ts >= ? AND roomid != ''
    `).bind(extid, since, extid, since).first();

    const { results: buckets } = await db.prepare(`
      SELECT
        ${bucket}                  AS date,
        COUNT(DISTINCT roomid)     AS rooms,
        COUNT(DISTINCT uid)        AS users
      FROM ping
      WHERE extid = ? AND ts >= ? AND roomid != ''
      GROUP BY ${bucket}
      ORDER BY date
    `).bind(extid, since).all();

    const solo = await db.prepare(`
      SELECT COUNT(*) AS solo_rooms FROM (
        SELECT roomid FROM ping
        WHERE extid = ? AND ts >= ? AND roomid != ''
        GROUP BY roomid HAVING COUNT(DISTINCT uid) = 1
      )
    `).bind(extid, since).first();

    const no_room_total = await db.prepare(`
      SELECT COUNT(DISTINCT uid) AS users
      FROM ping
      WHERE extid = ? AND ts >= ? AND roomid = ''
    `).bind(extid, since).first();

    const { results: no_room_buckets } = await db.prepare(`
      SELECT
        ${bucket}              AS date,
        COUNT(DISTINCT uid)    AS users
      FROM ping
      WHERE extid = ? AND ts >= ? AND roomid = ''
      GROUP BY ${bucket}
      ORDER BY date
    `).bind(extid, since).all();

    result.push({
      extid,
      rooms: totals.rooms ?? 0,
      solo_rooms: solo.solo_rooms ?? 0,
      users: totals.users ?? 0,
      avg_duration_hours: Math.round((totals.avg_duration_hours ?? 0) * 10) / 10,
      buckets,
      no_room: {
        users: no_room_total.users ?? 0,
        buckets: no_room_buckets,
      },
    });
  }

  return result;
}
