-- Dashboard-only totals. Clients may submit fixed counters but cannot read the report.
create schema if not exists court_metrics;
revoke all on schema court_metrics from public, anon, authenticated;
create table court_metrics.receipts (
  token uuid primary key,
  day date not null default current_date
);
create index court_receipts_day on court_metrics.receipts(day);
create table public.court_interaction_totals (
  "順序" smallint primary key,
  code text unique not null,
  "物件" text not null,
  "出現場次" bigint not null default 0,
  "互動場次" bigint not null default 0,
  "首次互動時累計機會" bigint,
  "再次互動場次" bigint not null default 0,
  "完成場次" bigint not null default 0,
  "完成後重玩場次" bigint not null default 0
);
alter table public.court_interaction_totals enable row level security;
revoke all on public.court_interaction_totals from public, anon, authenticated;
insert into public.court_interaction_totals ("順序",code,"物件") values
 (1,'ball','排球'),(2,'net','球網'),(3,'tree','樹'),(4,'court','球場地面（無回應短按）'),
 (5,'bottle','水瓶'),(6,'cart','排球車'),(7,'chair','裁判椅'),(8,'machine','發球機練習'),
 (9,'picnic','野餐墊'),(10,'champagne','香檳'),(11,'glass','酒杯'),(12,'cat','黑貓'),
 (13,'basket','野餐籃'),(14,'sailboat','小帆船'),(15,'bag','防水背包'),(16,'letter','信封'),
 (17,'journal','航海日誌'),(18,'reef','岸邊岩石（無回應短按）'),(19,'sea','海面（無回應短按）'),
 (20,'gull','Mr. Reply'),(21,'delivery','Mr. Reply 紙條交付');
create function public.count_court_interaction(receipt uuid, item text, flags integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if receipt is null or flags is null or flags not between 1 and 31
     or not exists(select from public.court_interaction_totals where code=item)
     then raise exception 'Invalid counter'; end if;
  delete from court_metrics.receipts where day < current_date - 2;
  insert into court_metrics.receipts(token) values(receipt) on conflict do nothing;
  if not found then return; end if;
  update public.court_interaction_totals set
    "出現場次"="出現場次"+(flags & 1),
    "互動場次"="互動場次"+((flags >> 1) & 1),
    "首次互動時累計機會"=case when (flags & 2)<>0 then coalesce("首次互動時累計機會","出現場次"+(flags & 1)) else "首次互動時累計機會" end,
    "再次互動場次"="再次互動場次"+((flags >> 2) & 1),
    "完成場次"="完成場次"+((flags >> 3) & 1),
    "完成後重玩場次"="完成後重玩場次"+((flags >> 4) & 1)
    where code=item;
end $$;
revoke all on function public.count_court_interaction(uuid,text,integer) from public;
grant execute on function public.count_court_interaction(uuid,text,integer) to anon;
