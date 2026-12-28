-- Ryder La Dehesa: datos y funciones.
-- Nadie toca las tablas directamente: todo pasa por las funciones de abajo.

create table public.ryder_admin (
  id int primary key default 1 check (id = 1),
  salt text not null default gen_random_uuid()::text,
  pin_hash text,
  fails int not null default 0,
  locked_until timestamptz
);
insert into public.ryder_admin default values;

create table public.ryder_matches (
  id uuid primary key default gen_random_uuid(),
  pos int not null,
  points int not null default 1 check (points between 1 and 20)
);

create table public.ryder_duels (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.ryder_matches (id) on delete cascade,
  pos int not null check (pos between 0 and 1),
  red text not null check (char_length(red) between 1 and 24),
  blue text not null check (char_length(blue) between 1 and 24),
  red_hcp numeric(4, 1) not null check (red_hcp between -10 and 60),
  blue_hcp numeric(4, 1) not null check (blue_hcp between -10 and 60),
  -- Golpes que se dan: positivo los recibe el rojo, negativo el azul.
  given int not null check (given between -54 and 54),
  unique (match_id, pos)
);

create table public.ryder_scores (
  duel_id uuid not null references public.ryder_duels (id) on delete cascade,
  hole int not null check (hole between 1 and 18),
  red int not null check (red between 1 and 20),
  blue int not null check (blue between 1 and 20),
  updated_at timestamptz not null default now(),
  primary key (duel_id, hole)
);

alter table public.ryder_admin enable row level security;
alter table public.ryder_matches enable row level security;
alter table public.ryder_duels enable row level security;
alter table public.ryder_scores enable row level security;
revoke all on public.ryder_admin, public.ryder_matches, public.ryder_duels, public.ryder_scores from anon, authenticated;

-- Comprueba el PIN. No lanza error, para que el contador de fallos se guarde.
create function public.ryder_pin_ok(p_pin text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a public.ryder_admin;
begin
  select * into a from public.ryder_admin where id = 1 for update;
  if a.pin_hash is null or a.locked_until > now() then return false; end if;
  if a.pin_hash = encode(sha256(convert_to(a.salt || coalesce(p_pin, ''), 'UTF8')), 'hex') then
    update public.ryder_admin set fails = 0, locked_until = null where id = 1;
    return true;
  end if;
  update public.ryder_admin
    set fails = case when a.fails >= 9 then 0 else a.fails + 1 end,
        locked_until = case when a.fails >= 9 then now() + interval '1 minute' end
    where id = 1;
  return false;
end $$;

create function public.ryder_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'has_pin', (select pin_hash is not null from public.ryder_admin where id = 1),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'pos', m.pos, 'points', m.points, 'duels', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', d.id, 'red', d.red, 'blue', d.blue, 'red_hcp', d.red_hcp, 'blue_hcp', d.blue_hcp, 'given', d.given,
          'scores', coalesce((select jsonb_object_agg(s.hole, jsonb_build_array(s.red, s.blue))
                              from public.ryder_scores s where s.duel_id = d.id), '{}'::jsonb)) order by d.pos)
        from public.ryder_duels d where d.match_id = m.id), '[]'::jsonb)) order by m.pos)
      from public.ryder_matches m), '[]'::jsonb));
$$;

-- La usa cualquier jugador con el enlace.
create function public.ryder_save_hole(p_duel uuid, p_hole int, p_red int, p_blue int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.ryder_duels where id = p_duel) then
    return jsonb_build_object('ok', false, 'error', 'gone');
  end if;
  insert into public.ryder_scores (duel_id, hole, red, blue) values (p_duel, p_hole, p_red, p_blue)
  on conflict (duel_id, hole) do update set red = excluded.red, blue = excluded.blue, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- Solo funciona la primera vez, cuando todavía no hay PIN.
create function public.ryder_set_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then return jsonb_build_object('ok', false, 'error', 'format'); end if;
  update public.ryder_admin set pin_hash = encode(sha256(convert_to(salt || p_pin, 'UTF8')), 'hex')
    where id = 1 and pin_hash is null;
  return jsonb_build_object('ok', found);
end $$;

create function public.ryder_check_pin(p_pin text) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('ok', public.ryder_pin_ok(p_pin));
$$;

create function public.ryder_save_match(p_pin text, p_match jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; d jsonb; i int := 0;
begin
  if not public.ryder_pin_ok(p_pin) then return jsonb_build_object('ok', false, 'error', 'pin'); end if;
  if jsonb_array_length(p_match -> 'duels') not between 1 and 2 then
    return jsonb_build_object('ok', false, 'error', 'duels');
  end if;
  v_id := (p_match ->> 'id')::uuid;
  if v_id is null then
    insert into public.ryder_matches (pos, points)
      values ((select coalesce(max(pos), 0) + 1 from public.ryder_matches), (p_match ->> 'points')::int)
      returning id into v_id;
  else
    update public.ryder_matches set points = (p_match ->> 'points')::int where id = v_id;
    if not found then return jsonb_build_object('ok', false, 'error', 'gone'); end if;
  end if;
  for d in select * from jsonb_array_elements(p_match -> 'duels') loop
    insert into public.ryder_duels (match_id, pos, red, blue, red_hcp, blue_hcp, given)
      values (v_id, i, trim(d ->> 'red'), trim(d ->> 'blue'), (d ->> 'red_hcp')::numeric, (d ->> 'blue_hcp')::numeric, (d ->> 'given')::int)
    on conflict (match_id, pos) do update set red = excluded.red, blue = excluded.blue,
      red_hcp = excluded.red_hcp, blue_hcp = excluded.blue_hcp, given = excluded.given;
    i := i + 1;
  end loop;
  delete from public.ryder_duels where match_id = v_id and pos >= i;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create function public.ryder_delete_match(p_pin text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.ryder_pin_ok(p_pin) then return jsonb_build_object('ok', false, 'error', 'pin'); end if;
  delete from public.ryder_matches where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create function public.ryder_clear_scores(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.ryder_pin_ok(p_pin) then return jsonb_build_object('ok', false, 'error', 'pin'); end if;
  delete from public.ryder_scores where true;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.ryder_pin_ok(text), public.ryder_state(), public.ryder_save_hole(uuid, int, int, int),
  public.ryder_set_pin(text), public.ryder_check_pin(text), public.ryder_save_match(text, jsonb),
  public.ryder_delete_match(text, uuid), public.ryder_clear_scores(text) from public, anon, authenticated;
grant execute on function public.ryder_state(), public.ryder_save_hole(uuid, int, int, int),
  public.ryder_set_pin(text), public.ryder_check_pin(text), public.ryder_save_match(text, jsonb),
  public.ryder_delete_match(text, uuid), public.ryder_clear_scores(text) to anon;
