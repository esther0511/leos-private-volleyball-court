-- Mr. Reply player saves. No access for guests or the creator mailbox.
create table public.player_saves (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  progress jsonb not null check (
    jsonb_typeof(progress)='object' and progress ? 'vb-visit-dates'
    and octet_length(progress::text) <= 4194304
  ),
  previous_progress jsonb
);
alter table public.player_saves enable row level security;
revoke all on public.player_saves from public, anon, authenticated;
grant select, insert, update on public.player_saves to authenticated;
create policy own_player_saves on public.player_saves for all to authenticated
  using ((select auth.uid())=owner_id and coalesce((select auth.jwt()->>'email'),'') <> '')
  with check ((select auth.uid())=owner_id and coalesce((select auth.jwt()->>'email'),'') <> '');

-- Null expected revision means create only. Stale writers never overwrite another device.
create function public.player_progress(player uuid, expected uuid default null, payload jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if player is distinct from auth.uid() or player is null then
    raise exception 'Wrong account' using errcode='42501';
  end if;
  if payload is null then
    select jsonb_build_object('revision',revision,'updated',updated_at,'storage',progress)
      into result from public.player_saves where owner_id=player;
    return result;
  end if;
  if expected is null then
    insert into public.player_saves(owner_id,progress) values(player,payload)
      on conflict(owner_id) do nothing
      returning jsonb_build_object('revision',revision,'updated',updated_at) into result;
  else
    update public.player_saves set previous_progress=progress,progress=payload,
      revision=gen_random_uuid(),updated_at=clock_timestamp()
      where owner_id=player and revision=expected
      returning jsonb_build_object('revision',revision,'updated',updated_at) into result;
  end if;
  return coalesce(result,'{"conflict":true}'::jsonb);
end;
$$;
revoke all on function public.player_progress(uuid,uuid,jsonb) from public,anon;
grant execute on function public.player_progress(uuid,uuid,jsonb) to authenticated;
