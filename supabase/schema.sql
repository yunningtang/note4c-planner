-- 冰箱贴计划表的数据表。只允许服务器端（service role）访问：开了行级安全但不建任何策略。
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
