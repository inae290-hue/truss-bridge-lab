-- 수업 단계 바꾸기 (서버 시각 기준으로 설계 마감 시각을 정해 모든 모둠이 같은 시각에 끝나도록)
create or replace function public.set_class_stage(p_class uuid, p_stage text, p_minutes numeric default null)
returns public.classes language plpgsql security definer set search_path = public as $$
declare
  v_row public.classes;
begin
  if not public.is_teacher_of_class(p_class) then raise exception '선생님만 할 수 있어요'; end if;
  if p_stage not in ('lobby', 'design', 'present', 'test', 'result') then raise exception '알 수 없는 단계'; end if;

  if p_stage = 'design' then
    update public.classes
      set stage = 'design',
          design_ends_at = case
            when p_minutes is not null and p_minutes > 0 then
              greatest(coalesce(design_ends_at, now()), now()) + make_interval(secs => (p_minutes * 60)::int)
            else now() + make_interval(mins => design_minutes)
          end
      where id = p_class returning * into v_row;
  elsif p_stage = 'present' then
    update public.classes
      set stage = 'present', present_index = 0,
          design_ends_at = least(coalesce(design_ends_at, now()), now())
      where id = p_class returning * into v_row;
  else
    update public.classes set stage = p_stage where id = p_class returning * into v_row;
  end if;
  return v_row;
end $$;
revoke all on function public.set_class_stage(uuid, text, numeric) from public, anon;
grant execute on function public.set_class_stage(uuid, text, numeric) to authenticated;

-- 설계를 지금 끝내기 (단계는 그대로, 마감 시각만 지금으로)
create or replace function public.end_design_now(p_class uuid)
returns public.classes language plpgsql security definer set search_path = public as $$
declare v_row public.classes;
begin
  if not public.is_teacher_of_class(p_class) then raise exception '선생님만 할 수 있어요'; end if;
  update public.classes set design_ends_at = now() where id = p_class returning * into v_row;
  return v_row;
end $$;
revoke all on function public.end_design_now(uuid) from public, anon;
grant execute on function public.end_design_now(uuid) to authenticated;

-- 학생이 시험 전에 고르는 예상 (몇 번째 차까지 버틸까)
alter table public.entries drop constraint if exists entries_kind_check;
alter table public.entries add constraint entries_kind_check
  check (kind in ('vote', 'prediction', 'interpretation', 'revision_plan', 'final_reason', 'reflection', 'showdown_prediction'));
