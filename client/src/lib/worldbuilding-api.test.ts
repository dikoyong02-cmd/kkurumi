import { describe, expect, it } from "vitest";
import { buildConversationInput } from "./worldbuilding-api";
import type { WorldMessage } from "./worldbuilding-storage";

function message(id: string, content: string, kind?: WorldMessage["kind"]): WorldMessage {
  return { id, role: "assistant", content, createdAt: "2026-01-01T00:00:00.000Z", kind };
}

describe("AI conversation input", () => {
  it("omits local summaries and handoff prompts even when they contain long original lore", () => {
    const longLocalOutput = message("summary", "원문".repeat(20_000), "summary");
    const handoff = message("handoff", "긴 이동용 프롬프트", "handoff");
    const regular = message("chat", "짧은 대화 내용");
    expect(buildConversationInput([regular, longLocalOutput, handoff])).toEqual([
      { role: "assistant", content: "짧은 대화 내용" },
    ]);
  });

  it("sends only the most recent 60 conversational messages", () => {
    const messages = Array.from({ length: 65 }, (_, index) => message(String(index), `메시지 ${index}`));
    const input = buildConversationInput(messages);
    expect(input).toHaveLength(60);
    expect(input[0]?.content).toBe("메시지 5");
    expect(input.at(-1)?.content).toBe("메시지 64");
  });
});
