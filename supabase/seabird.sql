-- Run once in the project's SQL Editor. Enrol administrators separately by Auth UUID.
begin;
create table public.gull_admins (uid uuid primary key references auth.users on delete cascade);
create table public.gull_letters (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users on delete cascade,
 paper_id text not null check(length(paper_id) between 1 and 70),
 body text not null check(length(body)<=1200),
 sent_at timestamptz not null default now(),
 phase text not null default 'waiting' check(phase in ('waiting','returning','arrived','done')),
 reply text not null default '' check(length(reply)<=4000),
 claimed boolean not null default false,
 is_read boolean not null default false, favorite boolean not null default false,
 progress text not null default '尚未處理' check(progress in ('尚未處理','處理中','已處理')),
 archived boolean not null default false, deleted boolean not null default false,
 unique(owner_id,paper_id)
);
create unique index gull_one_delivery on public.gull_letters(owner_id) where phase <> 'done';
alter table public.gull_admins enable row level security;
alter table public.gull_letters enable row level security;
revoke all on public.gull_admins,public.gull_letters from public,anon,authenticated;
create function public.gull_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.gull_admins where uid=auth.uid())
$$;
create policy gull_own_or_admin on public.gull_letters for select to authenticated
 using(owner_id=auth.uid() or public.gull_is_admin());
-- Reads use RPCs as well, to keep private management metadata out of the player API.
create function public.gull_player(op text, paper text default '', content text default '', letter uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); rec public.gull_letters; result jsonb;
begin
 if who is null then raise exception 'login required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(who::text,0));
 if op='send' then
  if content is null or content !~ '[^[:space:]]' then raise exception 'empty'; end if;
  select * into rec from public.gull_letters where owner_id=who and paper_id=paper;
  if not found then
   insert into public.gull_letters(owner_id,paper_id,body) values(who,paper,content);
  end if;
 elsif op='land' then
  update public.gull_letters set phase=case when reply='' then 'done' else 'arrived' end
   where id=letter and owner_id=who and phase='returning';
 elsif op='claim' then
  update public.gull_letters set phase='done',claimed=true where id=letter and owner_id=who and phase='arrived';
 elsif op<>'list' then raise exception 'unknown action'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'paper_id',paper_id,'sent_at',sent_at,'phase',phase,
 'claimed',claimed,'reply',case when phase in ('arrived','done') then reply else '' end,
 'carrying',reply<>'') order by sent_at desc),'[]'::jsonb) into result from public.gull_letters where owner_id=who;
 return result;
end $$;
create function public.gull_manage(op text, letter uuid default null, val text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.gull_is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
 if op='return' then
  update public.gull_letters set phase='returning',reply=val where id=letter and phase='waiting';
  if not found then raise exception 'already dispatched'; end if;
 elsif op='read' then update public.gull_letters set is_read=val::boolean where id=letter;
 elsif op='favorite' then update public.gull_letters set favorite=val::boolean where id=letter;
 elsif op='progress' then update public.gull_letters set progress=val where id=letter;
 elsif op='archive' then update public.gull_letters set archived=val::boolean where id=letter;
 elsif op='delete' then
  update public.gull_letters set deleted=true,body='' where id=letter and phase='done';
  if not found then raise exception 'complete delivery before deletion'; end if;
 elsif op<>'list' then raise exception 'unknown action'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(l) order by sent_at desc),'[]'::jsonb)
  from public.gull_letters l where not deleted);
end $$;
revoke all on function public.gull_is_admin(),public.gull_player(text,text,text,uuid),public.gull_manage(text,uuid,text) from public,anon;
grant execute on function public.gull_is_admin(),public.gull_player(text,text,text,uuid),public.gull_manage(text,uuid,text) to authenticated;
commit;
