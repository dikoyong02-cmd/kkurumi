import { isWorldseedRestoreInProgress } from "./backup-restore-state";
import { createId } from "./worldbuilding-storage";

export const WORLD_WIKI_KEY = "worldseed.wiki.v1";
export const WORLD_WIKI_FLUSH_EVENT = "worldseed:wiki-flush";
export type WorldWikiFlushDetail = { worldId: string; success: boolean };
export const WIKI_PAGE_TYPES = ["character", "world", "location", "group", "item", "event", "note"] as const;
export type WikiPageType = typeof WIKI_PAGE_TYPES[number];

export const wikiPageTypeLabels: Record<WikiPageType, string> = {
  character: "인물",
  world: "세계관",
  location: "장소",
  group: "세력",
  item: "아이템",
  event: "사건",
  note: "메모",
};

export const CHARACTER_FIELDS = [
  { key: "role", label: "역할", rows: 2 },
  { key: "age", label: "나이·시기", rows: 1 },
  { key: "appearance", label: "외형", rows: 3 },
  { key: "personality", label: "성격", rows: 3 },
  { key: "goal", label: "목표", rows: 3 },
  { key: "conflict", label: "갈등", rows: 3 },
  { key: "secret", label: "비밀", rows: 3 },
  { key: "relationships", label: "관계", rows: 3 },
  { key: "status", label: "현재 상태", rows: 2 },
] as const;

export type CharacterFieldKey = typeof CHARACTER_FIELDS[number]["key"];
export type CharacterSheet = Record<CharacterFieldKey, string>;

export type WikiPage = {
  id: string;
  worldId: string;
  type: WikiPageType;
  title: string;
  summary: string;
  body: string;
  tags: string[];
  originalImageId: string | null;
  editedImageId: string | null;
  sourceMessageIds?: string[];
  character: CharacterSheet;
  createdAt: string;
  updatedAt: string;
};

export type WikiStoreIssue = "corrupt" | "partial" | "unavailable";
export type WikiStoreRead = {
  entries: WikiPage[];
  writable: boolean;
  issue: WikiStoreIssue | null;
  raw: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, maxLength: number, fallback = "") {
  return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}

function isWikiPageType(value: unknown): value is WikiPageType {
  return typeof value === "string" && WIKI_PAGE_TYPES.includes(value as WikiPageType);
}

export function createEmptyCharacterSheet(): CharacterSheet {
  return {
    role: "",
    age: "",
    appearance: "",
    personality: "",
    goal: "",
    conflict: "",
    secret: "",
    relationships: "",
    status: "",
  };
}

export function createWikiPage(worldId: string, type: WikiPageType): WikiPage {
  const now = new Date().toISOString();
  return {
    id: createId(),
    worldId,
    type,
    title: type === "character" ? "새 인물" : `새 ${wikiPageTypeLabels[type]} 문서`,
    summary: "",
    body: "",
    tags: [],
    originalImageId: null,
    editedImageId: null,
    sourceMessageIds: [],
    character: createEmptyCharacterSheet(),
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeWikiPage(value: unknown): WikiPage | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || !value.id.trim()) return null;
  if (typeof value.worldId !== "string" || !value.worldId.trim()) return null;
  if (!isWikiPageType(value.type)) return null;

  const characterValue = isRecord(value.character) ? value.character : {};
  const character = createEmptyCharacterSheet();
  for (const field of CHARACTER_FIELDS) character[field.key] = text(characterValue[field.key], 5000);

  const rawTags = Array.isArray(value.tags) ? value.tags : [];
  const tags = rawTags
    .filter((tag): tag is string => typeof tag === "string")
    .map(tag => tag.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 24);

  const legacyOriginalId = typeof value.imageId === "string" && value.imageId.length <= 200 ? value.imageId : null;
  const originalImageId = typeof value.originalImageId === "string" && value.originalImageId.length <= 200
    ? value.originalImageId
    : legacyOriginalId;
  const editedImageId = typeof value.editedImageId === "string" && value.editedImageId.length <= 200 ? value.editedImageId : null;
  const sourceMessageIds = Array.isArray(value.sourceMessageIds)
    ? [...new Set(value.sourceMessageIds.filter((id): id is string => typeof id === "string" && !!id.trim()).map(id => id.slice(0, 200)))].slice(0, 40)
    : [];

  return {
    id: value.id.slice(0, 200),
    worldId: value.worldId.slice(0, 200),
    type: value.type,
    title: text(value.title, 200, `새 ${wikiPageTypeLabels[value.type]} 문서`),
    summary: text(value.summary, 5000),
    body: text(value.body, 50000),
    tags,
    originalImageId,
    editedImageId,
    sourceMessageIds,
    character,
    createdAt: text(value.createdAt, 64, new Date().toISOString()),
    updatedAt: text(value.updatedAt, 64, new Date().toISOString()),
  };
}

function isCompleteWikiPage(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.worldId !== "string") return false;
  if (!isWikiPageType(value.type) || typeof value.title !== "string" || typeof value.summary !== "string" || typeof value.body !== "string") return false;
  if (!Array.isArray(value.tags) || !value.tags.every(tag => typeof tag === "string")) return false;
  if (!(value.originalImageId === null || typeof value.originalImageId === "string")) return false;
  if (!(value.editedImageId === null || typeof value.editedImageId === "string")) return false;
  if (value.sourceMessageIds !== undefined && (!Array.isArray(value.sourceMessageIds)
    || value.sourceMessageIds.length > 40
    || !value.sourceMessageIds.every(id => typeof id === "string" && !!id.trim() && id.length <= 200))) return false;
  if (typeof value.createdAt !== "string" || typeof value.updatedAt !== "string") return false;
  const character = value.character;
  if (!isRecord(character)) return false;
  return CHARACTER_FIELDS.every(field => typeof character[field.key] === "string");
}

export function parseWorldWikiData(value: unknown): WikiPage[] | null {
  if (!Array.isArray(value)) return null;
  const entries = value.map(item => isCompleteWikiPage(item) ? normalizeWikiPage(item) : null);
  if (entries.some(entry => entry === null)) return null;
  const validEntries = entries as WikiPage[];
  const ids = new Set<string>();
  for (const entry of validEntries) {
    if (ids.has(entry.id)) return null;
    ids.add(entry.id);
  }
  return validEntries;
}

export function readWorldWiki(): WikiStoreRead {
  if (typeof window === "undefined") return { entries: [], writable: false, issue: "unavailable", raw: null };
  if (isWorldseedRestoreInProgress()) return { entries: [], writable: false, issue: "unavailable", raw: null };

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(WORLD_WIKI_KEY);
  } catch {
    return { entries: [], writable: false, issue: "unavailable", raw: null };
  }
  if (raw === null) return { entries: [], writable: true, issue: null, raw: null };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { entries: [], writable: false, issue: "corrupt", raw };
  }
  if (!Array.isArray(parsed)) return { entries: [], writable: false, issue: "corrupt", raw };

  const entries = parsed.map(normalizeWikiPage).filter((page): page is WikiPage => page !== null);
  if (entries.length !== parsed.length) return { entries, writable: false, issue: "partial", raw };
  return { entries, writable: true, issue: null, raw };
}

export function saveWorldWiki(entries: WikiPage[]): boolean {
  if (typeof window === "undefined" || isWorldseedRestoreInProgress() || !readWorldWiki().writable) return false;
  try {
    window.localStorage.setItem(WORLD_WIKI_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

/** Replace only one world's entries while preserving the latest data for all other chats. */
export function saveWorldWikiForWorld(worldId: string, entries: WikiPage[]): boolean {
  if (isWorldseedRestoreInProgress()) return false;
  const store = readWorldWiki();
  if (typeof window === "undefined" || !store.writable) return false;

  const next = [
    ...store.entries.filter(entry => entry.worldId !== worldId),
    ...entries.filter(entry => entry.worldId === worldId),
  ];
  try {
    window.localStorage.setItem(WORLD_WIKI_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function requestWorldWikiFlush(worldId: string): boolean {
  if (typeof window === "undefined") return true;
  const detail: WorldWikiFlushDetail = { worldId, success: true };
  window.dispatchEvent(new CustomEvent<WorldWikiFlushDetail>(WORLD_WIKI_FLUSH_EVENT, { detail }));
  return detail.success;
}

export function resetWorldWikiStore(): boolean {
  if (typeof window === "undefined" || isWorldseedRestoreInProgress()) return false;
  try {
    window.localStorage.setItem(WORLD_WIKI_KEY, "[]");
    return true;
  } catch {
    return false;
  }
}

export function removeWorldWikiForChat(worldId: string): string[] {
  const store = readWorldWiki();
  if (!store.writable) throw new Error("위키 저장소를 안전하게 읽을 수 없어 삭제를 중단했습니다.");
  const removed = store.entries.filter(entry => entry.worldId === worldId);
  if (!removed.length) return [];

  const remaining = store.entries.filter(entry => entry.worldId !== worldId);
  if (!saveWorldWiki(remaining)) throw new Error("위키를 저장할 수 없어 삭제를 중단했습니다.");
  return [...new Set(removed.flatMap(entry => [entry.originalImageId, entry.editedImageId]).filter((id): id is string => Boolean(id)))];
}

export function parseWikiTags(value: string): string[] {
  return [...new Set(value.split(/[，,\n]/).map(tag => tag.trim().slice(0, 80)).filter(Boolean))].slice(0, 24);
}
