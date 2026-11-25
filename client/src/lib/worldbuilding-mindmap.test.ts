import { describe, expect, it } from "vitest";
import { buildWorldMindMap } from "./worldbuilding-mindmap";
import type { WorldChat } from "./worldbuilding-storage";

const chat: WorldChat = {
  id: "map-one",
  title: "유리비 도시",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  genre: ["SF", "미스터리"],
  lore: "도시에는 비가 오지 않는다.\n낡은 전광판이 밤마다 빛난다.",
  toneContrast: "밝은 표면과 서늘한 진실",
  involvement: "detailed",
  favorite: false,
  autoMindmap: true,
  memory: {
    confirmed: ["도시의 시계는 모두 멈춰 있다."],
    pending: ["전광판이 단서일 가능성"],
    unresolved: ["비가 오지 않는 이유는 의도적으로 비워둠"],
  },
  messages: [],
};

describe("worldbuilding mind map", () => {
  it("derives separate source, context, confirmed, pending, and unresolved branches", () => {
    const branches = buildWorldMindMap(chat);
    expect(branches.map(branch => branch.id)).toEqual([
      "source", "context", "confirmed", "pending", "unresolved",
    ]);
    expect(branches[0]?.items).toContain("도시에는 비가 오지 않는다.");
    expect(branches[1]?.items).toContain("SF");
    expect(branches[1]?.items).toContain("톤 반전: 밝은 표면과 서늘한 진실");
    expect(branches[2]?.items).toContain("도시의 시계는 모두 멈춰 있다.");
    expect(branches[3]?.items).toContain("전광판이 단서일 가능성");
    expect(branches[4]?.items).toContain("비가 오지 않는 이유는 의도적으로 비워둠");
  });

  it("keeps long branch lists readable and signals omitted items", () => {
    const branches = buildWorldMindMap({
      ...chat,
      memory: { ...chat.memory, confirmed: Array.from({ length: 11 }, (_, index) => `확정 ${index + 1}`) },
    });
    expect(branches[2]?.items).toHaveLength(9);
    expect(branches[2]?.items[8]).toBe("외 3개 항목");
  });
});
