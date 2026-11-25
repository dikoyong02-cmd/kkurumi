import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createEmptyMemory,
  loadWorldChats,
  recordWorldSettingChange,
  readWorldChatsForBackup,
  saveWorldChats,
  type WorldChat,
} from "./worldbuilding-storage";
import { WORLDSEED_RESTORE_ACTIVE, WORLDSEED_RESTORE_MARKER_KEY } from "./backup-restore-state";

const key = "worldseed.chats.v1";

function stubStorage() {
  const values = new Map<string, string>();
  const storage = {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => { values.set(name, value); },
  };
  vi.stubGlobal("window", { localStorage: storage });
  return storage;
}

afterEach(() => vi.unstubAllGlobals());

describe("worldbuilding chat storage", () => {
  it("persists each chat's configuration, transcript, and cumulative memory", () => {
    const storage = stubStorage();
    const chat: WorldChat = {
      id: "one",
      title: "먼 행성",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      genre: ["SF", "미스터리"],
      lore: "밤마다 바람이 분다.",
      toneContrast: "포근한 겉모습과 서늘한 이야기",
      involvement: "minimal",
      favorite: true,
      autoMindmap: false,
      memory: {
        confirmed: ["도시에는 비가 오지 않는다."],
        pending: ["녹슨 급수탑"],
        unresolved: ["바람의 기원은 일부러 미정"],
      },
      settingHistory: [],
      messages: [{ id: "m1", role: "user", content: "소재를 도와줘", createdAt: "2026-01-02T00:00:00.000Z" }],
    };

    saveWorldChats([chat]);
    expect(loadWorldChats()).toEqual([chat]);
    expect(storage.getItem(key)).toContain("녹슨 급수탑");

    let changed = recordWorldSettingChange(chat, { ...chat.memory, unresolved: [...chat.memory.unresolved, "북쪽 문을 누가 잠갔을까?"] }, {
      summary: "AI 응답에 따른 기억장 변경",
      sourceMessageId: "m1",
      changedAt: "2026-01-02T01:00:00.000Z",
    });
    expect(changed.settingHistory).toMatchObject([{ sourceMessageId: "m1", before: chat.memory, after: { ...chat.memory, unresolved: [...chat.memory.unresolved, "북쪽 문을 누가 잠갔을까?"] } }]);
    expect(recordWorldSettingChange(changed, changed.memory, { summary: "변경 없음" })).toBe(changed);
    for (let index = 0; index < 25; index += 1) {
      changed = recordWorldSettingChange(changed, { ...changed.memory, pending: [`검토 ${index}`] }, { summary: `기억장 변경 ${index}` });
    }
    expect(changed.settingHistory).toHaveLength(20);
  });

  it("adds an empty memory ledger when loading a chat from the prior storage shape", () => {
    const storage = stubStorage();
    storage.setItem(key, JSON.stringify([{
      id: "old",
      title: "이전 채팅",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      genre: ["판타지"],
      lore: "옛 설정",
      toneContrast: "",
      involvement: "detailed",
      messages: [],
    }]));

    expect(loadWorldChats()[0]).toMatchObject({
      memory: createEmptyMemory(),
      settingHistory: [],
      favorite: false,
      autoMindmap: true,
    });
  });

  it("returns an empty list for damaged local JSON without crashing", () => {
    const storage = stubStorage();
    storage.setItem(key, "{broken");
    expect(loadWorldChats()).toEqual([]);
  });

  it("refuses to overwrite damaged chat data during save or backup", () => {
    const storage = stubStorage();
    storage.setItem(key, "{broken");

    expect(() => saveWorldChats([])).toThrow("손상되어 덮어쓰기를 중단했습니다");
    expect(() => readWorldChatsForBackup()).toThrow("손상되었거나 일부 형식이 잘못되어 백업을 만들 수 없습니다");
    expect(storage.getItem(key)).toBe("{broken");
  });

  it("blocks normal chat writes while a restore marker is active", () => {
    const storage = stubStorage();
    storage.setItem(key, "[]");
    storage.setItem(WORLDSEED_RESTORE_MARKER_KEY, WORLDSEED_RESTORE_ACTIVE);

    expect(loadWorldChats()).toEqual([]);
    expect(() => saveWorldChats([])).toThrow("백업 복원 중");
    expect(storage.getItem(key)).toBe("[]");
  });
});
