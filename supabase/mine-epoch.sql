-- Manual reset audit only. The keeper lease prevents stale writes, not this table.
-- 1. Acquire the lease by setting antmine.settings.lease_until ahead for id = 1
--    only if lease_until < now(). Commit and confirm one row changed. Wait for
--    any prior keeper to finish and verify no run is active before exporting.
-- 2. Export the current colony row and run scripts/reset-mine.ts offline.
-- 3. In one transaction, lock the settings and colony rows. Abort if the lease
--    expired or the exported tick/snapshot changed. UPDATE antmine.colonies
--    directly, replacing only snapshot for the intended id (keep tick/genesis).
--    INSERT the next epoch below with the previous snapshot and both ticks.
-- 4. Release the lease by setting lease_until = 'epoch' and commit.
create table if not exists antmine.mine_epochs (
  id bigserial primary key,
  colony text not null,
  epoch int not null,
  reset_tick bigint not null,
  prev_tick bigint,
  prev_snapshot jsonb,
  note text,
  created_at timestamptz not null default now(),
  unique (colony, epoch)
);

alter table antmine.mine_epochs enable row level security;
