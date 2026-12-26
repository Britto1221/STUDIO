#!/bin/sh
# Isolated PostgreSQL cluster for Phase 4.1 real-concurrency verification.
# Runs inside WSL Ubuntu PostgreSQL 18 on port 55432 with trust auth (test-only, loopback/LAN bind).
set -e
PGBIN=/usr/lib/postgresql/18/bin
D=/tmp/studio-pg-4-1
if [ ! -f "$D/PG_VERSION" ]; then
  "$PGBIN/initdb" -D "$D" -U studio --auth=trust >/tmp/studio-pg-init.log 2>&1
fi
if ! "$PGBIN/pg_ctl" -D "$D" status >/dev/null 2>&1; then
  "$PGBIN/pg_ctl" -D "$D" -l /tmp/studio-pg.log \
    -o "-p 55432 -c listen_addresses=0.0.0.0 -k /tmp -c max_connections=200" start >/dev/null
fi
sleep 1
"$PGBIN/pg_isready" -h 127.0.0.1 -p 55432
hostname -I
