-- 기본 재료 예산 44칸 (깊게 잘 짠 다리가 덤프트럭까지 버틸 수 있는 정도)
alter table public.classes alter column material_budget set default 44;
update public.classes set material_budget = 44 where material_budget = 36;
