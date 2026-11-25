import { createId } from "./worldbuilding-storage";

export const WORLD_TOPIC_ROULETTE_KEY = "worldseed.topic-roulette.v1";
const DATA_VERSION = 1;
export const MAX_ROULETTE_TOPICS = 100;
export const MAX_ROULETTE_TOPIC_LENGTH = 200;

export type RouletteTopic = { id: string; text: string };
type RouletteData = { version: 1; worlds: Record<string, RouletteTopic[]> };
export type RouletteStoreRead = {
  topics: RouletteTopic[];
  writable: boolean;
  raw: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseData(value: unknown): RouletteData | null {
  if (!isRecord(value) || value.version !== DATA_VERSION || !isRecord(value.worlds)) return null;
  const worlds: Record<string, RouletteTopic[]> = {};
  for (const [worldId, items] of Object.entries(value.worlds)) {
    if (!worldId || worldId.length > 200 || !Array.isArray(items) || items.length > MAX_ROULETTE_TOPICS) return null;
    const ids = new Set<string>();
    const topics: RouletteTopic[] = [];
    for (const item of items) {
      if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || item.id.length > 200 || typeof item.text !== "string" || !item.text.trim() || item.text.length > MAX_ROULETTE_TOPIC_LENGTH || ids.has(item.id)) return null;
      ids.add(item.id);
      topics.push({ id: item.id, text: item.text });
    }
    worlds[worldId] = topics;
  }
  return { version: DATA_VERSION, worlds };
}

function readData(): { data: RouletteData; writable: boolean; raw: string | null } {
  if (typeof window === "undefined") return { data: { version: DATA_VERSION, worlds: {} }, writable: false, raw: null };
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(WORLD_TOPIC_ROULETTE_KEY);
  } catch {
    return { data: { version: DATA_VERSION, worlds: {} }, writable: false, raw: null };
  }
  if (raw === null) return { data: { version: DATA_VERSION, worlds: {} }, writable: true, raw: null };
  try {
    const parsed = parseData(JSON.parse(raw));
    return parsed
      ? { data: parsed, writable: true, raw }
      : { data: { version: DATA_VERSION, worlds: {} }, writable: false, raw };
  } catch {
    return { data: { version: DATA_VERSION, worlds: {} }, writable: false, raw };
  }
}

export function readWorldRouletteTopics(worldId: string): RouletteStoreRead {
  const store = readData();
  return { topics: store.data.worlds[worldId] ?? [], writable: store.writable, raw: store.raw };
}

export function saveWorldRouletteTopics(worldId: string, topics: RouletteTopic[]): boolean {
  if (!worldId || worldId.length > 200 || topics.length > MAX_ROULETTE_TOPICS) return false;
  const store = readData();
  if (!store.writable || typeof window === "undefined") return false;
  const ids = new Set<string>();
  for (const topic of topics) {
    if (!topic.id.trim() || topic.id.length > 200 || !topic.text.trim() || topic.text.length > MAX_ROULETTE_TOPIC_LENGTH || ids.has(topic.id)) return false;
    ids.add(topic.id);
  }
  const next: RouletteData = {
    version: DATA_VERSION,
    worlds: { ...store.data.worlds, [worldId]: topics.map(topic => ({ ...topic })) },
  };
  try {
    window.localStorage.setItem(WORLD_TOPIC_ROULETTE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function createRouletteTopic(text: string): RouletteTopic {
  return { id: createId(), text: text.trim().slice(0, MAX_ROULETTE_TOPIC_LENGTH) };
}
