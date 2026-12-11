-- 수업 진행형으로 재설계: 대기 → 설계(제한 시간) → 발표 → 다 함께 시험 → 결과
-- 모둠마다 다리 하나(bridges)를 함께 고치고, 시간이 끝나면 더 고칠 수 없다.

alter table public.classes
  add column if not exists stage text not null default 'lobby',
  add column if not exists design_minutes int not null default 10,
  add column if not exists design_ends_at timestamptz,
  add column if not exists material_budget numeric not null default 36,
  add column if not exists present_index int not null default 0;

alter table public.classes drop constraint if exists classes_stage_check;
alter table public.classes add constraint classes_stage_check
  check (stage in ('lobby', 'design', 'present', 'test', 'result'));
alter table public.classes drop constraint if exists classes_design_minutes_check;
alter table public.classes add constraint classes_design_minutes_check check (design_minutes between 1 and 60);
alter table public.classes drop constraint if exists classes_material_budget_check;
alter table public.classes add constraint classes_material_budget_check check (material_budget between 6 and 200);

create table if not exists public.bridges (
  group_id uuid primary key references public.groups(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  bars jsonb not null default '[[0,0,1,0],[1,0,2,0],[2,0,3,0],[3,0,4,0],[4,0,5,0],[5,0,6,0]]'::jsonb,
  reason text not null default '' check (char_length(reason) <= 300),
  submitted_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists bridges_class_idx on public.bridges(class_id);

-- 지금 이 모둠이 다리를 고칠 수 있는가: 설계 단계이고 제한 시간 전(네트워크 지연 5초 여유)
create or replace function public.can_edit_bridge(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g join public.classes c on c.id = g.class_id
    where g.id = gid and g.auth_uid = auth.uid()
      and c.stage = 'design'
      and (c.design_ends_at is null or now() <= c.design_ends_at + interval '5 seconds')
  )
$$;
revoke all on function public.can_edit_bridge(uuid) from public, anon;
grant execute on function public.can_edit_bridge(uuid) to authenticated;

alter table public.bridges enable row level security;

create policy bridges_group_select on public.bridges for select to authenticated
  using (group_id in (select public.my_group_ids()));
create policy bridges_group_insert on public.bridges for insert to authenticated
  with check (
    group_id in (select public.my_group_ids())
    and class_id = (select class_id from public.groups where id = group_id)
  );
create policy bridges_group_update on public.bridges for update to authenticated
  using (public.can_edit_bridge(group_id))
  with check (public.can_edit_bridge(group_id));
create policy bridges_teacher_select on public.bridges for select to authenticated
  using (public.is_teacher_of_class(class_id));

-- 교사가 수업을 새로 시작할 때 모둠 다리를 빈 상판으로 되돌린다
create or replace function public.reset_class_bridges(p_class uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher_of_class(p_class) then raise exception '선생님만 할 수 있어요'; end if;
  update public.bridges
    set bars = '[[0,0,1,0],[1,0,2,0],[2,0,3,0],[3,0,4,0],[4,0,5,0],[5,0,6,0]]'::jsonb,
        reason = '', submitted_at = null, updated_at = now()
    where class_id = p_class;
end $$;
revoke all on function public.reset_class_bridges(uuid) from public, anon;
grant execute on function public.reset_class_bridges(uuid) to authenticated;
