CREATE TABLE ping (
    ts        INTEGER NOT NULL,
    extid     TEXT NOT NULL,
    roomid    TEXT NOT NULL,      -- 8-char SHA-256 truncated hash, hashed client-side
    uid       TEXT NOT NULL       -- 8-char SHA-256 truncated hash, hashed client-side
);
CREATE INDEX idx_ping_extid_ts ON ping(extid, ts); -- filter by extension, bucket by time
