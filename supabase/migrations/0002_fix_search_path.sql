-- 보안 경고(검색 경로) 수정
alter function public.is_anonymous_user() set search_path = public;
