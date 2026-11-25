import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { parseWorldChatsData, type WorldChat } from "./worldbuilding-storage";
import { parseWorldWikiData, type WikiPage } from "./worldbuilding-wiki";
import type { ThemePreference } from "./theme-storage";

export const WORLDBUILDING_BACKUP_FORMAT = "worldseed.browser-backup";
export const WORLDBUILDING_BACKUP_VERSION = 1;
export const WORLDBUILDING_APP_VERSION = "1.0.0";
export const MAX_BACKUP_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_BACKUP_UNCOMPRESSED_BYTES = 180 * 1024 * 1024;
export const MAX_BACKUP_IMAGE_BYTES = 12 * 1024 * 1024;
export const MAX_BACKUP_IMAGES = 2000;
const MAX_ZIP_ENTRIES = 2505;
const MAX_METADATA_FILE_BYTES = 80 * 1024 * 1024;
const STATIC_FILES = ["chats.json", "wiki.json", "settings.json"] as const;

export type BackupImage = {
  id: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  bytes: Uint8Array;
};

export type WorldbuildingBackupInput = {
  chats: WorldChat[];
  wiki: WikiPage[];
  theme: ThemePreference;
  images: BackupImage[];
};

export type ParsedWorldbuildingBackup = WorldbuildingBackupInput & {
  createdAt: string;
  appVersion: string;
};

type BackupFileRecord = { size: number; sha256: string };
type BackupImageRecord = { id: string; path: string; mimeType: BackupImage["mimeType"]; size: number };
type BackupManifest = {
  format: string;
  version: number;
  appVersion: string;
  createdAt: string;
  counts: { chats: number; wiki: number; images: number };
  files: Record<string, BackupFileRecord>;
  images: BackupImageRecord[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value: unknown, required: string[], optional: string[] = []): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return required.every(key => Object.hasOwn(value, key))
    && keys.every(key => required.includes(key) || optional.includes(key));
}

function isStringList(value: unknown, maxItems: number, maxLength: number): value is string[] {
  return Array.isArray(value) && value.length <= maxItems
    && value.every(item => typeof item === "string" && item.length <= maxLength);
}

function hasStrictMemorySchema(value: unknown): value is Record<string, unknown> {
  return hasExactKeys(value, ["confirmed", "pending", "unresolved"])
    && isStringList(value.confirmed, 30, 5000)
    && isStringList(value.pending, 30, 5000)
    && isStringList(value.unresolved, 30, 5000);
}

function hasStrictSettingHistory(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 20 && value.every(entry =>
    hasExactKeys(entry, ["id", "changedAt", "sourceMessageId", "summary", "before", "after"])
      && typeof entry.id === "string" && entry.id.length <= 200
      && typeof entry.changedAt === "string" && entry.changedAt.length <= 64
      && (entry.sourceMessageId === null || (typeof entry.sourceMessageId === "string" && entry.sourceMessageId.length <= 200))
      && typeof entry.summary === "string" && entry.summary.length <= 240
      && hasStrictMemorySchema(entry.before) && hasStrictMemorySchema(entry.after)
  );
}

function hasStrictChatSchema(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > 500) return false;
  return value.every(chat => {
    if (!hasExactKeys(chat, ["id", "title", "createdAt", "updatedAt", "genre", "lore", "toneContrast", "involvement", "favorite", "autoMindmap", "memory", "messages"], ["settingHistory"])) return false;
    if (typeof chat.id !== "string" || !chat.id.trim() || chat.id.length > 200
      || typeof chat.title !== "string" || chat.title.length > 1000
      || typeof chat.createdAt !== "string" || chat.createdAt.length > 64
      || typeof chat.updatedAt !== "string" || chat.updatedAt.length > 64
      || !isStringList(chat.genre, 64, 200)
      || typeof chat.lore !== "string" || chat.lore.length > 500_000
      || typeof chat.toneContrast !== "string" || chat.toneContrast.length > 20_000
      || !["minimal", "detailed", "draft"].includes(String(chat.involvement))
      || typeof chat.favorite !== "boolean" || typeof chat.autoMindmap !== "boolean") return false;
    if (!hasStrictMemorySchema(chat.memory)
      || (chat.settingHistory !== undefined && !hasStrictSettingHistory(chat.settingHistory))
      || !Array.isArray(chat.messages) || chat.messages.length > 20_000) return false;
    return chat.messages.every(message => hasExactKeys(message, ["id", "role", "content", "createdAt"], ["kind"])
      && typeof message.id === "string" && message.id.length <= 200
      && (message.role === "user" || message.role === "assistant")
      && typeof message.content === "string" && message.content.length <= 1_000_000
      && typeof message.createdAt === "string" && message.createdAt.length <= 64
      && (message.kind === undefined || message.kind === "summary" || message.kind === "handoff"));
  });
}

function hasStrictWikiSchema(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > 20_000) return false;
  const fields = ["role", "age", "appearance", "personality", "goal", "conflict", "secret", "relationships", "status"];
  return value.every(page => {
    if (!hasExactKeys(page, ["id", "worldId", "type", "title", "summary", "body", "tags", "originalImageId", "editedImageId", "character", "createdAt", "updatedAt"], ["sourceMessageIds"])) return false;
    if (typeof page.id !== "string" || !page.id.trim() || page.id.length > 200
      || typeof page.worldId !== "string" || !page.worldId.trim() || page.worldId.length > 200
      || typeof page.title !== "string" || page.title.length > 200
      || typeof page.summary !== "string" || page.summary.length > 5000
      || typeof page.body !== "string" || page.body.length > 50_000
      || !isStringList(page.tags, 24, 80) || page.tags.some(tag => !tag.trim())
      || typeof page.createdAt !== "string" || page.createdAt.length > 64
      || typeof page.updatedAt !== "string" || page.updatedAt.length > 64) return false;
    if (page.sourceMessageIds !== undefined && !isStringList(page.sourceMessageIds, 40, 200)) return false;
    if (!(page.originalImageId === null || (typeof page.originalImageId === "string" && !!page.originalImageId.trim() && page.originalImageId.length <= 200))
      || !(page.editedImageId === null || (typeof page.editedImageId === "string" && !!page.editedImageId.trim() && page.editedImageId.length <= 200))) return false;
    const character = page.character;
    return hasExactKeys(character, fields) && fields.every(field => {
      const content = character[field];
      return typeof content === "string" && content.length <= 5000;
    });
  });
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (isRecord(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("이 브라우저에서는 백업 무결성 검사를 지원하지 않습니다.");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function imageMimeFromBytes(bytes: Uint8Array): BackupImage["mimeType"] | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && strFromU8(bytes.subarray(0, 4)) === "RIFF" && strFromU8(bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export async function validateBackupImagesLocally(images: BackupImage[]): Promise<void> {
  let totalPixels = 0;
  for (const image of images) {
    if (image.bytes.byteLength > MAX_BACKUP_IMAGE_BYTES || imageMimeFromBytes(image.bytes) !== image.mimeType) {
      throw new Error("이미지 크기 또는 파일 형식이 올바르지 않아 백업 작업을 중단했습니다.");
    }
    const blob = new Blob([toArrayBuffer(image.bytes)], { type: image.mimeType });
    let width = 0;
    let height = 0;
    try {
      if (typeof globalThis.createImageBitmap === "function") {
        const bitmap = await globalThis.createImageBitmap(blob);
        width = bitmap.width;
        height = bitmap.height;
        bitmap.close();
      } else if (typeof Image !== "undefined") {
        const url = URL.createObjectURL(blob);
        const decoder = new Image();
        try {
          decoder.src = url;
          if (typeof decoder.decode === "function") await decoder.decode();
          else await new Promise<void>((resolve, reject) => {
            decoder.onload = () => resolve();
            decoder.onerror = () => reject(new Error("image decode failed"));
          });
          width = decoder.naturalWidth;
          height = decoder.naturalHeight;
        } finally {
          decoder.src = "";
          URL.revokeObjectURL(url);
        }
      } else {
        throw new Error("이미지 디코더를 사용할 수 없습니다.");
      }
    } catch {
      throw new Error("ZIP에 손상되었거나 브라우저에서 열 수 없는 이미지가 있습니다.");
    }
    if (!width || !height || width > 12_000 || height > 12_000 || width * height > 50_000_000) {
      throw new Error("이미지 해상도가 복원 안전 한도(한 변 12,000px, 최대 5,000만 화소)를 넘습니다.");
    }
    totalPixels += width * height;
    if (totalPixels > 200_000_000) throw new Error("전체 이미지 해상도가 복원 안전 한도를 넘습니다.");
  }
}

function ensureWorldReferences(chats: WorldChat[], wiki: WikiPage[]) {
  const chatIds = new Set(chats.map(chat => chat.id));
  if (wiki.some(page => !chatIds.has(page.worldId))) {
    throw new Error("위키 문서가 연결된 채팅을 찾을 수 없어 백업을 만들 수 없습니다.");
  }
}

function referencedImageIds(wiki: WikiPage[]): Set<string> {
  return new Set(wiki.flatMap(page => [page.originalImageId, page.editedImageId].filter((id): id is string => Boolean(id))));
}

export async function createWorldbuildingBackup(input: WorldbuildingBackupInput): Promise<Uint8Array> {
  const chats = parseWorldChatsData(input.chats);
  const wiki = parseWorldWikiData(input.wiki);
  if (!chats || chats.length !== input.chats.length) throw new Error("채팅 자료에 올바르지 않은 내용이 있어 백업을 중단했습니다.");
  if (!wiki || wiki.length !== input.wiki.length) throw new Error("위키 자료에 올바르지 않은 내용이 있어 백업을 중단했습니다.");
  if (!hasStrictChatSchema(chats) || !hasStrictWikiSchema(wiki)) throw new Error("백업 자료가 현재 버전의 엄격한 형식과 맞지 않습니다.");
  if (input.theme !== "light" && input.theme !== "dark") throw new Error("저장된 테마 설정을 읽을 수 없습니다.");
  if (wiki.length > 20_000) throw new Error("위키 문서가 너무 많아 한 번에 백업할 수 없습니다.");
  ensureWorldReferences(chats, wiki);

  const references = referencedImageIds(wiki);
  if (input.images.length > MAX_BACKUP_IMAGES) throw new Error("이미지가 너무 많아 한 번에 백업할 수 없습니다.");
  const imagesById = new Map<string, BackupImage>();
  for (const image of input.images) {
    if (!image.id || image.id.length > 200 || imagesById.has(image.id)) throw new Error("이미지 참조가 중복되거나 올바르지 않습니다.");
    if (image.bytes.length === 0 || image.bytes.length > MAX_BACKUP_IMAGE_BYTES) throw new Error("12MB 이하의 이미지만 ZIP 백업에 포함할 수 있습니다.");
    const detectedMime = imageMimeFromBytes(image.bytes);
    if (!detectedMime || detectedMime !== image.mimeType) throw new Error("이미지 형식이 올바르지 않거나 내용과 일치하지 않습니다.");
    imagesById.set(image.id, image);
  }
  if (imagesById.size !== references.size || [...references].some(id => !imagesById.has(id))) {
    throw new Error("위키의 원본·편집 이미지 연결을 확인할 수 없어 백업을 중단했습니다.");
  }

  const zipFiles: Record<string, Uint8Array> = {};
  const fileRecords: Record<string, BackupFileRecord> = {};
  let totalUncompressedBytes = 0;
  const addFile = async (path: string, bytes: Uint8Array) => {
    totalUncompressedBytes += bytes.byteLength;
    if (totalUncompressedBytes > MAX_BACKUP_UNCOMPRESSED_BYTES) {
      throw new Error("백업 데이터가 너무 큽니다. 현재 최대 백업 크기는 압축 전 180MB입니다.");
    }
    zipFiles[path] = bytes;
    fileRecords[path] = { size: bytes.byteLength, sha256: await sha256(bytes) };
  };

  const chatBytes = strToU8(JSON.stringify(chats));
  const wikiBytes = strToU8(JSON.stringify(wiki));
  const settingsBytes = strToU8(JSON.stringify({ theme: input.theme }));
  for (const [path, bytes] of [["chats.json", chatBytes], ["wiki.json", wikiBytes], ["settings.json", settingsBytes]] as const) {
    if (bytes.byteLength > MAX_METADATA_FILE_BYTES) throw new Error("채팅·위키 자료가 너무 커서 ZIP 백업을 만들 수 없습니다.");
    await addFile(path, bytes);
  }

  const imageRecords: BackupImageRecord[] = [];
  let imageIndex = 0;
  for (const image of [...input.images].sort((a, b) => a.id.localeCompare(b.id))) {
    imageIndex += 1;
    const path = `images/${String(imageIndex).padStart(6, "0")}.bin`;
    await addFile(path, image.bytes);
    imageRecords.push({ id: image.id, path, mimeType: image.mimeType, size: image.bytes.byteLength });
  }

  const manifest: BackupManifest = {
    format: WORLDBUILDING_BACKUP_FORMAT,
    version: WORLDBUILDING_BACKUP_VERSION,
    appVersion: WORLDBUILDING_APP_VERSION,
    createdAt: new Date().toISOString(),
    counts: { chats: chats.length, wiki: wiki.length, images: imageRecords.length },
    files: fileRecords,
    images: imageRecords,
  };
  const manifestBytes = strToU8(JSON.stringify(manifest));
  totalUncompressedBytes += manifestBytes.byteLength;
  if (totalUncompressedBytes > MAX_BACKUP_UNCOMPRESSED_BYTES) throw new Error("백업 데이터가 너무 큽니다.");
  zipFiles["manifest.json"] = manifestBytes;
  const archive = zipSync(zipFiles, { level: 1 });
  if (archive.byteLength > MAX_BACKUP_FILE_BYTES) {
    throw new Error("생성된 ZIP이 100MB를 넘습니다. 이미지가 많은 경우 일부 이미지를 정리한 뒤 다시 백업해 주세요.");
  }
  return archive;
}

function preflightZip(bytes: Uint8Array): Set<string> {
  if (bytes.byteLength < 22 || bytes.byteLength > MAX_BACKUP_FILE_BYTES) throw new Error("ZIP 파일 크기가 지원 범위를 벗어났습니다.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const read16 = (offset: number) => view.getUint16(offset, true);
  const read32 = (offset: number) => view.getUint32(offset, true);
  const minSearchOffset = Math.max(0, bytes.byteLength - 65_557);
  let endRecord = -1;
  for (let offset = bytes.byteLength - 22; offset >= minSearchOffset; offset -= 1) {
    if (read32(offset) === 0x06054b50) {
      endRecord = offset;
      break;
    }
  }
  if (endRecord < 0) throw new Error("완료 레코드를 찾을 수 없는 ZIP입니다.");
  const commentLength = read16(endRecord + 20);
  if (endRecord + 22 + commentLength !== bytes.byteLength) throw new Error("ZIP 끝에 알 수 없는 데이터가 있어 복원할 수 없습니다.");
  if (read16(endRecord + 4) !== 0 || read16(endRecord + 6) !== 0) throw new Error("여러 디스크로 나뉜 ZIP은 지원하지 않습니다.");
  const diskEntries = read16(endRecord + 8);
  const totalEntries = read16(endRecord + 10);
  const centralSize = read32(endRecord + 12);
  const centralOffset = read32(endRecord + 16);
  if (diskEntries !== totalEntries || totalEntries < 1 || totalEntries > MAX_ZIP_ENTRIES) throw new Error("ZIP 항목 수가 지원 범위를 벗어났습니다.");
  if (centralOffset + centralSize !== endRecord) throw new Error("ZIP 디렉터리 구조가 올바르지 않습니다.");

  const names = new Set<string>();
  const localRanges: Array<{ start: number; end: number }> = [];
  let cursor = centralOffset;
  let totalExpanded = 0;
  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > endRecord || read32(cursor) !== 0x02014b50) throw new Error("ZIP 파일 목록이 손상되었습니다.");
    const flags = read16(cursor + 8);
    const method = read16(cursor + 10);
    const crc = read32(cursor + 16);
    const compressedSize = read32(cursor + 20);
    const expandedSize = read32(cursor + 24);
    const nameLength = read16(cursor + 28);
    const extraLength = read16(cursor + 30);
    const entryCommentLength = read16(cursor + 32);
    const localOffset = read32(cursor + 42);
    const next = cursor + 46 + nameLength + extraLength + entryCommentLength;
    if (next > endRecord || nameLength < 1 || nameLength > 200) throw new Error("ZIP 경로 길이가 올바르지 않습니다.");
    if (flags & 0x0001 || flags & 0x0008 || flags & ~0x0806) throw new Error("암호화·분할 압축 등 지원하지 않는 ZIP 기능이 포함되어 있습니다.");
    if (method !== 0 && method !== 8) throw new Error("지원하지 않는 ZIP 압축 방식입니다.");
    if ([compressedSize, expandedSize, localOffset].some(size => size === 0xffffffff)) throw new Error("ZIP64 형식은 지원하지 않습니다.");
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength);
    if (nameBytes.some(byte => byte > 0x7f)) throw new Error("ZIP 경로는 표준 ASCII 이름만 허용합니다.");
    const name = String.fromCharCode(...nameBytes);
    if (!(name === "manifest.json" || STATIC_FILES.includes(name as typeof STATIC_FILES[number]) || /^images\/[0-9]{6}\.bin$/.test(name))) {
      throw new Error("허용되지 않은 ZIP 경로가 포함되어 있습니다.");
    }
    if (names.has(name)) throw new Error("중복된 ZIP 경로가 포함되어 있습니다.");
    names.add(name);
    if (expandedSize > MAX_METADATA_FILE_BYTES && !name.startsWith("images/")) throw new Error("ZIP 안의 문서가 너무 큽니다.");
    if (name.startsWith("images/") && expandedSize > MAX_BACKUP_IMAGE_BYTES) throw new Error("ZIP 안의 이미지가 12MB를 넘습니다.");
    if (expandedSize > 0 && (compressedSize === 0 || expandedSize / compressedSize > 1000)) throw new Error("비정상적인 압축률의 ZIP 항목이 포함되어 있습니다.");
    totalExpanded += expandedSize;
    if (totalExpanded > MAX_BACKUP_UNCOMPRESSED_BYTES) throw new Error("ZIP 압축 해제 데이터가 180MB를 넘습니다.");

    if (localOffset + 30 > centralOffset || read32(localOffset) !== 0x04034b50) throw new Error("ZIP 로컬 파일 헤더가 올바르지 않습니다.");
    const localFlags = read16(localOffset + 6);
    const localMethod = read16(localOffset + 8);
    const localCrc = read32(localOffset + 14);
    const localCompressed = read32(localOffset + 18);
    const localExpanded = read32(localOffset + 22);
    const localNameLength = read16(localOffset + 26);
    const localExtraLength = read16(localOffset + 28);
    const localNameStart = localOffset + 30;
    const dataStart = localNameStart + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (localFlags !== flags || localMethod !== method || localCrc !== crc || localCompressed !== compressedSize || localExpanded !== expandedSize) {
      throw new Error("ZIP 헤더의 파일 크기나 검사 정보가 일치하지 않습니다.");
    }
    if (localNameLength !== nameLength || dataStart > centralOffset || dataEnd > centralOffset) throw new Error("ZIP 로컬 파일 경로가 올바르지 않습니다.");
    const localName = bytes.subarray(localNameStart, localNameStart + localNameLength);
    if (localName.some(byte => byte > 0x7f) || String.fromCharCode(...localName) !== name) throw new Error("ZIP 파일 경로가 서로 일치하지 않습니다.");
    localRanges.push({ start: localOffset, end: dataEnd });
    cursor = next;
  }
  if (cursor !== centralOffset + centralSize) throw new Error("ZIP 디렉터리 끝 위치가 올바르지 않습니다.");
  localRanges.sort((a, b) => a.start - b.start);
  let expectedOffset = 0;
  for (const range of localRanges) {
    if (range.start !== expectedOffset || range.end < range.start) throw new Error("ZIP에 숨겨진 데이터나 겹치는 파일 구간이 있습니다.");
    expectedOffset = range.end;
  }
  if (expectedOffset !== centralOffset) throw new Error("ZIP 항목 사이에 예상하지 못한 데이터가 있습니다.");
  return names;
}

function parseJsonFile(files: Record<string, Uint8Array>, path: string): unknown {
  const content = files[path];
  if (!content) throw new Error(`${path} 파일이 ZIP에 없습니다.`);
  try {
    return JSON.parse(strFromU8(content)) as unknown;
  } catch {
    throw new Error(`${path} 파일의 JSON 내용을 읽을 수 없습니다.`);
  }
}

export async function parseWorldbuildingBackup(bytes: Uint8Array): Promise<ParsedWorldbuildingBackup> {
  const safeNames = preflightZip(bytes);
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error("ZIP 압축을 풀 수 없습니다. 파일이 손상되었을 수 있습니다.");
  }
  const actualNames = Object.keys(files);
  if (actualNames.length !== safeNames.size || actualNames.some(name => !safeNames.has(name))) throw new Error("ZIP의 실제 파일 목록이 헤더와 일치하지 않습니다.");

  const manifestValue = parseJsonFile(files, "manifest.json");
  if (!hasExactKeys(manifestValue, ["format", "version", "appVersion", "createdAt", "counts", "files", "images"])) throw new Error("백업 manifest 형식이 올바르지 않습니다.");
  const manifest = manifestValue as unknown as BackupManifest;
  if (manifest.format !== WORLDBUILDING_BACKUP_FORMAT || manifest.version !== WORLDBUILDING_BACKUP_VERSION) {
    throw new Error("이 백업의 형식 또는 버전은 현재 앱에서 지원하지 않습니다.");
  }
  if (typeof manifest.appVersion !== "string" || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(manifest.appVersion)) throw new Error("백업을 만든 앱 버전 정보가 올바르지 않습니다.");
  if (typeof manifest.createdAt !== "string" || !Number.isFinite(Date.parse(manifest.createdAt))) throw new Error("백업 생성 시각이 올바르지 않습니다.");
  if (!isRecord(manifest.files) || !Array.isArray(manifest.images) || manifest.images.length > MAX_BACKUP_IMAGES) throw new Error("백업 파일 목록이 올바르지 않습니다.");
  if (!hasExactKeys(manifest.counts, ["chats", "wiki", "images"])) throw new Error("백업 요약 정보가 없습니다.");

  const listedPaths = Object.keys(manifest.files);
  if (listedPaths.length !== safeNames.size - 1 || !listedPaths.every(path => safeNames.has(path))) throw new Error("manifest의 파일 목록이 ZIP 내용과 다릅니다.");
  let manifestExpandedTotal = 0;
  for (const path of listedPaths) {
    if (!(path === "chats.json" || path === "wiki.json" || path === "settings.json" || /^images\/[0-9]{6}\.bin$/.test(path))) {
      throw new Error("manifest에 허용되지 않은 경로가 있습니다.");
    }
    const record = manifest.files[path];
    const content = files[path];
    if (!hasExactKeys(record, ["size", "sha256"]) || !Number.isInteger(record.size) || typeof record.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(record.sha256)) {
      throw new Error("manifest 파일 검사 정보가 올바르지 않습니다.");
    }
    if (!content || record.size !== content.byteLength || await sha256(content) !== record.sha256) {
      throw new Error("ZIP 안의 파일 검사 정보가 일치하지 않습니다. 손상된 백업일 수 있습니다.");
    }
    manifestExpandedTotal += content.byteLength;
  }
  if (!files["manifest.json"] || manifestExpandedTotal + files["manifest.json"].byteLength > MAX_BACKUP_UNCOMPRESSED_BYTES) {
    throw new Error("ZIP 압축 해제 데이터가 지원 크기를 넘습니다.");
  }
  for (const required of STATIC_FILES) if (!files[required]) throw new Error(`${required} 파일이 ZIP에 없습니다.`);

  const rawChats = parseJsonFile(files, "chats.json");
  const rawWiki = parseJsonFile(files, "wiki.json");
  if (!hasStrictChatSchema(rawChats) || !hasStrictWikiSchema(rawWiki)) throw new Error("채팅 또는 위키 데이터의 필수 필드·형식이 올바르지 않습니다.");
  const chats = parseWorldChatsData(rawChats);
  const wiki = parseWorldWikiData(rawWiki);
  const settings = parseJsonFile(files, "settings.json");
  if (!chats || !wiki) throw new Error("채팅 또는 위키 데이터 구조를 확인할 수 없습니다.");
  if (!hasExactKeys(settings, ["theme"]) || (settings.theme !== "light" && settings.theme !== "dark")) throw new Error("테마 설정이 올바르지 않습니다.");
  const canonicalChats = [...rawChats as WorldChat[]]
    .map(chat => ({ ...chat, settingHistory: chat.settingHistory ?? [] }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const canonicalWiki = (rawWiki as WikiPage[]).map(page => ({ ...page, sourceMessageIds: page.sourceMessageIds ?? [] }));
  if (stableJson(chats) !== stableJson(canonicalChats) || stableJson(wiki) !== stableJson(canonicalWiki)) {
    throw new Error("채팅 또는 위키 자료를 정규화하지 않고 그대로 복원할 수 없습니다.");
  }
  if (chats.reduce((total, chat) => total + chat.messages.length, 0) > 100_000) throw new Error("채팅 메시지가 너무 많아 안전하게 복원할 수 없습니다.");
  ensureWorldReferences(chats, wiki);
  if (manifest.counts.chats !== chats.length || manifest.counts.wiki !== wiki.length || manifest.counts.images !== manifest.images.length) {
    throw new Error("manifest의 자료 개수가 실제 내용과 다릅니다.");
  }

  const imageIds = new Set<string>();
  const imagePaths = new Set<string>();
  const images: BackupImage[] = [];
  for (let index = 0; index < manifest.images.length; index += 1) {
    const item = manifest.images[index] as unknown;
    if (!hasExactKeys(item, ["id", "path", "mimeType", "size"]) || typeof item.id !== "string" || !item.id.trim() || item.id.length > 200
      || typeof item.path !== "string" || !/^images\/[0-9]{6}\.bin$/.test(item.path)
      || (item.mimeType !== "image/jpeg" && item.mimeType !== "image/png" && item.mimeType !== "image/webp")
      || !Number.isInteger(item.size)) throw new Error("백업 이미지 정보가 올바르지 않습니다.");
    const expectedPath = `images/${String(index + 1).padStart(6, "0")}.bin`;
    if (item.path !== expectedPath || imageIds.has(item.id) || imagePaths.has(item.path)) throw new Error("백업 이미지 경로가 중복되거나 순서가 올바르지 않습니다.");
    const imageBytes = files[item.path];
    if (!imageBytes || imageBytes.byteLength !== item.size || imageBytes.byteLength > MAX_BACKUP_IMAGE_BYTES) throw new Error("백업 이미지 크기가 올바르지 않습니다.");
    const detectedMime = imageMimeFromBytes(imageBytes);
    if (!detectedMime || detectedMime !== item.mimeType) throw new Error("백업 이미지 내용과 파일 형식이 일치하지 않습니다.");
    imageIds.add(item.id);
    imagePaths.add(item.path);
    images.push({ id: item.id, mimeType: detectedMime, bytes: imageBytes });
  }
  const references = referencedImageIds(wiki);
  if (references.size !== imageIds.size || [...references].some(id => !imageIds.has(id))) throw new Error("위키 문서의 원본·편집 이미지가 ZIP에 모두 포함되어 있지 않습니다.");
  if (listedPaths.length !== STATIC_FILES.length + imagePaths.size) throw new Error("manifest의 이미지 항목 수가 ZIP 내용과 다릅니다.");

  return { chats, wiki, theme: settings.theme, images, createdAt: manifest.createdAt, appVersion: manifest.appVersion };
}
