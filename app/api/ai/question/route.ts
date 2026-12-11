// AI 질문 1개를 만든다.
// - 결과 비교는 서버에서 해석 모듈로 다시 계산한다 (학생 화면의 값을 믿지 않는다)
// - 학생 토큰으로 DB에 접속하므로 RLS 때문에 자기 모둠 자료만 읽을 수 있다
// - AI가 꺼져 있거나, 너무 자주 묻거나, 응답이 기준을 어기면 질문 카드로 대신한다
import { generateText } from "ai";
import { type Conditions, pointLabel } from "@/lib/bridge";
import { compareCrossings, levelName, runCrossing } from "@/lib/vehicles";
import {
  buildSystemPrompt,
  buildUserPrompt,
  checkQuestion,
  classify,
  pickCard,
  type QuestionType,
} from "@/lib/ai/questions";
import { supabaseAsUser, type AiTurnRow, type ClassRow, type DesignRow } from "@/lib/supabase";

const RATE_LIMIT_PER_MINUTE = 3;

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "로그인이 필요해요" }, { status: 401 });

  let body: { groupId?: string; designAId?: string; designBId?: string; entryId?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "잘못된 요청" }, { status: 400 });
  }
  const { groupId, designAId, designBId, entryId } = body;
  if (!groupId || !designAId || !designBId || !entryId) {
    return Response.json({ error: "필요한 값이 빠졌어요" }, { status: 400 });
  }

  const db = supabaseAsUser(token);

  const { data: group } = await db.from("groups").select("id, class_id").eq("id", groupId).maybeSingle();
  if (!group) return Response.json({ error: "모둠을 찾을 수 없어요" }, { status: 403 });

  const [{ data: cls }, { data: designs }, { data: entry }, { data: prevTurns }] = await Promise.all([
    db.from("classes").select("*").eq("id", group.class_id).maybeSingle<ClassRow>(),
    db.from("designs").select("*").in("id", [designAId, designBId]).returns<DesignRow[]>(),
    db.from("entries").select("id, text, kind").eq("id", entryId).eq("group_id", groupId).maybeSingle(),
    db
      .from("ai_turns")
      .select("question, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const A = designs?.find((d) => d.id === designAId);
  const B = designs?.find((d) => d.id === designBId);
  if (!cls || !A || !B || !entry) return Response.json({ error: "자료를 찾을 수 없어요" }, { status: 404 });

  const condA = A.conditions as Conditions;
  const condB = B.conditions as Conditions;
  const comparison = compareCrossings(
    runCrossing({ bars: A.bars }),
    runCrossing({ bars: B.bars }),
    condA.loadCase === condB.loadCase,
  );

  const isRevision = B.parent_id === A.id || A.parent_id === B.id;
  const type: QuestionType = classify({ text: entry.text, comparison, isRevision });

  const recent = (prevTurns ?? []).filter(
    (t) => Date.now() - new Date(t.created_at).getTime() < 60_000,
  ).length;

  let question = "";
  let source: "ai" | "card" = "card";

  if (cls.ai_enabled && recent < RATE_LIMIT_PER_MINUTE && process.env.AI_GATEWAY_MODEL) {
    const summary = comparison.bothStable
      ? `시험: 점점 무거운 차(경차→승용차→SUV→버스→트럭→덤프트럭)가 지나감. 조건 ${comparison.sameConditions ? "같음" : "다름"}. ` +
        `A안은 ${levelName(comparison.levelA)}, B안은 ${levelName(comparison.levelB)}. ` +
        `승용차가 지날 때 더 많이 처진 쪽: ${comparison.moreDeflected === "same" ? "거의 같음" : `${comparison.moreDeflected}안`}. ` +
        `A안에서 가장 많이 내려간 곳: ${pointLabel(comparison.maxPointA)}, B안: ${pointLabel(comparison.maxPointB)}.`
      : "두 설계 중 하나 이상이 불안정해서(흔들려서) 차가 건널 수 없음.";

    for (let attempt = 0; attempt < 2 && !question; attempt++) {
      try {
        const { text } = await generateText({
          model: process.env.AI_GATEWAY_MODEL,
          system: buildSystemPrompt(cls.ai_rules),
          prompt: buildUserPrompt({
            type,
            studentText: entry.text,
            comparisonSummary: summary,
            previousQuestions: (prevTurns ?? []).slice(0, 5).map((t) => t.question),
          }),
          maxOutputTokens: 200,
          timeout: 15_000,
          maxRetries: 1,
        });
        const checked = checkQuestion(text);
        if (checked.ok) {
          question = checked.text;
          source = "ai";
        }
      } catch (e) {
        console.error("[ai-question] gateway error", e instanceof Error ? e.message : e);
        break;
      }
    }
  }

  if (!question) question = pickCard(type);

  const { data: turn, error } = await db
    .from("ai_turns")
    .insert({
      group_id: groupId,
      design_id: designAId,
      compare_design_id: designBId,
      question_type: type,
      question,
      source,
    })
    .select("*")
    .single<AiTurnRow>();

  if (error) return Response.json({ error: "저장하지 못했어요" }, { status: 500 });
  return Response.json({ turn });
}
