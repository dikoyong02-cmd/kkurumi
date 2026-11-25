import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorldChat } from "./worldbuilding-storage";
import { createEmptyCharacterSheet, type WikiPage } from "./worldbuilding-wiki";
import { createWorldbuildingBackup, parseWorldbuildingBackup, validateBackupImagesLocally, type WorldbuildingBackupInput } from "./worldbuilding-backup";

afterEach(() => vi.unstubAllGlobals());

function makeInput(): WorldbuildingBackupInput {
  const chat: WorldChat = {
    id: "chat-one",
    title: "유리의 바다",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    genre: ["SF", "미스터리"],
    lore: "도시에는 비가 오지 않는다.",
    toneContrast: "다정한 표면 아래의 불안",
    involvement: "detailed",
    favorite: true,
    autoMindmap: false,
    memory: {
        confirmed: ["도시는 바다 위에 있다."],
        pending: ["잠긴 온실"],
        unresolved: ["바람의 기원은 의도적으로 미정"],
      },
      messages: [{ id: "message-one", role: "user", content: "이 설정을 이어서 도와줘", createdAt: "2026-01-02T00:00:00.000Z" }],
      settingHistory: [{
        id: "history-one",
        changedAt: "2026-01-02T00:01:00.000Z",
        sourceMessageId: "message-one",
        summary: "AI 응답에 따른 기억장 변경",
        before: { confirmed: ["도시는 바다 위에 있다."], pending: ["잠긴 온실"], unresolved: [] },
        after: { confirmed: ["도시는 바다 위에 있다."], pending: ["잠긴 온실"], unresolved: ["바람의 기원은 의도적으로 미정"] },
      }],
    };
  const character: WikiPage = {
    id: "page-character",
    worldId: chat.id,
    type: "character",
    title: "해온",
    summary: "잠긴 온실을 지키는 기술자",
    body: "연구실 기록을 적는다.",
      tags: ["인물", "온실"],
      originalImageId: "portrait-original",
      editedImageId: "portrait-edited",
      sourceMessageIds: ["message-one"],
      character: { ...createEmptyCharacterSheet(), role: "기술자", goal: "온실의 문을 찾는다." },
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-03T00:00:00.000Z",
  };
  const note: WikiPage = {
    id: "page-world",
    worldId: chat.id,
    type: "world",
    title: "바다 위 도시",
    summary: "비가 오지 않는 도시",
    body: "전력의 기원은 아직 정하지 않았다.",
    tags: ["도시"],
    originalImageId: null,
    editedImageId: null,
    character: createEmptyCharacterSheet(),
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-03T00:00:00.000Z",
  };
  return {
    chats: [chat],
    wiki: [character, note],
    theme: "dark",
    images: [
      { id: "portrait-original", mimeType: "image/png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]) },
      { id: "portrait-edited", mimeType: "image/jpeg", bytes: new Uint8Array([0xff, 0xd8, 0xff, 0x01, 0x02]) },
    ],
  };
}

async function replaceAndRehashFile(files: Record<string, Uint8Array>, path: string, value: unknown) {
  const contents = strToU8(JSON.stringify(value));
  files[path] = contents;
  const arrayBuffer = contents.buffer.slice(contents.byteOffset, contents.byteOffset + contents.byteLength) as ArrayBuffer;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", arrayBuffer);
  const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const manifest = JSON.parse(strFromU8(files["manifest.json"]!)) as {
    files: Record<string, { size: number; sha256: string }>;
  };
  manifest.files[path] = { size: contents.byteLength, sha256 };
  files["manifest.json"] = strToU8(JSON.stringify(manifest));
}

describe("worldbuilding ZIP backup", () => {
  it("round-trips chats, wiki sheets, theme, original and edited images", async () => {
    const archive = await createWorldbuildingBackup(makeInput());
    const result = await parseWorldbuildingBackup(archive);

    expect(result.chats).toMatchObject([{ favorite: true, autoMindmap: false, memory: { unresolved: ["바람의 기원은 의도적으로 미정"] } }]);
    expect(result.chats[0]?.settingHistory?.[0]?.sourceMessageId).toBe("message-one");
    expect(result.wiki.map(page => page.title)).toEqual(["해온", "바다 위 도시"]);
    expect(result.wiki[0]?.originalImageId).toBe("portrait-original");
    expect(result.wiki[0]?.editedImageId).toBe("portrait-edited");
    expect(result.wiki[0]?.sourceMessageIds).toEqual(["message-one"]);
    expect(result.images.map(image => image.mimeType).sort()).toEqual(["image/jpeg", "image/png"]);
    expect(result.theme).toBe("dark");
    expect(result.appVersion).toBe("1.0.0");
    expect(result.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("migrates older version-one backups with no setting history or wiki source links", async () => {
    const archive = await createWorldbuildingBackup(makeInput());
    const files = unzipSync(archive);
    const chats = JSON.parse(strFromU8(files["chats.json"]!)) as Array<Record<string, unknown>>;
    const wiki = JSON.parse(strFromU8(files["wiki.json"]!)) as Array<Record<string, unknown>>;
    delete chats[0]!.settingHistory;
    for (const page of wiki) delete page.sourceMessageIds;
    await replaceAndRehashFile(files, "chats.json", chats);
    await replaceAndRehashFile(files, "wiki.json", wiki);

    const result = await parseWorldbuildingBackup(zipSync(files, { level: 1 }));
    expect(result.chats[0]?.settingHistory).toEqual([]);
    expect(result.wiki.map(page => page.sourceMessageIds)).toEqual([[], []]);
  });

  it("uses a local browser image decoder before the caller proceeds", async () => {
    const close = vi.fn();
    const decoder = vi.fn(async () => ({ width: 1, height: 1, close }));
    vi.stubGlobal("createImageBitmap", decoder);

    await validateBackupImagesLocally(makeInput().images);

    expect(decoder).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("rejects an image that the local browser decoder cannot open", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new Error("decode failed"); }));
    await expect(validateBackupImagesLocally(makeInput().images)).rejects.toThrow("손상되었거나 브라우저에서 열 수 없는 이미지");
  });

  it("rejects a missing or mismatched wiki image reference", async () => {
    const input = makeInput();
    input.images.pop();
    await expect(createWorldbuildingBackup(input)).rejects.toThrow("이미지 연결");
  });

  it("rejects a file whose recorded SHA-256 no longer matches", async () => {
    const archive = await createWorldbuildingBackup(makeInput());
    const files = unzipSync(archive);
    files["chats.json"] = strToU8("[]");
    await expect(parseWorldbuildingBackup(zipSync(files, { level: 1 }))).rejects.toThrow("검사 정보가 일치하지 않습니다");
  });

  it("rejects unsupported schema versions", async () => {
    const archive = await createWorldbuildingBackup(makeInput());
    const files = unzipSync(archive);
    const manifest = JSON.parse(strFromU8(files["manifest.json"]!)) as { version: number };
    manifest.version = 99;
    files["manifest.json"] = strToU8(JSON.stringify(manifest));
    await expect(parseWorldbuildingBackup(zipSync(files, { level: 1 }))).rejects.toThrow("버전은 현재 앱에서 지원하지 않습니다");
  });

  it("rejects missing schema fields rather than silently restoring defaults", async () => {
    const archive = await createWorldbuildingBackup(makeInput());
    const files = unzipSync(archive);
    const chats = JSON.parse(strFromU8(files["chats.json"]!)) as Array<Record<string, unknown>>;
    delete chats[0]!.favorite;
    await replaceAndRehashFile(files, "chats.json", chats);

    await expect(parseWorldbuildingBackup(zipSync(files, { level: 1 }))).rejects.toThrow("필수 필드·형식이 올바르지 않습니다");
  });

  it("rejects wiki image references that do not resolve to a bundled file", async () => {
    const archive = await createWorldbuildingBackup(makeInput());
    const files = unzipSync(archive);
    const wiki = JSON.parse(strFromU8(files["wiki.json"]!)) as Array<Record<string, unknown>>;
    wiki[0]!.originalImageId = "missing-image";
    await replaceAndRehashFile(files, "wiki.json", wiki);

    await expect(parseWorldbuildingBackup(zipSync(files, { level: 1 }))).rejects.toThrow("모두 포함되어 있지 않습니다");
  });

  it("rejects traversal and unknown archive paths before unpacking", async () => {
    const malicious = zipSync({ "../outside.json": strToU8("{}")} , { level: 1 });
    await expect(parseWorldbuildingBackup(malicious)).rejects.toThrow("허용되지 않은 ZIP 경로");
  });
});
