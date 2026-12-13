-- دفتر الأسبوع: قاعدة البيانات وحماية المالك الوحيد
-- أنشئ مستخدم Auth أولاً، ثم نفّذ في آخر الملف خطوة تسجيله مالكاً.

create table if not exists public.app_owner (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  product text not null check (char_length(trim(product)) between 1 and 120),
  capital bigint not null check (capital >= 0),
  sale bigint not null check (sale >= 0),
  currency text not null default 'SYP' check (currency in ('SYP', 'USD')),
  created_at timestamptz not null default now()
);

-- ترقية آمنة للمشروع الحالي؛ السجلات السابقة تبقى بالليرة السورية.
alter table public.transactions add column if not exists currency text not null default 'SYP';
alter table public.transactions drop constraint if exists transactions_currency_check;
alter table public.transactions add constraint transactions_currency_check check (currency in ('SYP', 'USD'));

create table if not exists public.debt_memos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  person text not null check (char_length(trim(person)) between 1 and 120),
  amount bigint not null check (amount >= 0),
  currency text not null default 'SYP' check (currency in ('SYP', 'USD')),
  created_at timestamptz not null default now()
);

create table if not exists public.daily_closings (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  closed_at timestamptz not null default now(),
  primary key (owner_id, date)
);

create index if not exists transactions_owner_date_idx
  on public.transactions (owner_id, date desc, created_at desc);

alter table public.app_owner enable row level security;
alter table public.transactions enable row level security;
alter table public.daily_closings enable row level security;
alter table public.debt_memos enable row level security;

-- دالة صغيرة بصلاحية مالك قاعدة البيانات لفحص قائمة المالك دون كشفها للمستخدمين.
create or replace function public.is_book_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_owner
    where owner_id = (select auth.uid())
  );
$$;

revoke all on function public.is_book_owner() from public;
grant execute on function public.is_book_owner() to authenticated;

drop policy if exists "owner can read own owner record" on public.app_owner;
create policy "owner can read own owner record"
  on public.app_owner for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "only the configured owner can access transactions" on public.transactions;
create policy "only the configured owner can access transactions"
  on public.transactions for all to authenticated
  using ((select public.is_book_owner()) and owner_id = (select auth.uid()))
  with check ((select public.is_book_owner()) and owner_id = (select auth.uid()));

drop policy if exists "only the configured owner can access daily closings" on public.daily_closings;
create policy "only the configured owner can access daily closings"
  on public.daily_closings for all to authenticated
  using ((select public.is_book_owner()) and owner_id = (select auth.uid()))
  with check ((select public.is_book_owner()) and owner_id = (select auth.uid()));

drop policy if exists "only the configured owner can access debt memos" on public.debt_memos;
create policy "only the configured owner can access debt memos"
  on public.debt_memos for all to authenticated
  using ((select public.is_book_owner()) and owner_id = (select auth.uid()))
  with check ((select public.is_book_owner()) and owner_id = (select auth.uid()));

revoke all on public.app_owner from anon, authenticated;
grant select on public.app_owner to authenticated;
revoke all on public.transactions from anon;
grant select, insert, update, delete on public.transactions to authenticated;
revoke all on public.daily_closings from anon;
grant select, insert, update, delete on public.daily_closings to authenticated;
revoke all on public.debt_memos from anon;
grant select, insert, update, delete on public.debt_memos to authenticated;

-- نفّذ بعد إنشاء مستخدم المالك في Authentication > Users.
-- استبدل البريد أدناه بالبريد الذي أنشأته؛ يجب أن يُرجع صفاً واحداً.
insert into public.app_owner (singleton, owner_id)
select true, id from auth.users where email = 'OWNER_EMAIL@example.com'
on conflict (singleton) do update set owner_id = excluded.owner_id;
