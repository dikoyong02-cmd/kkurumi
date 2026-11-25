import { useEffect, useRef, useState } from "react";
import { Archive, Check, Download, FolderOpen, LoaderCircle, ShieldCheck, Upload, X } from "lucide-react";
import {
  createWorldbuildingBackup,
  MAX_BACKUP_FILE_BYTES,
  parseWorldbuildingBackup,
  validateBackupImagesLocally,
  type BackupImage,
  type ParsedWorldbuildingBackup,
} from "@/lib/worldbuilding-backup";
import { restoreWorldbuildingBackup } from "@/lib/worldbuilding-backup-restore";
import { THEME_STORAGE_KEY, type ThemePreference } from "@/lib/theme-storage";
import { getWikiImage } from "@/lib/wiki-image-storage";
import { readWorldChatsForBackup } from "@/lib/worldbuilding-storage";
import { readWorldWiki } from "@/lib/worldbuilding-wiki";

interface WorldbuildingBackupDialogProps {
  onClose: () => void;
  onRestored: () => void;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function readTheme(): ThemePreference {
  const value = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (value === null || value === "light") return "light";
  if (value === "dark") return "dark";
  throw new Error("저장된 테마 설정이 올바르지 않아 백업을 중단했습니다.");
}

async function collectLocalBackup() {
  const chats = readWorldChatsForBackup();
  const wikiStore = readWorldWiki();
  if (!wikiStore.writable) throw new Error("위키 저장 데이터를 안전하게 읽을 수 없어 백업을 만들지 않았습니다.");
  const wiki = wikiStore.entries;
  const imageIds = [...new Set(wiki.flatMap(page => [page.originalImageId, page.editedImageId].filter((id): id is string => Boolean(id))))];
  const images: BackupImage[] = [];
  for (const id of imageIds) {
    const blob = await getWikiImage(id);
    if (!blob) throw new Error("위키에서 사용 중인 이미지를 찾지 못해 백업을 중단했습니다.");
    const mimeType = blob.type;
    if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") {
      throw new Error("원본 또는 편집 이미지의 형식을 확인할 수 없어 백업을 중단했습니다.");
    }
    images.push({ id, mimeType, bytes: new Uint8Array(await blob.arrayBuffer()) });
  }
  return { chats, wiki, theme: readTheme(), images };
}

export default function WorldbuildingBackupDialog({ onClose, onRestored }: WorldbuildingBackupDialogProps) {
  const dialogWindow = useRef<HTMLElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [operation, setOperation] = useState<"idle" | "export" | "import" | "restore">("idle");
  const [parsedBackup, setParsedBackup] = useState<ParsedWorldbuildingBackup | null>(null);
  const [fileName, setFileName] = useState("");
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restoreComplete, setRestoreComplete] = useState(false);
  const busy = operation !== "idle";

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogWindow.current?.focus();
    return () => previouslyFocused?.focus();
  }, []);

  async function handleExport() {
    setError(null);
    setNotice(null);
    setOperation("export");
    try {
      const localData = await collectLocalBackup();
      await validateBackupImagesLocally(localData.images);
      const archive = await createWorldbuildingBackup(localData);
      const copy = archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([copy], { type: "application/zip" }));
      const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `worldseed-backup-${date}.zip`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setNotice(`ZIP 백업을 만들었어요. (${formatBytes(archive.byteLength)})`);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setOperation("idle");
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setError(null);
    setNotice(null);
    setParsedBackup(null);
    setRestoreConfirmed(false);
    setFileName(file.name);
    if (!file.name.toLowerCase().endsWith(".zip")) {
      setError(".zip 파일을 선택해 주세요.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_BACKUP_FILE_BYTES) {
      setError("ZIP 파일은 100MB 이하만 확인할 수 있습니다.");
      return;
    }

    setOperation("import");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = await parseWorldbuildingBackup(bytes);
      await validateBackupImagesLocally(parsed.images);
      setParsedBackup(parsed);
      setNotice("백업 검증을 마쳤어요. 아래 내용을 확인한 다음 복원을 선택해 주세요.");
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setOperation("idle");
    }
  }

  async function handleRestore() {
    if (!parsedBackup || !restoreConfirmed) return;
    setError(null);
    setNotice(null);
    setOperation("restore");
    try {
      const result = await restoreWorldbuildingBackup(parsedBackup);
      setRestoreComplete(true);
      setNotice(result.cleanupWarning
        ? "복원은 완료했지만 일부 이전 이미지 정리가 미뤄졌어요. 잠시 후 앱을 다시 열게요."
        : "복원을 완료했어요. 저장된 채팅과 위키를 다시 불러옵니다.");
      window.setTimeout(onRestored, 900);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setOperation("idle");
    }
  }

  function handleClose() {
    if (!busy && !restoreComplete) onClose();
  }

  return (
    <div className="backup-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) handleClose(); }}>
      <section
        ref={dialogWindow}
        className="backup-dialog-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-dialog-title"
        tabIndex={-1}
        onKeyDown={event => {
          if (event.key === "Escape") {
            handleClose();
            return;
          }
          if (event.key !== "Tab") return;
          const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled):not([type='hidden']):not(.backup-file-input)"));
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (!first || !last) {
            event.preventDefault();
          } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <header className="backup-dialog-titlebar">
          <span className="backup-window-mark"><Archive size={15} /></span>
          <h2 id="backup-dialog-title">자료_백업.exe</h2>
          <button type="button" className="backup-close-button" aria-label="백업 창 닫기" disabled={busy || restoreComplete} onClick={handleClose}><X size={16} /></button>
        </header>

        <div className="backup-dialog-body">
          <div className="backup-intro">
            <strong>이 브라우저의 창작 자료를 보관해요.</strong>
            <p>채팅 기록·설정·마인드맵 옵션, 주제 목록과 기존 위키·인물표, 원본·편집 이미지, 테마를 한 개의 ZIP으로 묶습니다.</p>
          </div>

          <div className="backup-scope-grid" aria-label="백업에 포함되는 자료">
            <span><Check size={13} /> 채팅과 누적 기억</span>
            <span><Check size={13} /> 주제 돌림판 목록</span>
            <span><Check size={13} /> 이전 위키·인물표 자료</span>
            <span><Check size={13} /> 원본·편집 사진</span>
            <span><Check size={13} /> 라이트·다크 테마</span>
          </div>

          <div className="backup-privacy-note">
            <ShieldCheck size={16} />
            <span>ZIP 생성·검사는 이 브라우저에서만 진행하며 채팅·이미지를 서버로 보내지 않아요. ZIP 최대 크기는 100MB입니다.</span>
          </div>

          <div className="backup-actions">
            <button type="button" className="backup-primary-button" onClick={() => void handleExport()} disabled={busy}>
              {operation === "export" ? <LoaderCircle className="backup-spinner" size={16} /> : <Download size={16} />}
              ZIP 백업 만들기
            </button>
            <button type="button" className="backup-secondary-button" onClick={() => fileInput.current?.click()} disabled={busy}>
              {operation === "import" ? <LoaderCircle className="backup-spinner" size={16} /> : <FolderOpen size={16} />}
              ZIP 파일 확인
            </button>
            <input
              ref={fileInput}
              className="backup-file-input"
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              aria-label="복원할 ZIP 백업 파일 선택"
              onChange={event => void handleFileChange(event)}
            />
          </div>

          {error && <div className="backup-message backup-error" role="alert">{error}</div>}
          {notice && <div className={`backup-message ${restoreComplete ? "backup-success" : "backup-info"}`} role="status">{notice}</div>}

          {parsedBackup && (
            <section className="backup-restore-preview" aria-labelledby="backup-preview-title">
              <div className="backup-preview-heading">
                <div><h3 id="backup-preview-title">복원 미리보기</h3><p>{fileName}</p></div>
                <span>{parsedBackup.theme === "dark" ? "다크 테마" : "라이트 테마"}</span>
              </div>
              <div className="backup-counts">
                <div><strong>{parsedBackup.chats.length}</strong><span>채팅</span></div>
                <div><strong>{parsedBackup.wiki.length}</strong><span>이전 위키 문서</span></div>
                <div><strong>{parsedBackup.images.length}</strong><span>이미지</span></div>
              </div>
              <p className="backup-created-at">백업 생성: {new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(parsedBackup.createdAt))} · 앱 버전 {parsedBackup.appVersion}</p>

              <div className="backup-replace-warning">
                복원하면 이 브라우저의 현재 채팅·주제 목록·이전 위키 자료·사진·테마가 ZIP 내용으로 교체됩니다. 다른 기기의 자료는 바뀌지 않습니다.
              </div>
              <label className="backup-confirm-label">
                <input type="checkbox" checked={restoreConfirmed} disabled={busy || restoreComplete} onChange={event => setRestoreConfirmed(event.target.checked)} />
                현재 브라우저의 자료를 백업 내용으로 바꾸는 것에 동의합니다.
              </label>
              <div className="backup-restore-actions">
                <button type="button" className="backup-secondary-button" onClick={() => void handleExport()} disabled={busy || restoreComplete}>
                  {operation === "export" ? <LoaderCircle className="backup-spinner" size={15} /> : <Download size={15} />}
                  먼저 현재 자료 백업
                </button>
                <button type="button" className="backup-primary-button restore-apply-button" onClick={() => void handleRestore()} disabled={!restoreConfirmed || busy || restoreComplete}>
                  {operation === "restore" ? <LoaderCircle className="backup-spinner" size={15} /> : <Upload size={15} />}
                  {operation === "restore" ? "복원 중" : "복원 적용"}
                </button>
              </div>
            </section>
          )}
        </div>
      </section>
    </div>
  );
}
