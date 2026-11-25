import { describe, expect, it } from "vitest";
import { buildHandoffPrompt, buildWorldSummary } from "./worldbuilding-format";
import type { WorldChat } from "./worldbuilding-storage";

const originalLore =
  "도시에는 비가 오지 않는다.\n전력의 기원은 일부러 비워두었다.";

const chat: WorldChat = {
  id: "ledger-test",
  title: "비 없는 도시",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  genre: ["SF", "미스터리"],
  lore: originalLore,
  toneContrast: "포근한 외관과 서늘한 사건",
  involvement: "minimal",
  favorite: false,
  autoMindmap: true,
  memory: {
    confirmed: ["도시의 오래된 시계탑은 멈춰 있다."],
    pending: ["녹슨 급수탑이 단서일 수 있음"],
    unresolved: ["전력의 기원은 의도적으로 미정"],
  },
  messages: [],
};

describe("worldbuilding summary and handoff", () => {
  it("summarizes exact lore and keeps confirmed, pending, and unresolved items separate", () => {
    const summary = buildWorldSummary(chat);
    expect(summary).toContain(originalLore);
    expect(summary).toContain("SF / 미스터리");
    expect(summary).toContain("포근한 외관과 서늘한 사건");
    expect(summary).toContain("도시의 오래된 시계탑은 멈춰 있다.");
    expect(summary).toContain("녹슨 급수탑이 단서일 수 있음");
    expect(summary).toContain("전력의 기원은 의도적으로 미정");
  });

  it("builds a minimal handoff prompt with the same memory ledger", () => {
    const handoff = buildHandoffPrompt(chat);
    expect(handoff).toContain(originalLore);
    expect(handoff).toContain("최소 개입");
    expect(handoff).toContain("더 많은 요청을 받아도 넘지 않는다.");
    expect(handoff).toContain("미채택·확인 대기 중인 아이디어");
    expect(handoff).toContain("전력의 기원은 의도적으로 미정");
    expect(handoff).toContain("완성 초안은 쓰지 않는다.");
  });

  it("permits short example dialogue but not a full scene in detailed handoffs", () => {
    const handoff = buildHandoffPrompt({ ...chat, involvement: "detailed" });
    expect(handoff).toContain("세부 제안");
    expect(handoff).toContain("최대 2개(각 120자 이내)");
    expect(handoff).toContain("완성 장면·연속 대화·대본은 쓰지 않는다.");
  });

  it("permits requested complete text drafts in draft handoffs without creating image or video files", () => {
    const handoff = buildHandoffPrompt({ ...chat, involvement: "draft" });
    expect(handoff).toContain("초안 제안");
    expect(handoff).toContain("완성형 텍스트 초안");
    expect(handoff).toContain("실제 그림·영상 파일은 만들지 않으며");
    expect(handoff).toContain("이용자 확인 없이 확정 기억장에 추가하지 않는다");
    expect(handoff).toContain("전력의 기원은 의도적으로 미정");
  });
});
