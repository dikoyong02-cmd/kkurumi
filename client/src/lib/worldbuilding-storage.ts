import { isWorldseedRestoreInProgress } from "./backup-restore-state";

export type Involvement = "minimal" | "detailed" | "draft";
export type ReplyMode = "chat" | "summary" | "handoff";

export type WorldbuildingMemory = {
  confirmed: string[];
  pending: string[];
  unresolved: string[];
};

export const WORLD_SETTING_HISTORY_LIMIT = 20;
export type WorldSettingHistoryEntry = {
  id: string;
  changedAt: string;
  sourceMessageId: string | null;
  summary: string;
  before: WorldbuildingMemory;
  after: WorldbuildingMemory;
};

export type WorldMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  kind?: "summary" | "handoff";
};

export type WorldChat = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  genre: string[];
  lore: string;
  toneContrast: string;
  involvement: Involvement;
  favorite: boolean;
  autoMindmap: boolean;
  memory: WorldbuildingMemory;
  settingHistory?: WorldSettingHistoryEntry[];
  messages: WorldMessage[];
};

export const WORLD_CHAT_STORAGE_KEY = "worldseed.chats.v1";

export function createEmptyMemory(): WorldbuildingMemory {
  return { confirmed: [], pending: [], unresolved: [] };
}

function normalizeMemory(value: unknown): WorldbuildingMemory {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return createEmptyMemory();
  const memory = value as Partial<WorldbuildingMemory>;
  const normalizeList = (items: unknown) =>
    Array.isArray(items)
      ? items
          .filter(
            (item): item is string =>
              typeof item === "string" && item.trim().length > 0
          )
          .slice(0, 30)
      : [];
  return {
    confirmed: normalizeList(memory.confirmed),
    pending: normalizeList(memory.pending),
    unresolved: normalizeList(memory.unresolved),
  };
}

export function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function loadWorldChats(): WorldChat[] {
  if (typeof window === "undefined" || isWorldseedRestoreInProgress())
    return [];
  try {
    const raw = window.localStorage.getItem(WORLD_CHAT_STORAGE_KEY);
    if (raw === null) return [];
    return parseWorldChatsData(JSON.parse(raw)) ?? [];
  } catch {
    return [];
  }
}

export function saveWorldChats(chats: WorldChat[]) {
  if (typeof window === "undefined") return;
  if (isWorldseedRestoreInProgress())
    throw new Error("백업 복원 중에는 채팅을 저장할 수 없습니다.");

  const raw = window.localStorage.getItem(WORLD_CHAT_STORAGE_KEY);
  if (raw !== null) {
    let existing: unknown;
    try {
      existing = JSON.parse(raw);
    } catch {
      throw new Error(
        "기존 채팅 저장 데이터가 손상되어 덮어쓰기를 중단했습니다."
      );
    }
    if (!parseWorldChatsData(existing)) {
      throw new Error(
        "기존 채팅 저장 데이터가 올바르지 않아 덮어쓰기를 중단했습니다."
      );
    }
  }

  window.localStorage.setItem(WORLD_CHAT_STORAGE_KEY, JSON.stringify(chats));
}

export function readWorldChatsForBackup(): WorldChat[] {
  if (typeof window === "undefined")
    throw new Error("브라우저 저장소에서 채팅을 읽을 수 없습니다.");
  if (isWorldseedRestoreInProgress())
    throw new Error("다른 탭에서 복원 중이므로 잠시 후 다시 시도해 주세요.");

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(WORLD_CHAT_STORAGE_KEY);
  } catch {
    throw new Error(
      "브라우저 채팅 저장소에 접근할 수 없어 백업을 중단했습니다."
    );
  }
  if (raw === null) return [];

  try {
    const chats = parseWorldChatsData(JSON.parse(raw));
    if (!chats) throw new Error("invalid chat data");
    return chats;
  } catch {
    throw new Error(
      "채팅 저장 데이터가 손상되었거나 일부 형식이 잘못되어 백업을 만들 수 없습니다."
    );
  }
}

function isWorldMessage(value: unknown): value is WorldMessage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const message = value as Partial<WorldMessage>;
  return (
    typeof message.id === "string" &&
    message.id.length <= 200 &&
    (message.role === "user" || message.role === "assistant") &&
    typeof message.content === "string" &&
    message.content.length <= 1_000_000 &&
    typeof message.createdAt === "string" &&
    message.createdAt.length <= 64 &&
    (message.kind === undefined ||
      message.kind === "summary" ||
      message.kind === "handoff")
  );
}

function isWorldbuildingMemory(value: unknown): value is WorldbuildingMemory {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const memory = value as Partial<WorldbuildingMemory>;
  return [memory.confirmed, memory.pending, memory.unresolved].every(
    items =>
      Array.isArray(items) &&
      items.length <= 30 &&
      items.every(item => typeof item === "string" && item.length <= 5000)
  );
}

function isWorldSettingHistoryEntry(
  value: unknown
): value is WorldSettingHistoryEntry {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entry = value as Partial<WorldSettingHistoryEntry>;
  return (
    typeof entry.id === "string" &&
    entry.id.length <= 200 &&
    typeof entry.changedAt === "string" &&
    entry.changedAt.length <= 64 &&
    (entry.sourceMessageId === null ||
      (typeof entry.sourceMessageId === "string" &&
        entry.sourceMessageId.length <= 200)) &&
    typeof entry.summary === "string" &&
    entry.summary.length <= 240 &&
    isWorldbuildingMemory(entry.before) &&
    isWorldbuildingMemory(entry.after)
  );
}

function normalizeSettingHistory(value: unknown): WorldSettingHistoryEntry[] {
  return Array.isArray(value)
    ? value
        .filter(isWorldSettingHistoryEntry)
        .slice(-WORLD_SETTING_HISTORY_LIMIT)
    : [];
}

function cloneMemory(memory: WorldbuildingMemory): WorldbuildingMemory {
  return {
    confirmed: [...memory.confirmed],
    pending: [...memory.pending],
    unresolved: [...memory.unresolved],
  };
}

export function recordWorldSettingChange(
  chat: WorldChat,
  nextMemory: WorldbuildingMemory,
  options: {
    summary: string;
    sourceMessageId?: string | null;
    changedAt?: string;
  }
): WorldChat {
  if (JSON.stringify(chat.memory) === JSON.stringify(nextMemory)) return chat;
  const changedAt = options.changedAt ?? new Date().toISOString();
  const entry: WorldSettingHistoryEntry = {
    id: createId(),
    changedAt,
    sourceMessageId: options.sourceMessageId ?? null,
    summary: options.summary.slice(0, 240),
    before: cloneMemory(chat.memory),
    after: cloneMemory(nextMemory),
  };
  return {
    ...chat,
    memory: cloneMemory(nextMemory),
    settingHistory: [...(chat.settingHistory ?? []), entry].slice(
      -WORLD_SETTING_HISTORY_LIMIT
    ),
    updatedAt: changedAt,
  };
}

function isWorldChat(value: unknown): value is WorldChat {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const chat = value as Partial<WorldChat>;
  return (
    typeof chat.id === "string" &&
    chat.id.length <= 200 &&
    typeof chat.title === "string" &&
    chat.title.length <= 1000 &&
    typeof chat.createdAt === "string" &&
    chat.createdAt.length <= 64 &&
    typeof chat.updatedAt === "string" &&
    chat.updatedAt.length <= 64 &&
    Array.isArray(chat.genre) &&
    chat.genre.length <= 64 &&
    chat.genre.every(
      genre => typeof genre === "string" && genre.length <= 200
    ) &&
    typeof chat.lore === "string" &&
    chat.lore.length <= 500_000 &&
    typeof chat.toneContrast === "string" &&
    chat.toneContrast.length <= 20_000 &&
    (chat.involvement === "minimal" ||
      chat.involvement === "detailed" ||
      chat.involvement === "draft") &&
    (chat.favorite === undefined || typeof chat.favorite === "boolean") &&
    (chat.autoMindmap === undefined || typeof chat.autoMindmap === "boolean") &&
    (chat.memory === undefined || isWorldbuildingMemory(chat.memory)) &&
    (chat.settingHistory === undefined ||
      (Array.isArray(chat.settingHistory) &&
        chat.settingHistory.length <= WORLD_SETTING_HISTORY_LIMIT &&
        chat.settingHistory.every(isWorldSettingHistoryEntry))) &&
    Array.isArray(chat.messages) &&
    chat.messages.length <= 20_000 &&
    chat.messages.every(isWorldMessage)
  );
}

export function parseWorldChatsData(value: unknown): WorldChat[] | null {
  if (!Array.isArray(value) || value.length > 500) return null;
  const validChats = value.filter(isWorldChat);
  if (validChats.length !== value.length) return null;
  const ids = new Set<string>();
  for (const chat of validChats) {
    if (!chat.id.trim() || ids.has(chat.id)) return null;
    ids.add(chat.id);
  }
  return validChats
    .map(chat => ({
      ...chat,
      favorite: chat.favorite === true,
      autoMindmap: chat.autoMindmap !== false,
      memory: normalizeMemory(chat.memory),
      settingHistory: normalizeSettingHistory(chat.settingHistory),
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export const involvementLabels: Record<Involvement, string> = {
  minimal: "최소 개입",
  detailed: "세부 제안",
  draft: "초안 제안",
};

export const involvementDescriptions: Record<Involvement, string> = {
  minimal:
    "막힌 지점에만 간결한 글 씨앗으로 돕고 대사나 완성 초안은 쓰지 않습니다.",
  detailed:
    "큰 틀 안에서 세부 아이디어와 요청 시 한 줄 대사 예시를 최대 2개 제안합니다. 완성 장면·대본은 쓰지 않습니다.",
  draft:
    "요청한 범위의 완성형 텍스트 초안(웹툰 콘티·소설·영상 대본 등)을 씁니다. 그림·영상 파일은 만들지 않고 초안 설정은 기억장에 자동 반영하지 않습니다.",
};
