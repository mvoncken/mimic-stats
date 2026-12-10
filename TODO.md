# TODO

- [ ] **Delete pings before 2026-12-01** (blocked until D1 daily read limit resets, 2026-12-10 00:00 UTC).
  Deploy the new stats pages first so the old full-scan page doesn't burn the quota again.
  ```
  npx wrangler d1 execute mimic-stats --remote --command "DELETE FROM ping WHERE ts < 1796083200000"
  ```
  `1796083200000` = 2026-12-01 00:00 UTC. Full table scan, one-off. Irreversible except via D1 Time Travel.
