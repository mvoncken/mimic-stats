# TODO

- [x] **Old pings removed** (2026-12-10): the database was deleted and recreated instead of
  DELETE, which counts every row (+ index) as written. All history before 2026-12-10 is gone.
