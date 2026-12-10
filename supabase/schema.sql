-- 冰箱贴计划表的数据表。行级安全策略要求每个请求带上正确的 x-board-key 请求头。
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  date date,
  time text,
  owner text not null default 'both',
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.settings (
  key text primary key,
  value jsonb not null
);
alter table public.items enable row level security;
alter table public.settings enable row level security;

-- 把 <BOARD_KEY_SHA256> 换成 BOARD_KEY 的 SHA-256（十六进制小写）
create or replace function public.board_key_ok() returns boolean
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(current_setting('request.headers', true)::json ->> 'x-board-key', ''), 'utf8')), 'hex')
    = '<BOARD_KEY_SHA256>'
$$;
create policy board_items on public.items for all to anon using (public.board_key_ok()) with check (public.board_key_ok());
create policy board_settings on public.settings for all to anon using (public.board_key_ok()) with check (public.board_key_ok());
