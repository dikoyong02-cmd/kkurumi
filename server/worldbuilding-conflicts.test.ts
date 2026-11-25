import { describe, expect, it } from "vitest";
import {
  buildConflictReviewSystemPrompt,
  conflictReviewInputSchema,
  parseConflictReview,
} from "./worldbuilding-conflicts";

describe("worldbuilding conflict review", () => {
  it("accepts bounded unique source inputs and rejects oversized or duplicate sources", () => {
    const sources = [
      {
        id: "message:1",
        type: "message" as const,
        label: "대화",
        text: "도시는 비가 오지 않는다.",
      },
      {
        id: "wiki:1",
        type: "wiki" as const,
        label: "위키",
        text: "도시에는 매일 비가 내린다.",
      },
    ];
    expect(
      conflictReviewInputSchema.safeParse({ replyLanguage: "ko", sources })
        .success
    ).toBe(true);
    expect(
      conflictReviewInputSchema.safeParse({
        replyLanguage: "ko",
        sources: [sources[0], sources[0]],
      }).success
    ).toBe(false);
    const maximumSources = Array.from({ length: 36 }, (_, index) => ({
      id: `message:${index}`,
      type: "message" as const,
      label: `대화 ${index}`,
      text: "가".repeat(1_000),
    }));
    expect(
      conflictReviewInputSchema.safeParse({
        replyLanguage: "ko",
        sources: maximumSources,
      }).success
    ).toBe(true);
    expect(
      conflictReviewInputSchema.safeParse({
        replyLanguage: "ko",
        sources: sources.map(source => ({
          ...source,
          text: "가".repeat(1_001),
        })),
      }).success
    ).toBe(false);
  });

  it("keeps only unique, source-backed conflict pairs and accepts an empty review", () => {
    const allowed = ["message:1", "wiki:1", "message:2"];
    const result = parseConflictReview(
      JSON.stringify({
        conflicts: [
          {
            leftId: "message:1",
            rightId: "wiki:1",
            reason: "두 문장이 양립하기 어렵습니다.",
          },
          {
            leftId: "wiki:1",
            rightId: "message:1",
            reason: "중복된 반대 순서입니다.",
          },
        ],
      }),
      allowed
    );
    expect(result?.conflicts).toHaveLength(1);
    expect(parseConflictReview('{"conflicts":[]}', allowed)).toEqual({
      conflicts: [],
    });
  });

  it("rejects hallucinated IDs and self-conflicts instead of exposing unverified citations", () => {
    expect(
      parseConflictReview(
        '{"conflicts":[{"leftId":"message:1","rightId":"missing","reason":"모순"}]}',
        ["message:1"]
      )
    ).toBeNull();
    expect(
      parseConflictReview(
        '{"conflicts":[{"leftId":"message:1","rightId":"message:1","reason":"모순"}]}',
        ["message:1"]
      )
    ).toBeNull();
  });

  it("instructs the model not to edit, reconcile, or choose facts", () => {
    const prompt = buildConflictReviewSystemPrompt("ko");
    expect(prompt).toContain("Do not edit, reconcile, rank, or choose");
    expect(prompt).toContain("The user must decide which source to trust");
  });
});
