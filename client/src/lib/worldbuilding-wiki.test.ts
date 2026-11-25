import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createWikiPage,
  readWorldWiki,
  removeWorldWikiForChat,
  saveWorldWiki,
  saveWorldWikiForWorld,
  WORLD_WIKI_KEY,
} from "./worldbuilding-wiki";
import { WORLDSEED_RESTORE_ACTIVE, WORLDSEED_RESTORE_MARKER_KEY } from "./backup-restore-state";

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

describe("world wiki storage", () => {
  it("keeps editable character fields and wiki metadata separated by world", () => {
    stubStorage();
    const character = createWikiPage("world-a", "character");
    character.title = "아린";
    character.character.goal = "잃어버린 지도를 찾는다";
    character.originalImageId = "source-a";
    character.editedImageId = "portrait-a";
    const location = createWikiPage("world-b", "location");
    location.title = "유리 항구";

    expect(saveWorldWiki([character, location])).toBe(true);
    expect(readWorldWiki()).toMatchObject({ writable: true, issue: null, entries: [
      { worldId: "world-a", type: "character", title: "아린", character: { goal: "잃어버린 지도를 찾는다" }, originalImageId: "source-a", editedImageId: "portrait-a", sourceMessageIds: [] },
      { worldId: "world-b", type: "location", title: "유리 항구" },
    ] });
  });

  it("preserves malformed local wiki data and locks normal writes", () => {
    const storage = stubStorage({ [WORLD_WIKI_KEY]: "{broken" });
    const result = readWorldWiki();

    expect(result).toMatchObject({ writable: false, issue: "corrupt", raw: "{broken" });
    expect(saveWorldWiki(result.entries)).toBe(false);
    expect(storage.getItem(WORLD_WIKI_KEY)).toBe("{broken");
  });

  it("refuses destructive world cleanup when the wiki store is damaged", () => {
    stubStorage({ [WORLD_WIKI_KEY]: "not-json" });
    expect(() => removeWorldWikiForChat("world-a")).toThrow("위키 저장소를 안전하게 읽을 수 없어 삭제를 중단했습니다.");
  });

  it("removes only one world's pages and returns both local image IDs for cleanup", () => {
    stubStorage();
    const first = createWikiPage("world-a", "character");
    first.originalImageId = "source-a";
    first.editedImageId = "portrait-a";
    const second = createWikiPage("world-a", "note");
    const keep = createWikiPage("world-b", "world");
    saveWorldWiki([first, second, keep]);

    expect(removeWorldWikiForChat("world-a")).toEqual(["source-a", "portrait-a"]);
    expect(readWorldWiki().entries.map(entry => entry.id)).toEqual([keep.id]);
  });

  it("does not resurrect another world's deleted pages from a stale edit snapshot", () => {
    stubStorage();
    const currentWorld = createWikiPage("world-a", "character");
    const deletedWorld = createWikiPage("world-b", "location");
    expect(saveWorldWiki([currentWorld, deletedWorld])).toBe(true);
    expect(removeWorldWikiForChat("world-b")).toEqual([]);

    currentWorld.character.goal = "오래된 기억을 찾는다";
    expect(saveWorldWikiForWorld("world-a", [currentWorld, deletedWorld])).toBe(true);
    expect(readWorldWiki().entries.map(entry => entry.id)).toEqual([currentWorld.id]);
  });

  it("preserves an intentionally blank title when the user clears it", () => {
    stubStorage();
    const page = createWikiPage("world-a", "character");
    page.title = "";
    expect(saveWorldWiki([page])).toBe(true);
    expect(readWorldWiki().entries[0]?.title).toBe("");
  });

  it("persists explicitly linked chat sources and defaults old pages to no sources", () => {
    const storage = stubStorage();
    const linked = createWikiPage("world-a", "note");
    linked.sourceMessageIds = ["message-a", "message-b"];
    expect(saveWorldWiki([linked])).toBe(true);
    expect(readWorldWiki().entries[0]?.sourceMessageIds).toEqual(["message-a", "message-b"]);

    const oldPage = createWikiPage("world-b", "note");
    delete oldPage.sourceMessageIds;
    storage.setItem(WORLD_WIKI_KEY, JSON.stringify([oldPage]));
    expect(readWorldWiki().entries[0]?.sourceMessageIds).toEqual([]);
  });

  it("blocks wiki reads and writes while the restore marker is active", () => {
    const storage = stubStorage({ [WORLDSEED_RESTORE_MARKER_KEY]: WORLDSEED_RESTORE_ACTIVE });
    const page = createWikiPage("world-a", "character");

    expect(readWorldWiki()).toMatchObject({ writable: false, issue: "unavailable" });
    expect(saveWorldWiki([page])).toBe(false);
    expect(storage.getItem(WORLD_WIKI_KEY)).toBeNull();
  });
});
