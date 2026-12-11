-- 구조대 브릿지랩 초기 스키마
-- 원칙: 학생 개인정보 없음(모둠 라벨만), 모든 테이블 RLS, 모둠은 익명 로그인 사용자와 연결


-- ---------- 학급 ----------
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  code text not null unique,
  title text not null default '기술 · 트러스 교량',
  ai_enabled boolean not null default true,
  show_numbers boolean not null default false,
  load_case text not null default 'center' check (load_case in ('center','spread')),
  max_members int not null default 21 check (max_members between 3 and 60),
  ai_rules text not null default
'- 수치·정답 도안을 제시하지 않는다
- 한 번에 한 질문만 한다
- 학생이 쓴 설명의 표현을 근거로 묻는다
- 학생이 정답을 요구하면 비교할 위치를 되묻는다',
  created_at timestamptz not null default now()
);

-- ---------- 모둠 ----------
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 20),
  auth_uid uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (class_id, label)
);
create index on public.groups(auth_uid);

-- ---------- 설계·실험 ----------
create table public.designs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  version int not null,
  parent_id uuid references public.designs(id) on delete set null,
  name text not null default '',
  bars jsonb not null,
  conditions jsonb not null,
  result jsonb,
  stable boolean,
  change_count int,
  created_at timestamptz not null default now(),
  unique (group_id, version)
);

-- ---------- 학생 기록 (먼저 쓰기) ----------
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  design_id uuid references public.designs(id) on delete set null,
  kind text not null check (kind in ('vote','prediction','interpretation','revision_plan','final_reason','reflection')),
  text text not null check (char_length(text) between 1 and 2000),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- AI 질문과 학생 판단 ----------
create table public.ai_turns (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  design_id uuid references public.designs(id) on delete set null,
  compare_design_id uuid references public.designs(id) on delete set null,
  question_type text not null,
  question text not null,
  source text not null check (source in ('ai','card')),
  decision text check (decision in ('accept','hold','reject')),
  checked_location text,
  reason text,
  changed_thinking text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index on public.designs(group_id, created_at);
create index on public.entries(group_id, created_at);
create index on public.ai_turns(group_id, created_at);

-- ---------- 권한 확인 함수 (security definer, RLS 재귀 방지) ----------
create or replace function public.my_group_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.groups where auth_uid = auth.uid()
$$;

create or replace function public.is_teacher_of_class(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.classes where id = cid and teacher_id = auth.uid())
$$;

create or replace function public.is_teacher_of_group(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from public.groups g join public.classes c on c.id = g.class_id
    where g.id = gid and c.teacher_id = auth.uid())
$$;

create or replace function public.is_anonymous_user()
returns boolean language sql stable as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
$$;

revoke all on function public.my_group_ids() from public, anon;
revoke all on function public.is_teacher_of_class(uuid) from public, anon;
revoke all on function public.is_teacher_of_group(uuid) from public, anon;
grant execute on function public.my_group_ids() to authenticated;
grant execute on function public.is_teacher_of_class(uuid) to authenticated;
grant execute on function public.is_teacher_of_group(uuid) to authenticated;

-- ---------- 모둠 참여 (학급 코드 + 모둠 이름) ----------
create or replace function public.join_class(p_code text, p_label text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_class uuid;
  v_group uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select id into v_class from public.classes where code = upper(trim(p_code));
  if v_class is null then raise exception '학급 코드를 찾을 수 없어요'; end if;

  -- 한 기기는 한 모둠에만 연결
  update public.groups set auth_uid = null where auth_uid = auth.uid();

  insert into public.groups(class_id, label, auth_uid)
  values (v_class, trim(p_label), auth.uid())
  on conflict (class_id, label) do update set auth_uid = excluded.auth_uid
  returning id into v_group;
  return v_group;
end $$;
revoke all on function public.join_class(text, text) from public, anon;
grant execute on function public.join_class(text, text) to authenticated;

-- ---------- 학급 코드 생성 ----------
create or replace function public.create_class(p_title text)
returns public.classes language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_row public.classes;
begin
  if auth.uid() is null or public.is_anonymous_user() then
    raise exception '교사 계정으로 로그인해 주세요';
  end if;
  loop
    -- 헷갈리는 글자(0,O,1,I,L) 없는 6자리 코드
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists(select 1 from public.classes where code = v_code);
  end loop;
  insert into public.classes(teacher_id, code, title)
  values (auth.uid(), v_code, coalesce(nullif(trim(p_title), ''), '기술 · 트러스 교량'))
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.create_class(text) from public, anon;
grant execute on function public.create_class(text) to authenticated;

-- ---------- RLS ----------
alter table public.classes enable row level security;
alter table public.groups enable row level security;
alter table public.designs enable row level security;
alter table public.entries enable row level security;
alter table public.ai_turns enable row level security;

-- classes: 교사는 자기 학급 읽기·수정, 모둠은 자기 학급 읽기
create policy classes_teacher_select on public.classes for select to authenticated
  using (teacher_id = auth.uid());
create policy classes_group_select on public.classes for select to authenticated
  using (id in (select class_id from public.groups where id in (select public.my_group_ids())));
create policy classes_teacher_update on public.classes for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
create policy classes_teacher_delete on public.classes for delete to authenticated
  using (teacher_id = auth.uid());

-- groups: 자기 모둠, 교사는 학급의 모든 모둠
create policy groups_select on public.groups for select to authenticated
  using (auth_uid = auth.uid() or public.is_teacher_of_class(class_id));

-- designs / entries / ai_turns: 모둠은 자기 것 읽기·쓰기, 교사는 읽기
create policy designs_group_all on public.designs for all to authenticated
  using (group_id in (select public.my_group_ids()))
  with check (group_id in (select public.my_group_ids()));
create policy designs_teacher_select on public.designs for select to authenticated
  using (public.is_teacher_of_group(group_id));

create policy entries_group_all on public.entries for all to authenticated
  using (group_id in (select public.my_group_ids()))
  with check (group_id in (select public.my_group_ids()));
create policy entries_teacher_select on public.entries for select to authenticated
  using (public.is_teacher_of_group(group_id));

create policy ai_turns_group_select on public.ai_turns for select to authenticated
  using (group_id in (select public.my_group_ids()));
create policy ai_turns_group_insert on public.ai_turns for insert to authenticated
  with check (group_id in (select public.my_group_ids()));
create policy ai_turns_group_update on public.ai_turns for update to authenticated
  using (group_id in (select public.my_group_ids()))
  with check (group_id in (select public.my_group_ids()));
create policy ai_turns_teacher_select on public.ai_turns for select to authenticated
  using (public.is_teacher_of_group(group_id));
