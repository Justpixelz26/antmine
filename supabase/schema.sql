-- Antmine. Everything lives in its own schema; the only things outside it are the antmine_* functions.
create schema if not exists antmine;
revoke all on schema antmine from public;
create table if not exists antmine.settings (id int primary key default 1 check (id = 1), secret_hash text not null, lease_until timestamptz not null default 'epoch', runs bigint not null default 0, last_ok timestamptz, last_error text, coin jsonb);
create table if not exists antmine.cursors (mint text, address text, newest text not null, slot bigint not null, updated_at timestamptz not null default now(), primary key (mint, address));
-- Every signature we have ever seen. state: 0 waiting, 1 read, 2 failed on-chain
create table if not exists antmine.sigs (sig text primary key, mint text not null, slot bigint not null, state smallint not null default 0, tries int not null default 0, seen_at timestamptz not null default now());
create index if not exists sigs_waiting on antmine.sigs (mint, slot) where state = 0;
create table if not exists antmine.prices (minute bigint primary key, usd numeric not null check (usd > 0), source text not null);
create table if not exists antmine.trades (sig text not null, idx int not null, mint text not null, slot bigint not null, time bigint not null, venue text not null, buy boolean not null, trader text not null, sol bigint not null, fee bigint not null check (fee >= 0), bps int not null, sol_usd numeric not null, fee_usd_micros bigint not null, primary key (sig, idx));
create index if not exists trades_mint_time on antmine.trades (mint, time desc);
create table if not exists antmine.payouts (sig text not null, idx int not null, mint text not null, slot bigint not null, time bigint not null, total bigint not null, recipients int not null, primary key (sig, idx));
create index if not exists payouts_mint_time on antmine.payouts (mint, time desc);
create table if not exists antmine.payout_wallets (sig text not null, idx int not null, n int not null, wallet text not null, lamports bigint not null, primary key (sig, idx, n), foreign key (sig, idx) references antmine.payouts on delete cascade);
create index if not exists payout_wallets_wallet on antmine.payout_wallets (wallet);
create table if not exists antmine.totals (mint text primary key, fee_lamports numeric not null default 0, fee_usd_micros numeric not null default 0, trades bigint not null default 0, paid_lamports numeric not null default 0, payouts bigint not null default 0);
create table if not exists antmine.colonies (id text primary key, genesis bigint not null, tick bigint not null, snapshot jsonb not null, updated_at timestamptz not null default now());
create table if not exists antmine.events (id bigserial primary key, colony text not null, key text not null, tick bigint not null, body jsonb not null, unique (colony, key));
create index if not exists events_colony_tick on antmine.events (colony, tick);
do $$ declare t text; begin foreach t in array array['settings','cursors','sigs','prices','trades','payouts','payout_wallets','totals','colonies','events'] loop execute format('alter table antmine.%I enable row level security', t); end loop; end $$;

create or replace function antmine.check_secret(s text) returns void language plpgsql stable set search_path = '' as $$
begin if not exists (select 1 from antmine.settings where secret_hash = encode(sha256(convert_to(s, 'UTF8')), 'hex')) then raise exception 'not allowed' using errcode = '42501'; end if; end $$;

-- One job at a time, even if two schedulers fire together.
create or replace function public.antmine_begin(p_secret text, p_mint text, p_seconds int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n bigint; begin
  perform antmine.check_secret(p_secret);
  update antmine.settings set lease_until = now() + make_interval(secs => p_seconds), runs = runs + 1 where id = 1 and lease_until < now() returning runs into n;
  if n is null then return null; end if;
  return jsonb_build_object('run', n, 'coin', (select coin from antmine.settings where id = 1),
    'cursors', coalesce((select jsonb_object_agg(address, jsonb_build_object('sig', newest, 'slot', slot)) from antmine.cursors where mint = p_mint), '{}'::jsonb));
end $$;
create or replace function public.antmine_end(p_secret text, p_error text, p_coin jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin perform antmine.check_secret(p_secret); update antmine.settings set lease_until = 'epoch', last_error = p_error, last_ok = case when p_error is null then now() else last_ok end, coin = coalesce(p_coin, coin) where id = 1; end $$;
-- Signatures and the cursor move together, so a crash can never skip a gap.
create or replace function public.antmine_found(p_secret text, p_mint text, p_address text, p_sigs jsonb, p_newest text, p_slot bigint) returns int language plpgsql security definer set search_path = '' as $$
declare n int; begin
  perform antmine.check_secret(p_secret);
  insert into antmine.sigs (sig, mint, slot, state) select s->>'sig', p_mint, (s->>'slot')::bigint, case when (s->>'failed')::boolean then 2 else 0 end from jsonb_array_elements(p_sigs) s on conflict (sig) do nothing; get diagnostics n = row_count;
  if p_newest is not null then insert into antmine.cursors (mint, address, newest, slot) values (p_mint, p_address, p_newest, p_slot) on conflict (mint, address) do update set newest = excluded.newest, slot = excluded.slot, updated_at = now() where excluded.slot >= antmine.cursors.slot; end if;
  return n;
end $$;
create or replace function public.antmine_waiting(p_secret text, p_mint text, p_limit int) returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform antmine.check_secret(p_secret);
  return jsonb_build_object('left', (select count(*) from antmine.sigs where mint = p_mint and state = 0), 'sigs', coalesce((select jsonb_agg(sig) from (select sig from antmine.sigs where mint = p_mint and state = 0 order by tries, slot, sig limit p_limit) q), '[]'::jsonb)); end $$;
create or replace function public.antmine_prices(p_secret text, p_minutes jsonb, p_new jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform antmine.check_secret(p_secret);
  insert into antmine.prices (minute, usd, source) select (q->>'minute')::bigint, (q->>'usd')::numeric, q->>'source' from jsonb_array_elements(p_new) q on conflict (minute) do nothing;
  return coalesce((select jsonb_object_agg(minute::text, usd::text) from antmine.prices where minute in (select value::bigint from jsonb_array_elements_text(p_minutes))), '{}'::jsonb); end $$;
-- Totals only ever count rows that were actually inserted, so replaying a transaction changes nothing.
create or replace function public.antmine_commit(p_secret text, p_mint text, p_done jsonb, p_retry jsonb, p_trades jsonb, p_payouts jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t record; o record; begin
  perform antmine.check_secret(p_secret);
  with rows as (
    insert into antmine.trades (sig, idx, mint, slot, time, venue, buy, trader, sol, fee, bps, sol_usd, fee_usd_micros)
    select q->>'sig', (q->>'idx')::int, p_mint, (q->>'slot')::bigint, (q->>'time')::bigint, q->>'venue', (q->>'buy')::boolean, q->>'trader', (q->>'sol')::bigint, (q->>'fee')::bigint, (q->>'bps')::int, r.usd, floor((q->>'fee')::numeric * r.usd / 1000)
    from jsonb_array_elements(p_trades) q join antmine.prices r on r.minute = ((q->>'time')::bigint / 60) * 60 on conflict (sig, idx) do nothing returning fee, fee_usd_micros)
  select count(*) n, coalesce(sum(fee), 0) f, coalesce(sum(fee_usd_micros), 0) u into t from rows;
  with rows as (insert into antmine.payouts (sig, idx, mint, slot, time, total, recipients) select q->>'sig', (q->>'idx')::int, p_mint, (q->>'slot')::bigint, (q->>'time')::bigint, (q->>'total')::bigint, (q->>'recipients')::int from jsonb_array_elements(p_payouts) q on conflict (sig, idx) do nothing returning total)
  select count(*) n, coalesce(sum(total), 0) s into o from rows;
  insert into antmine.payout_wallets (sig, idx, n, wallet, lamports) select q->>'sig', (q->>'idx')::int, w.ordinality, w.value->>'wallet', (w.value->>'lamports')::bigint from jsonb_array_elements(p_payouts) q, jsonb_array_elements(q->'list') with ordinality w on conflict do nothing;
  insert into antmine.totals (mint, fee_lamports, fee_usd_micros, trades, paid_lamports, payouts) values (p_mint, t.f, t.u, t.n, o.s, o.n) on conflict (mint) do update set fee_lamports = antmine.totals.fee_lamports + excluded.fee_lamports, fee_usd_micros = antmine.totals.fee_usd_micros + excluded.fee_usd_micros, trades = antmine.totals.trades + excluded.trades, paid_lamports = antmine.totals.paid_lamports + excluded.paid_lamports, payouts = antmine.totals.payouts + excluded.payouts;
  update antmine.sigs set state = 1 where sig in (select value from jsonb_array_elements_text(p_done)) and state = 0;
  update antmine.sigs set tries = tries + 1 where sig in (select value from jsonb_array_elements_text(p_retry)) and state = 0;
  return jsonb_build_object('trades', t.n, 'payouts', o.n);
end $$;
-- Hatches exactly one worker per p_micros of fees, and one surface run per real payout. Keys make both safe to repeat.
create or replace function public.antmine_hatch(p_secret text, p_mint text, p_colony text, p_micros bigint, p_tick bigint, p_since bigint, p_now bigint) returns int language plpgsql security definer set search_path = '' as $$
declare have bigint; want bigint; begin
  perform antmine.check_secret(p_secret);
  select floor(coalesce(max(fee_usd_micros), 0) / p_micros) into want from antmine.totals where mint = p_mint;
  select coalesce(sum((body->>'n')::bigint), 0) into have from antmine.events where colony = p_colony and body->>'type' = 'spawn';
  if want > have then insert into antmine.events (colony, key, tick, body) values (p_colony, 'spawn:' || have, p_tick, jsonb_build_object('type', 'spawn', 'n', want - have)) on conflict do nothing; end if;
  -- Pump.fun pays one round over many transactions, so each five minute window becomes a single run once it has closed.
  insert into antmine.events (colony, key, tick, body)
    select p_colony, 'payout:' || w, p_tick + 280 * (row_number() over (order by w) - 1), jsonb_build_object('type', 'payout', 'lamports', total, 'recipients', people, 'sig', sig)
    from (select time / 300 as w, sum(total)::bigint as total, sum(recipients)::int as people, (array_agg(sig order by slot, idx))[1] as sig from antmine.payouts where mint = p_mint and time >= p_since group by 1) q
    where (w + 1) * 300 + 60 < p_now on conflict do nothing;
  return greatest(0, want - have);
end $$;
create or replace function public.antmine_colony(p_secret text, p_id text, p_with_snapshot boolean) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform antmine.check_secret(p_secret);
  return (select jsonb_build_object('genesis', c.genesis, 'tick', c.tick, 'snapshot', case when p_with_snapshot then c.snapshot end, 'updated', extract(epoch from c.updated_at) * 1000,
    'events', coalesce((select jsonb_agg(e.body || jsonb_build_object('tick', e.tick) order by e.tick, e.id) from antmine.events e where e.colony = c.id and e.tick >= c.tick), '[]'::jsonb)) from antmine.colonies c where c.id = p_id); end $$;
create or replace function public.antmine_save(p_secret text, p_id text, p_genesis bigint, p_tick bigint, p_snapshot jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin perform antmine.check_secret(p_secret);
  insert into antmine.colonies (id, genesis, tick, snapshot) values (p_id, p_genesis, p_tick, p_snapshot) on conflict (id) do update set tick = excluded.tick, snapshot = excluded.snapshot, updated_at = now() where excluded.tick > antmine.colonies.tick; end $$;
create or replace function public.antmine_money(p_secret text, p_mint text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform antmine.check_secret(p_secret);
  return jsonb_build_object('totals', (select to_jsonb(t) - 'mint' from antmine.totals t where t.mint = p_mint), 'waiting', (select count(*) from antmine.sigs where mint = p_mint and state = 0),
    'rounds', (select count(distinct time / 300) from antmine.payouts where mint = p_mint),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('sig', sig, 'time', time, 'total', total::text, 'recipients', people, 'txs', txs) order by time desc) from (select (array_agg(sig order by slot, idx))[1] as sig, max(time) as time, sum(total)::bigint as total, sum(recipients)::int as people, count(*)::int as txs from antmine.payouts where mint = p_mint group by time / 300 order by 2 desc limit 25) q), '[]'::jsonb),
    'trades', coalesce((select jsonb_agg(jsonb_build_object('sig', sig, 'time', time, 'buy', buy, 'sol', sol::text, 'fee', fee::text)) from (select * from antmine.trades where mint = p_mint order by time desc, idx desc limit 12) q), '[]'::jsonb),
    'ok', (select extract(epoch from last_ok) * 1000 from antmine.settings), 'coin', (select coin from antmine.settings)); end $$;
create or replace function public.antmine_wallet(p_secret text, p_mint text, p_wallet text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform antmine.check_secret(p_secret);
  return (select jsonb_build_object('total', coalesce(sum(w.lamports), 0)::text, 'count', count(*), 'list', coalesce(jsonb_agg(jsonb_build_object('sig', w.sig, 'time', p.time, 'lamports', w.lamports::text) order by p.time desc) filter (where rn <= 50), '[]'::jsonb))
    from (select q.*, row_number() over (order by p2.time desc, q.idx desc) rn from antmine.payout_wallets q join antmine.payouts p2 using (sig, idx) where q.wallet = p_wallet and p2.mint = p_mint) w join antmine.payouts p using (sig, idx)); end $$;
