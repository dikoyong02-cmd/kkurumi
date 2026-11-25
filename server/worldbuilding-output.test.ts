import { describe, expect, it } from "vitest";
import {
  parseAiReply,
  mergeUnresolvedMemory,
  memoryForAssistantContext,
  memoryForInvolvement,
  renderSeedReply,
  type AiReply,
} from "./worldbuildingOutput";
import { worldbuildingSystemPrompt } from "./worldbuildingPrompt";

const memory = { confirmed: [], pending: [], unresolved: [] };

function validReply(overrides: Partial<AiReply> = {}): AiReply {
  return {
    lead: "도시의 마른 풍경과 어울리는 씨앗이에요.",
    seeds: ["녹슨 급수탑과 마른 이끼", "소금 먼지와 닫힌 창문"],
    question: "어느 쪽이 먼저 떠오르나요?",
    memory,
    ...overrides,
  };
}

describe("worldbuilding AI output guard", () => {
  it("explains mode-specific boundaries and preserves the worldbuilding rules", () => {
    expect(worldbuildingSystemPrompt).toContain(
      "완성된 창작물을 쓸 수 있는 수준은 초안 제안뿐"
    );
    expect(worldbuildingSystemPrompt).toContain("최소 개입: 글로만 설명");
    expect(worldbuildingSystemPrompt).toContain(
      "한 줄짜리 간단한 대사 예시를 최대 2개"
    );
    expect(worldbuildingSystemPrompt).toContain(
      "요청된 범위의 완성형 텍스트 초안을 작성할 수 있다"
    );
    expect(worldbuildingSystemPrompt).toContain(
      "초안 제안 모드에서는 생성한 초안 내용을 확정·미채택 기억장에 추가하지 않고"
    );
    expect(worldbuildingSystemPrompt).toContain(
      "일반 대화에서 다시 언급·요약·질문하지 않는다"
    );
    expect(worldbuildingSystemPrompt).toContain(
      "실제 그림이나 동영상 파일은 만들지 않는다"
    );
  });

  it("preserves private unresolved items while merging only newly explicit items", () => {
    const previous = {
      confirmed: ["확정"],
      pending: [],
      unresolved: ["이전 미정 항목"],
    };
    const response = {
      confirmed: ["확정"],
      pending: [],
      unresolved: ["새 미정 항목", "응답이 지어낸 내용"],
    };

    expect(memoryForAssistantContext(previous)).toEqual({
      confirmed: ["확정"],
      pending: [],
    });
    expect(
      mergeUnresolvedMemory(
        response,
        previous,
        "새 미정 항목은 아직 정하지 않았다."
      ).unresolved
    ).toEqual(["이전 미정 항목", "새 미정 항목"]);
    expect(
      mergeUnresolvedMemory(response, previous, "다른 이야기를 해줘.")
        .unresolved
    ).toEqual(["이전 미정 항목"]);
  });

  it("does not turn draft-created world details into memory", () => {
    const previous = {
      confirmed: ["도시에는 비가 오지 않는다."],
      pending: ["급수탑이 단서일 수 있음"],
      unresolved: ["전력의 기원은 미정"],
    };
    const replyMemory = {
      confirmed: ["급수탑은 외계 장치다."],
      pending: ["새 조직이 있다"],
      unresolved: ["새 비밀이 있다"],
    };

    expect(
      memoryForInvolvement(replyMemory, previous, "완성 초안을 써줘", "draft")
    ).toEqual(previous);
    expect(
      memoryForInvolvement(replyMemory, previous, "다른 얘기", "detailed")
        .confirmed
    ).toEqual(replyMemory.confirmed);
  });

  it("parses valid JSON and permits at most one seed for minimal involvement", () => {
    const parsed = parseAiReply(JSON.stringify(validReply()));
    expect(parsed).not.toBeNull();
    expect(renderSeedReply(parsed!, "minimal")).toContain(
      "- 녹슨 급수탑과 마른 이끼"
    );
    expect(renderSeedReply(parsed!, "minimal")).not.toContain("소금 먼지");
  });

  it("parses and renders a long explanatory Markdown body without the short lead limit", () => {
    const body = `## 설정 분석\n\n${"세계관의 선택지를 충분히 비교하는 설명입니다. ".repeat(60)}`;
    const parsed = parseAiReply(
      JSON.stringify(validReply({ body })),
      "detailed"
    );

    expect(parsed?.body).toBe(body);
    expect(renderSeedReply(parsed!, "detailed")).toContain(body.trim());
  });

  it("allows at most two short one-line dialogue examples in detailed suggestions only", () => {
    const dialogue = ["민아: 이번엔 도망치지 않아.", "준: 나도 같이 갈게."];
    const raw = JSON.stringify(validReply({ dialogue }));
    const parsed = parseAiReply(raw, "detailed");

    expect(parsed?.dialogue).toEqual(dialogue);
    expect(renderSeedReply(parsed!, "detailed")).toContain(
      "**짧은 대사 예시**"
    );
    expect(renderSeedReply(parsed!, "detailed")).toContain(
      "> 민아: 이번엔 도망치지 않아."
    );
    expect(parseAiReply(raw, "minimal")).toBeNull();
    expect(parseAiReply(raw, "draft")).toBeNull();
    expect(
      parseAiReply(
        JSON.stringify(validReply({ dialogue: ["하나", "둘", "셋"] })),
        "detailed"
      )
    ).toBeNull();
    expect(
      parseAiReply(
        JSON.stringify(validReply({ dialogue: ["가".repeat(121)] })),
        "detailed"
      )
    ).toBeNull();
    expect(
      parseAiReply(
        JSON.stringify(validReply({ dialogue: ["첫 줄\n둘째 줄"] })),
        "detailed"
      )
    ).toBeNull();
  });

  it("blocks scripted scenes in detailed mode but renders complete text drafts in draft mode", () => {
    const body =
      "# 1화: 급수탑\n\n## 1컷\n비어 있는 도시 광장.\n\n민아: 문을 열어.";
    const raw = JSON.stringify(
      validReply({ lead: "", body, dialogue: [], seeds: [], question: "" })
    );
    const draft = parseAiReply(raw, "draft");

    expect(parseAiReply(raw, "detailed")).toBeNull();
    expect(draft?.body).toBe(body);
    expect(renderSeedReply(draft!, "draft")).toBe(body);
    expect(
      parseAiReply(
        JSON.stringify(validReply({ body: "가".repeat(30_001) })),
        "draft"
      )
    ).toBeNull();
  });

  it("rejects malformed output and overlong seed or explanatory body fields", () => {
    expect(parseAiReply("장면을 이렇게 써볼게요.")).toBeNull();
    expect(
      parseAiReply(
        JSON.stringify(validReply({ seeds: ["‘문을 열어’라고 속삭였다"] }))
      )
    ).toBeNull();
    expect(
      parseAiReply(JSON.stringify(validReply({ seeds: ["가".repeat(101)] })))
    ).toBeNull();
    expect(
      parseAiReply(
        JSON.stringify(validReply({ body: "가".repeat(12_001) })),
        "detailed"
      )
    ).toBeNull();
    expect(
      parseAiReply(
        JSON.stringify(validReply({ body: "민아: 문을 열어." })),
        "detailed"
      )
    ).toBeNull();
  });

  it("rejects consecutive quoted dialogue lines in non-draft bodies", () => {
    const body = "“가자.”\n“싫어.”";
    const raw = JSON.stringify(validReply({ body }));

    expect(parseAiReply(raw, "detailed")).toBeNull();
    expect(parseAiReply(raw, "minimal")).toBeNull();
  });

  it("accepts a JSON code fence but still validates its payload", () => {
    const parsed = parseAiReply(
      `\`\`\`json\n${JSON.stringify(validReply())}\n\`\`\``
    );
    expect(parsed?.seeds).toHaveLength(2);
  });
});
