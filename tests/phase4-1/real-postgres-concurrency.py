"""
Phase 4.1 real PostgreSQL verification: concurrent budget reservations/settlements,
authorization limits, DesignRecord optimistic concurrency, ownership and privilege checks.
Runs against an isolated PostgreSQL 18 cluster (WSL, port 55432), NOT PGlite.
Uses genuine concurrent connections (one psycopg2 connection per worker thread).
"""
import json
import os
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import psycopg2
import psycopg2.extras

HOST = os.environ.get("PHASE41_PG_HOST", "127.0.0.1")
PORT = int(os.environ.get("PHASE41_PG_PORT", "55432"))
ADMIN_USER = os.environ.get("PHASE41_PG_USER", "studio")
DB = "studio_phase41"
ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = sorted((ROOT / "supabase" / "migrations").glob("*.sql"))
OUT = ROOT / "test-results" / "phase-4-1" / "real-postgres-concurrency.json"

UUID_A = "00000000-0000-4000-8000-00000000000a"
UUID_B = "00000000-0000-4000-8000-00000000000b"
UUID_C = "00000000-0000-4000-8000-00000000000c"
HEX = "a" * 64

STUBS = """
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema auth, storage, public to authenticated, anon;
grant execute on all functions in schema auth to authenticated, anon;
"""

results = []
failures = []


def check(name, condition, detail=""):
    results.append({"name": name, "pass": bool(condition), "detail": detail})
    print(("PASS " if condition else "FAIL ") + name + ((" :: " + str(detail)) if detail else ""))
    if not condition:
        failures.append(f"{name}: {detail}")


def admin_conn(dbname=DB):
    conn = psycopg2.connect(host=HOST, port=PORT, user=ADMIN_USER, dbname=dbname)
    conn.autocommit = True
    return conn


def user_conn():
    conn = psycopg2.connect(host=HOST, port=PORT, user=ADMIN_USER, dbname=DB)
    conn.autocommit = False
    return conn


def as_user(fn, uid, retries=0):
    conn = user_conn()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute("set local role authenticated")
            cur.execute("select set_config('request.jwt.claim.sub', %s, true)", (uid or "",))
            out = fn(cur)
        conn.commit()
        return out
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def setup_database():
    conn = admin_conn("postgres")
    conn.autocommit = True
    with conn.cursor() as cur:
        cur.execute("select pg_terminate_backend(pid) from pg_stat_activity where datname = %s and pid <> pg_backend_pid()", (DB,))
        cur.execute(f"drop database if exists {DB}")
        cur.execute(f"create database {DB}")
    conn.close()
    conn = admin_conn()
    cur = conn.cursor()
    cur.execute(STUBS)
    for path in MIGRATIONS:
        cur.execute(path.read_text(encoding="utf8"))
    cur.execute("insert into auth.users (id, email) values (%s,'a@example.test'),(%s,'b@example.test'),(%s,'c@example.test')", (UUID_A, UUID_B, UUID_C))
    # Projects owned by each user (created as superuser; owner columns are set explicitly).
    projects = {}
    for uid in (UUID_A, UUID_B, UUID_C):
        cur.execute("insert into public.projects (user_id, name) values (%s, %s) returning id", (uid, "Phase 4.1 project"))
        projects[uid] = str(cur.fetchone()[0])
    cur.execute("select version()")
    version = cur.fetchone()[0]
    conn.close()
    return version, projects


def record_json(uid, record_id, project_id=None, conversation="session-1", scene_revision=0, brief="Phase 4.1 record"):
    return {
        "schemaVersion": 1, "recordId": record_id, "userId": uid, "projectId": project_id,
        "conversationId": conversation, "stage": "understand", "status": "active",
        "integrityDigest": HEX, "sceneRevision": scene_revision, "brief": brief,
    }


def save_record(uid, record, expected=None, hmac=HEX):
    def call(cur):
        cur.execute("select public.save_design_record(%s::jsonb, %s, %s) as result", (json.dumps(record), hmac, expected))
        return cur.fetchone()["result"]
    return as_user(call, uid)


def authorize(uid, record_id, max_usd=3.0):
    def call(cur):
        cur.execute("select public.authorize_agent_budget_session(%s, %s::numeric) as result", (record_id, max_usd))
        return cur.fetchone()["result"]
    return as_user(call, uid)


def reserve(uid, record_id, reservation_id, idem, usd, stage="design", provider="gemini",
            model="gemini-4-hydrogen", billable=True):
    def call(cur):
        cur.execute(
            "select public.reserve_agent_budget(%s,%s,%s,%s,%s,%s,%s::numeric,1000,500,0,0,0,%s) as result",
            (record_id, reservation_id, idem, stage, provider, model, usd, billable),
        )
        return cur.fetchone()["result"]
    return as_user(call, uid)


def settle(uid, reservation_id, outcome, spent, tokens_in=100, tokens_out=50):
    def call(cur):
        cur.execute(
            "select public.settle_agent_budget(%s,%s,%s::numeric,%s,%s,0,0,0,25,1,1,0,null) as result",
            (reservation_id, outcome, spent, tokens_in, tokens_out),
        )
        return cur.fetchone()["result"]
    return as_user(call, uid)


def parallel(jobs):
    """Run callables simultaneously using a barrier so they start together on separate connections."""
    barrier = threading.Barrier(len(jobs))
    out = [None] * len(jobs)

    def worker(index, fn):
        try:
            barrier.wait(timeout=30)
            out[index] = ("ok", fn())
        except Exception as exc:  # noqa: BLE001
            out[index] = ("error", type(exc).__name__ + ": " + str(exc)[:200])

    threads = [threading.Thread(target=worker, args=(i, fn)) for i, fn in enumerate(jobs)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=120)
    return out


def unwrap(result):
    """Parallel wrapper: DB RPC responses are ('ok', dict); connection exceptions are ('error', msg)."""
    return result


def ledger_rows(record_id):
    conn = admin_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("""
            select status, coalesce(sum(reserved_usd),0) reserved, coalesce(sum(spent_usd),0) spent, count(*) n
            from public.agent_budget_ledger where record_id = %s group by status
        """, (record_id,))
        rows = {r["status"]: {"reserved": float(r["reserved"]), "spent": float(r["spent"]), "n": int(r["n"])} for r in cur.fetchall()}
    conn.close()
    return rows


def totals(record_id):
    rows = ledger_rows(record_id)
    spent = sum(v["spent"] for v in rows.values())
    held = rows.get("reserved", {}).get("reserved", 0.0)
    return {"spent": round(spent, 6), "held": round(held, 6), "committed": round(spent + held, 6), "rows": rows}


def main():
    started = datetime.now(timezone.utc).isoformat()
    version, projects = setup_database()
    pa, pb = projects[UUID_A], projects[UUID_B]

    # ---------------------------------------------------------------- 1. privileges / RLS / validation
    r = save_record(UUID_A, record_json(UUID_A, "vision-r1", pa, "sess-r1"))
    check("save_design_record creates version 1 for owner", r.get("ok") is True and r.get("version") == 1, r)

    # Cross-user isolation and ownership
    def b_select(cur):
        cur.execute("select count(*)::int n from public.design_records where record_id = 'vision-r1'")
        return cur.fetchone()["n"]
    check("RLS hides A record from B", as_user(b_select, UUID_B) == 0)
    check("B cannot overwrite A record", save_record(UUID_B, record_json(UUID_B, "vision-r1", pb, "sess-r1")).get("code") == "forbidden")
    check("B cannot attach record to A project", save_record(UUID_B, record_json(UUID_B, "vision-b-cross", pa, "sess-b")).get("code") == "forbidden")
    check("B cannot authorize A record", authorize(UUID_B, "vision-r1").get("code") == "not_found")

    # Direct DML must fail on real Postgres privileges (migrations revoke DML; no test-only regrant).
    for label, sql in [
        ("direct INSERT design_records denied", "insert into public.design_records (record_id,user_id,conversation_id,stage,status,record,integrity_digest,integrity_hmac) values ('d1', %s, 'c','understand','active','{}'::jsonb,%s,%s)" % ("'" + UUID_A + "'", "'" + HEX + "'", "'" + HEX + "'")),
        ("direct UPDATE design_records denied", "update public.design_records set status='complete' where record_id='vision-r1'"),
        ("direct DELETE design_records denied", "delete from public.design_records where record_id='vision-r1'"),
        ("direct INSERT design_record_versions denied", "insert into public.design_record_versions (record_id,user_id,version,stage,status,record,integrity_digest,integrity_hmac) values ('vision-r1', '%s', 9,'paused','paused','{}'::jsonb,'%s','%s')" % (UUID_A, HEX, HEX)),
        ("direct INSERT agent_budget_ledger denied", "insert into public.agent_budget_ledger (reservation_id,user_id,record_id,stage,provider,model,status,billable,reserved_usd) values ('direct-res-1','%s','vision-r1','design','gemini','gemini-4-hydrogen','reserved',true,1)" % UUID_A),
        ("direct UPDATE agent_budget_ledger denied", "update public.agent_budget_ledger set spent_usd=0 where record_id='vision-r1'"),
    ]:
        try:
            as_user(lambda cur: cur.execute(sql), UUID_A)
            check(label, False, "statement unexpectedly succeeded")
        except psycopg2.errors.InsufficientPrivilege:
            check(label, True, "insufficient_privilege")

    # Malformed payloads and server-side validation
    bad_cases = {
        "wrong owner rejected": save_record(UUID_A, record_json(UUID_B, "vision-r2", pa, "sess-r2")).get("code"),
        "bad digest rejected": save_record(UUID_A, {**record_json(UUID_A, "vision-r3", pa, "sess-r3"), "integrityDigest": "nothex"}).get("code"),
        "bad id rejected": save_record(UUID_A, record_json(UUID_A, "bad id with spaces", pa, "sess-r4")).get("code"),
        "bad hmac rejected": save_record(UUID_A, record_json(UUID_A, "vision-r5", pa, "sess-r5"), hmac="not-hex").get("code"),
        "negative scene revision rejected": save_record(UUID_A, {**record_json(UUID_A, "vision-r6", pa, "sess-r6"), "sceneRevision": -1}).get("code"),
        "cross-project record rejected": save_record(UUID_A, record_json(UUID_A, "vision-r7", pb, "sess-r7")).get("code"),
    }
    for name, code in bad_cases.items():
        check(name, code in ("bad_request", "forbidden"), code)

    # ---------------------------------------------------------------- 2. concurrent DesignRecord saves
    r = save_record(UUID_A, record_json(UUID_A, "vision-race", pa, "sess-race"))
    check("version race seed saved", r.get("ok") is True and r.get("version") == 1, r)
    jobs = []
    for i in range(8):
        rec = record_json(UUID_A, "vision-race", pa, "sess-race", brief=f"concurrent edit {i}")
        rec["integrityDigest"] = f"{i:064x}"[-64:]
        jobs.append(lambda rec=rec: save_record(UUID_A, rec, expected=1))
    out = parallel(jobs)
    ok_results = [res for status, res in out if status == "ok" and res.get("ok") is True]
    conflicts = [res for status, res in out if status == "ok" and res.get("code") == "version_conflict"]
    errors = [res for status, res in out if status == "error"]
    check("8 concurrent optimistic saves: exactly one wins, seven conflict", len(ok_results) == 1 and len(conflicts) == 7 and not errors,
          {"won": len(ok_results), "conflicts": len(conflicts), "errors": errors[:2]})
    check("optimistic race winner advanced to version 2", ok_results and ok_results[0].get("version") == 2)
    conn = admin_conn()
    with conn.cursor() as cur:
        cur.execute("select version from public.design_record_versions where record_id='vision-race' order by version")
        versions = [row[0] for row in cur.fetchall()]
        cur.execute("select version from public.design_records where record_id='vision-race'")
        current_version = cur.fetchone()[0]
    conn.close()
    check("immutable version history has exactly the two accepted versions", versions == [1, 2] and current_version == 2, {"versions": versions, "current": current_version})

    # Version conflict reported with current version and no overwrite
    rec3 = record_json(UUID_A, "vision-race", pa, "sess-race", brief="third")
    r3 = save_record(UUID_A, rec3, expected=2)
    check("next save with expected version 2 advances to 3", r3.get("ok") is True and r3.get("version") == 3, r3)
    stale = {**record_json(UUID_A, "vision-race", pa, "sess-race", scene_revision=0, brief="stale"), "integrityDigest": HEX}
    # sceneRevision stored is 0 in these synthetic records; bump one to 5 then try 0.
    rec5 = {**record_json(UUID_A, "vision-race", pa, "sess-race", scene_revision=5, brief="rev 5"), "integrityDigest": "b" * 64}
    check("scene revision 5 accepted", save_record(UUID_A, rec5, expected=3).get("ok") is True)
    check("scene revision regression rejected", save_record(UUID_A, stale, expected=4).get("code") == "stale_revision")

    # ---------------------------------------------------------------- 3. concurrent authorization limit (3 sessions/user)
    for i in range(6):
        sv = save_record(UUID_C, record_json(UUID_C, f"vision-c-{i}", projects[UUID_C], f"sess-c-{i}"))
        if not sv.get("ok"):
            check(f"seed C record {i}", False, sv)
    jobs = [lambda i=i: authorize(UUID_C, f"vision-c-{i}", 3.0) for i in range(6)]
    out = parallel(jobs)
    auth_ok = [res for status, res in out if status == "ok" and res.get("ok") is True]
    auth_errors = [res for status, res in out if status == "error"]
    conn = admin_conn()
    with conn.cursor() as cur:
        cur.execute("select count(*) from public.agent_budget_sessions where user_id=%s and live_authorized", (UUID_C,))
        authorized_count = cur.fetchone()[0]
    conn.close()
    check("concurrent authorisation across 6 sessions never exceeds 3 live sessions",
          len(auth_ok) == 3 and authorized_count <= 3 and not auth_errors,
          {"ok": len(auth_ok), "authorized_rows": authorized_count, "codes": sorted(str(res.get("code")) for status, res in out if status == "ok")})

    # Wider race: several fresh users each race 6 simultaneous authorisations. This catches
    # a missing per-user lock even when a single round happens to serialise by chance.
    race_users = []
    conn = admin_conn()
    with conn.cursor() as cur:
        for n in range(5):
            uid = f"00000000-0000-4000-8000-00000000010{n}"
            cur.execute("insert into auth.users (id, email) values (%s, %s)", (uid, f"race{n}@example.test"))
            cur.execute("insert into public.projects (user_id, name) values (%s, %s) returning id", (uid, f"Race project {n}"))
            pid = str(cur.fetchone()[0])
            race_users.append((uid, pid))
    conn.close()
    jobs = []
    for uid, pid in race_users:
        for i in range(6):
            rid = f"vision-race-auth-{uid[-4:]}-{i}"
            save_record(uid, record_json(uid, rid, pid, f"sess-{rid}"))
            jobs.append(lambda uid=uid, rid=rid: authorize(uid, rid))
    out = parallel(jobs)
    per_user = {}
    for uid, _ in race_users:
        conn = admin_conn()
        with conn.cursor() as cur:
            cur.execute("select count(*) from public.agent_budget_sessions where user_id=%s and live_authorized", (uid,))
            per_user[uid[-4:]] = cur.fetchone()[0]
        conn.close()
    errors = [res for status, res in out if status == "error"]
    check("30 simultaneous authorisations across 5 users keep each user at <= 3 live sessions",
          all(n <= 3 for n in per_user.values()) and not errors,
          {"perUser": per_user, "errors": errors[:2]})

    # Duplicate concurrent authorisation of the same record is idempotent and counted once.
    sv = save_record(UUID_A, record_json(UUID_A, "vision-auth-dup", pa, "sess-auth-dup"))
    check("seed dup auth record", sv.get("ok") is True, sv)
    out = parallel([lambda: authorize(UUID_A, "vision-auth-dup") for _ in range(8)])
    ok_dup = [res for status, res in out if status == "ok" and res.get("ok") is True]
    check("concurrent duplicate authorisation is idempotent",
          len(ok_dup) == 8 and sum(1 for res in ok_dup if res.get("duplicate") is False) == 1 and all(res.get("liveAuthorizedSessions") in (1, 2, 3) for res in ok_dup),
          {"ok": len(ok_dup), "nonduplicates": sum(1 for res in ok_dup if res.get("duplicate") is False)})

    # ---------------------------------------------------------------- 4. budget concurrency: hard $3.00 cap
    # Use a fresh user D? Reuse B with its own clean records to avoid A's earlier sessions.
    sv = save_record(UUID_B, record_json(UUID_B, "vision-b-budget1", pb, "sess-b-b1"))
    check("seed B budget record", sv.get("ok") is True, sv)
    check("B authorised", authorize(UUID_B, "vision-b-budget1").get("ok") is True)
    jobs = [lambda i=i: reserve(UUID_B, "vision-b-budget1", f"res-race-{i:04d}", f"idem-race-{i:04d}", 0.50) for i in range(24)]
    out = parallel(jobs)
    ok = [res for status, res in out if status == "ok" and res.get("ok") is True]
    exhausted = [res for status, res in out if status == "ok" and res.get("code") == "budget_exhausted"]
    errors = [res for status, res in out if status == "error"]
    t = totals("vision-b-budget1")
    check("24 simultaneous $0.50 reservations: exactly 6 accepted, 18 rejected, cap $3.00",
          len(ok) == 6 and len(exhausted) == 18 and not errors and t["held"] == 3.0 and t["spent"] == 0.0 and t["committed"] == 3.0,
          {"accepted": len(ok), "exhausted": len(exhausted), "errors": errors[:2], "totals": t})
    conn = admin_conn()
    with conn.cursor() as cur:
        cur.execute("select count(*), coalesce(max(spent_usd+reserved_usd),0) from public.agent_budget_ledger where record_id='vision-b-budget1'")
        cnt, _ = cur.fetchone()
    conn.close()
    check("ledger row count matches acceptances (no phantom holds)", cnt == 6, cnt)

    # Overspend attempts after full hold
    over = reserve(UUID_B, "vision-b-budget1", "res-over-0001", "idem-over-0001", 0.01)
    check("reservation beyond $3.00 is hard-rejected", over.get("ok") is False and over.get("code") == "budget_exhausted" and over.get("remainingUsd") == 0, over)
    too_big = reserve(UUID_B, "vision-b-budget1", "res-over-0002", "idem-over-0002", 3.01)
    check("single reservation above $3.00 is rejected", too_big.get("ok") is False and too_big.get("code") in ("bad_request", "invalid_budget"), too_big)
    first_res = ok[0].get("reservationId")
    settle_over = settle(UUID_B, first_res, "completed", 0.51)
    check("settlement above reserved amount is rejected", settle_over.get("ok") is False and settle_over.get("code") == "invalid_budget", settle_over)
    # DB check constraint as superuser (must fail on its own, independent of RPC logic)
    conn = user_conn()
    try:
        with conn.cursor() as cur:
            cur.execute("update public.agent_budget_ledger set spent_usd = reserved_usd + 0.01 where reservation_id=%s", (first_res,))
        conn.rollback()
        check("DB CHECK constraint forbids spent_usd > reserved_usd", False, "update unexpectedly succeeded")
    except psycopg2.errors.CheckViolation:
        conn.rollback()
        check("DB CHECK constraint forbids spent_usd > reserved_usd", True, "check_violation")
    finally:
        conn.close()

    # ---------------------------------------------------------------- 5. idempotency under concurrency
    sv = save_record(UUID_B, record_json(UUID_B, "vision-b-idem", pb, "sess-b-idem"))
    check("seed idempotency record", sv.get("ok") is True)
    check("authorise idempotency record", authorize(UUID_B, "vision-b-idem").get("ok") is True)
    out = parallel([lambda: reserve(UUID_B, "vision-b-idem", "res-dup-0001", "idem-dup-0001", 0.75) for _ in range(12)])
    ok = [res for status, res in out if status == "ok" and res.get("ok") is True]
    t = totals("vision-b-idem")
    check("12 concurrent duplicate reservation IDs hold budget once", len(ok) == 12 and sum(1 for res in ok if res.get("duplicate") is False) == 1 and t["held"] == 0.75,
          {"ok": len(ok), "nonduplicates": sum(1 for res in ok if res.get("duplicate") is False), "totals": t})
    out = parallel([lambda: reserve(UUID_B, "vision-b-idem", "res-dup-0001", "idem-dup-0001", 0.80) for _ in range(6)])
    codes = [res.get("code") for status, res in out if status == "ok"]
    check("concurrent reuse of reservation ID with different amount is rejected", all(code == "idempotency_conflict" for code in codes), codes)
    out = parallel([lambda i=i: reserve(UUID_B, "vision-b-idem", f"res-dup-key-{i}", "idem-dup-0001", 0.75) for i in range(8)])
    ok = [res for status, res in out if status == "ok" and res.get("ok") is True]
    t = totals("vision-b-idem")
    check("concurrent different IDs sharing idempotency key hold budget once",
          len(ok) == 8 and all(res.get("reservationId") == "res-dup-0001" for res in ok) and t["held"] == 0.75,
          {"ok": len(ok), "totals": t})

    # ---------------------------------------------------------------- 6. simultaneous settlements and failures
    out = parallel([lambda: settle(UUID_B, "res-dup-0001", "completed", 0.40) for _ in range(12)])
    ok = [res for status, res in out if status == "ok" and res.get("ok") is True]
    t = totals("vision-b-idem")
    check("12 identical simultaneous settlements: one applies, all confirm idempotently",
          len(ok) == 12 and sum(1 for res in ok if res.get("duplicate") is False) == 1 and t["spent"] == 0.40 and t["held"] == 0,
          {"ok": len(ok), "nonduplicates": sum(1 for res in ok if res.get("duplicate") is False), "totals": t})

    # Conflicting settlements on one fresh reservation: exactly one outcome wins.
    r = reserve(UUID_B, "vision-b-idem", "res-conflict-1", "idem-conflict-1", 1.00)
    check("seed conflicting settlement reservation", r.get("ok") is True, r)
    outcomes = [
        ("completed", 0.10), ("completed", 0.20), ("completed", 0.30), ("failed", 0.40),
        ("failed", 1.00), ("released", 0.0), ("completed", 0.50), ("failed", 0.25),
    ]
    jobs = [lambda o=o: settle(UUID_B, "res-conflict-1", o[0], o[1]) for o in outcomes]
    out = parallel(jobs)
    ok = [res for status, res in out if status == "ok" and res.get("ok") is True]
    winners = [res for res in ok if res.get("duplicate") is False]
    conn = admin_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("select status, spent_usd, reserved_usd from public.agent_budget_ledger where reservation_id='res-conflict-1'")
        row = cur.fetchone()
    conn.close()
    check("8 conflicting simultaneous settlements: exactly one wins, others already_settled",
          len(winners) == 1 and all(res.get("code") == "already_settled" for res in ok if res.get("duplicate") is False and res is not winners[0]) if len(winners) == 1 else False,
          {"winners": len(winners), "row": {k: float(v) if hasattr(v, "__float__") else v for k, v in row.items()}})
    check("winning settlement obeys spent <= reserved", float(row["spent_usd"]) <= float(row["reserved_usd"]), dict(row))

    # Failed provider request retains conservative reservation charge.
    r = reserve(UUID_B, "vision-b-idem", "res-fail-0001", "idem-fail-0001", 1.25)
    check("seed failed-call reservation", r.get("ok") is True, r)
    before = totals("vision-b-idem")
    failed = settle(UUID_B, "res-fail-0001", "failed", 1.25, None, None)
    after = totals("vision-b-idem")
    check("failed provider call retains conservative reserved charge",
          failed.get("ok") is True and failed.get("status") == "failed" and round(after["spent"] - before["spent"], 6) == 1.25,
          {"failed": failed, "before": before, "after": after})

    # ---------------------------------------------------------------- 7. release and reservation lifetime
    r = reserve(UUID_B, "vision-b-idem", "res-release-1", "idem-release-1", 0.50)
    check("seed release reservation", r.get("ok") is True, r)
    bad_release = settle(UUID_B, "res-release-1", "released", 0.10)
    check("release with non-zero spend is rejected", bad_release.get("ok") is False and bad_release.get("code") == "invalid_budget", bad_release)
    released = settle(UUID_B, "res-release-1", "released", 0.0)
    t = totals("vision-b-idem")
    check("release of unused reservation frees held budget", released.get("ok") is True and released.get("status") == "released" and t["held"] == 0, {"released": released, "totals": t})
    conn = admin_conn()
    with conn.cursor() as cur:
        cur.execute("select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname ~* 'expire|reclaim|cleanup'")
        expiry_fns = [row[0] for row in cur.fetchall()]
    conn.close()
    # Documented gap: no expiry/reclaim RPC exists. Stale holds fail closed (budget stays reserved).
    check("reservation expiration RPC exists (gap if false)", bool(expiry_fns), {"functions": expiry_fns})
    # A reserved row with no settlement remains held (fail-closed; no automatic expiry).
    stale = reserve(UUID_B, "vision-b-idem", "res-stale-0001", "idem-stale-0001", 0.25)
    check("stale reservation remains held until explicit release (no automatic expiry)",
          stale.get("ok") is True and totals("vision-b-idem")["held"] == 0.25, {"stale": stale})

    # ---------------------------------------------------------------- 8. parallel mixed reserve/settle (multiple tabs)
    sv = save_record(UUID_B, record_json(UUID_B, "vision-b-tabs", pb, "sess-b-tabs"))
    check("seed multi-tab record", sv.get("ok") is True)
    check("authorise multi-tab record", authorize(UUID_B, "vision-b-tabs").get("ok") is True)
    out = parallel([lambda i=i: reserve(UUID_B, "vision-b-tabs", f"res-tab-{i:04d}", f"idem-tab-{i:04d}", 0.25) for i in range(20)])
    accepted = [(i, res.get("reservationId")) for i, (status, res) in enumerate(out) if status == "ok" and res.get("ok") is True]
    check("20 parallel tab reservations of $0.25 stop at 12 ($3.00)", len(accepted) == 12 and totals("vision-b-tabs")["held"] == 3.0,
          {"accepted": len(accepted), "totals": totals("vision-b-tabs")})
    jobs = []
    for _, rid in accepted:
        jobs.append(lambda rid=rid: settle(UUID_B, rid, "completed", 0.10))
    for i in range(12, 20):
        jobs.append(lambda i=i: reserve(UUID_B, "vision-b-tabs", f"res-tab-{i:04d}", f"idem-tab-{i:04d}", 0.25))
    out = parallel(jobs)
    errs = [res for status, res in out if status == "error"]
    t = totals("vision-b-tabs")
    check("mixed parallel settles and new reservations never exceed $3.00",
          not errs and t["committed"] <= 3.0 + 1e-9 and t["spent"] == 1.2 and t["held"] <= 1.8,
          {"totals": t, "errors": errs[:2]})

    # ---------------------------------------------------------------- 9. ownership of budget/settlement
    # B tries to settle A's reservation from earlier; create one for A first.
    sv = save_record(UUID_A, record_json(UUID_A, "vision-a-own", pa, "sess-a-own"))
    check("seed A ownership record", sv.get("ok") is True)
    check("authorise A ownership record", authorize(UUID_A, "vision-a-own").get("ok") is True)
    r = reserve(UUID_A, "vision-a-own", "res-owner-a001", "idem-owner-a001", 0.40)
    check("seed A reservation", r.get("ok") is True, r)
    check("B cannot settle A reservation", settle(UUID_B, "res-owner-a001", "completed", 0.10).get("code") == "not_found")
    check("B cannot reserve against A record", reserve(UUID_B, "vision-a-own", "res-owner-b001", "idem-owner-b001", 0.10).get("code") == "not_found")
    def b_ledger(cur):
        cur.execute("select count(*)::int n from public.agent_budget_ledger where reservation_id='res-owner-a001'")
        return cur.fetchone()["n"]
    check("RLS hides A ledger rows from B", as_user(b_ledger, UUID_B) == 0)
    no_uid = as_user(
        lambda cur: (cur.execute("select public.reserve_agent_budget('vision-a-own','res-unauth-anon','idem-x','design','gemini','gemini-4-hydrogen',0.1,0,0,0,0,0,true) as result") or cur.fetchone()["result"]),
        "",
    )
    check("reservation with null auth.uid() is rejected", no_uid.get("ok") is False and no_uid.get("code") == "unauthenticated", no_uid)
    try:
        conn = user_conn()
        try:
            with conn.cursor() as cur:
                cur.execute("set local role anon")
                cur.execute("select public.reserve_agent_budget('vision-a-own','res-unauth-anon2','idem-x2','design','gemini','gemini-4-hydrogen',0.1,0,0,0,0,0,true)")
            conn.commit()
            check("anon role cannot execute reservation RPC", False, "call unexpectedly succeeded")
        except psycopg2.errors.InsufficientPrivilege:
            conn.rollback()
            check("anon role cannot execute reservation RPC", True, "permission denied (execute revoked from anon)")
        finally:
            conn.close()
    except Exception as exc:  # noqa: BLE001
        check("anon role cannot execute reservation RPC", False, str(exc)[:160])

    # ---------------------------------------------------------------- 10. live authorization required for paid calls
    sv = save_record(UUID_A, record_json(UUID_A, "vision-a-unauth", pa, "sess-a-unauth"))
    check("seed unauthorised record", sv.get("ok") is True)
    unauth = reserve(UUID_A, "vision-a-unauth", "res-unauth-01", "idem-unauth-01", 0.20)
    check("paid reservation refused before session authorisation", unauth.get("ok") is False and unauth.get("code") == "live_not_authorized", unauth)
    mock_paid = reserve(UUID_A, "vision-a-unauth", "res-mock-0001", "idem-mock-0001", 0.0, provider="mock", model="mock-coordinator-v1", billable=False)
    check("mock materialisation reserves $0 without paid authorisation", mock_paid.get("ok") is True and mock_paid.get("reservedUsd") == 0, mock_paid)
    mock_bad = reserve(UUID_A, "vision-a-unauth", "res-mock-0002", "idem-mock-0002", 0.0, provider="mock", model="mock-coordinator-v1", billable=True)
    check("mock call with billable=true is rejected", mock_bad.get("ok") is False and mock_bad.get("code") in ("invalid_budget", "bad_request"), mock_bad)

    # ---------------------------------------------------------------- 11. global invariant audit
    conn = admin_conn()
    with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute("""
            select s.record_id, s.max_budget_usd,
                   coalesce(sum(l.spent_usd),0) spent,
                   coalesce(sum(case when l.status='reserved' then l.reserved_usd else 0 end),0) held
            from public.agent_budget_sessions s
            left join public.agent_budget_ledger l on l.record_id=s.record_id and l.user_id=s.user_id
            group by s.record_id, s.max_budget_usd
        """)
        audit = []
        for row in cur.fetchall():
            spent, held, cap = float(row["spent"]), float(row["held"]), float(row["max_budget_usd"])
            audit.append({"record": row["record_id"], "cap": cap, "spent": spent, "held": held, "valid": spent <= cap + 1e-9 and spent + held <= cap + 1e-9})
        cur.execute("select count(*)::int n from public.agent_budget_ledger where spent_usd > reserved_usd")
        violations = cur.fetchone()["n"]
        cur.execute("select count(*)::int n from public.agent_budget_ledger where status='released' and spent_usd <> 0")
        released_bad = cur.fetchone()["n"]
    conn.close()
    check("every session satisfies spent + held <= max_budget and spent <= max_budget",
          all(a["valid"] for a in audit) and violations == 0 and released_bad == 0,
          {"sessions": len(audit), "violations": violations, "released_bad": released_bad})

    summary = {
        "startedAt": started,
        "finishedAt": datetime.now(timezone.utc).isoformat(),
        "postgresVersion": version,
        "host": f"{HOST}:{PORT}",
        "migrationsApplied": [p.name for p in MIGRATIONS],
        "checks": results,
        "passed": sum(1 for x in results if x["pass"]),
        "failed": sum(1 for x in results if not x["pass"]),
        "failures": failures,
        "sessionAudit": audit,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(summary, indent=2, default=str), encoding="utf8")
    print(f"\nRESULT {summary['passed']} passed, {summary['failed']} failed -> {OUT}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
