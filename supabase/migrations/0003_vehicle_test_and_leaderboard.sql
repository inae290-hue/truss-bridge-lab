-- 차량 통과 시험을 기본 시험으로, 모둠 비교(순위) 공개 설정과 조회 함수 추가

-- 1) 시험 조건: vehicle(차량 통과 시험) 추가, 기본값으로
alter table public.classes drop constraint if exists classes_load_case_check;
alter table public.classes
  add constraint classes_load_case_check check (load_case in ('vehicle', 'center', 'spread'));
alter table public.classes alter column load_case set default 'vehicle';
update public.classes set load_case = 'vehicle' where load_case = 'center';

-- 2) 모둠 비교를 학생에게 공개할지 (교사가 켬. 설계 중에는 따라 하기를 막으려고 기본은 끔)
alter table public.classes add column if not exists show_leaderboard boolean not null default false;

-- 3) 모둠 비교 자료: 교사는 언제나, 학생은 교사가 공개했을 때만.
--    다른 모둠의 기록(해석·AI 대화)은 주지 않고, 설계 모양과 최종 선택 여부만 준다.
create or replace function public.class_leaderboard(p_class uuid)
returns table (
  group_id uuid,
  group_label text,
  design_id uuid,
  version int,
  bars jsonb,
  is_final boolean,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (
    public.is_teacher_of_class(p_class)
    or exists (
      select 1 from public.groups g join public.classes c on c.id = g.class_id
      where g.class_id = p_class and g.auth_uid = auth.uid() and c.show_leaderboard
    )
  ) then
    raise exception '모둠 비교가 아직 공개되지 않았어요';
  end if;

  return query
  select g.id, g.label, d.id, d.version, d.bars,
         coalesce(d.id = (
           select e.design_id from public.entries e
           where e.group_id = g.id and e.kind = 'final_reason'
           order by e.created_at desc limit 1
         ), false),
         d.created_at
  from public.groups g
  join public.designs d on d.group_id = g.id
  where g.class_id = p_class
  order by g.label, d.version;
end $$;

revoke all on function public.class_leaderboard(uuid) from public, anon;
grant execute on function public.class_leaderboard(uuid) to authenticated;
