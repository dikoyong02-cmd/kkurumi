import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readWorldRouletteTopics,
  saveWorldRouletteTopics,
  WORLD_TOPIC_ROULETTE_KEY,
  type RouletteTopic,
} from "./worldbuilding-roulette";

function stubStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  vi.stubGlobal("window", { localStorage: storage });
  return storage;
}

afterEach(() => vi.unstubAllGlobals());

describe("world topic roulette storage", () => {
  it("stores each world's editable topics independently under a new versioned key", () => {
    const storage = stubStorage();
    const topic: RouletteTopic = { id: "topic-a", text: "유리 숲의 야간 경비" };
    expect(saveWorldRouletteTopics("world-a", [topic])).toBe(true);
    expect(saveWorldRouletteTopics("world-b", [{ id: "topic-b", text: "낡은 지도" }])).toBe(true);
    expect(readWorldRouletteTopics("world-a").topics).toEqual([topic]);
    expect(readWorldRouletteTopics("world-b").topics).toEqual([{ id: "topic-b", text: "낡은 지도" }]);
    expect(storage.getItem(WORLD_TOPIC_ROULETTE_KEY)).toContain('"version":1');
    expect(storage.getItem("worldseed.wiki.v1")).toBeNull();
  });

  it("supports replacing and deleting topics without affecting another world", () => {
    stubStorage();
    saveWorldRouletteTopics("world-a", [{ id: "1", text: "처음" }, { id: "2", text: "삭제할 주제" }]);
    saveWorldRouletteTopics("world-b", [{ id: "3", text: "유지" }]);
    expect(saveWorldRouletteTopics("world-a", [{ id: "1", text: "수정된 주제" }])).toBe(true);
    expect(readWorldRouletteTopics("world-a").topics).toEqual([{ id: "1", text: "수정된 주제" }]);
    expect(readWorldRouletteTopics("world-b").topics).toEqual([{ id: "3", text: "유지" }]);
  });

  it("does not overwrite malformed saved data", () => {
    const storage = stubStorage({ [WORLD_TOPIC_ROULETTE_KEY]: "{broken" });
    expect(readWorldRouletteTopics("world-a")).toMatchObject({ topics: [], writable: false, raw: "{broken" });
    expect(saveWorldRouletteTopics("world-a", [{ id: "1", text: "새 주제" }])).toBe(false);
    expect(storage.getItem(WORLD_TOPIC_ROULETTE_KEY)).toBe("{broken");
  });

  it("rejects empty, oversized, or duplicate topic entries", () => {
    stubStorage();
    expect(saveWorldRouletteTopics("world-a", [{ id: "1", text: "   " }])).toBe(false);
    expect(saveWorldRouletteTopics("world-a", [{ id: "1", text: "가".repeat(201) }])).toBe(false);
    expect(saveWorldRouletteTopics("world-a", [{ id: "1", text: "A" }, { id: "1", text: "B" }])).toBe(false);
  });

  it("preserves legacy wiki data separately and never interprets it as topics", () => {
    const storage = stubStorage({
      "worldseed.wiki.v1": '[{"id":"legacy","worldId":"world-a","type":"note","title":"이전 기록"}]',
    });
    expect(readWorldRouletteTopics("world-a").topics).toEqual([]);
    expect(storage.getItem("worldseed.wiki.v1")).toContain("이전 기록");
  });
});
