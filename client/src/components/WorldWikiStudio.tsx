import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BookOpen, Download, FileText, Plus, Search, UserRound } from "lucide-react";
import WikiImageEditor from "@/components/WikiImageEditor";
import WikiPageEditor from "@/components/WikiPageEditor";
import { deleteWikiImage, getWikiImage, putWikiImage } from "@/lib/wiki-image-storage";
import {
  createWikiPage,
  readWorldWiki,
  resetWorldWikiStore,
  saveWorldWikiForWorld,
  WORLD_WIKI_FLUSH_EVENT,
  wikiPageTypeLabels,
  WIKI_PAGE_TYPES,
  type CharacterFieldKey,
  type WikiPage,
  type WikiPageType,
  type WikiStoreIssue,
  type WorldWikiFlushDetail,
} from "@/lib/worldbuilding-wiki";
import type { WorldMessage } from "@/lib/worldbuilding-storage";
import "./WorldWikiStudio.css";

type WorldWikiStudioProps = {
  worldId: string;
  worldTitle: string;
  messages: WorldMessage[];
  onOpenMessage: (messageId: string) => void;
};

type WikiFilter = "all" | "character" | "documents";
type SaveStatus = "saved" | "saving" | "failed";

const storeIssueMessages: Record<WikiStoreIssue, string> = {
  corrupt: "위키 저장 데이터가 손상된 것 같아요. 원문을 먼저 내려받아 확인한 뒤에만 초기화할 수 있습니다.",
  partial: "일부 위키 문서를 읽지 못했어요. 원문을 내려받기 전에는 저장이나 삭제를 하지 않습니다.",
  unavailable: "이 브라우저의 로컬 저장소를 사용할 수 없어 위키를 편집할 수 없습니다.",
};

export default function WorldWikiStudio({ worldId, worldTitle, messages, onOpenMessage }: WorldWikiStudioProps) {
  const [initialStore] = useState(() => readWorldWiki());
  const [entries, setEntries] = useState<WikiPage[]>(initialStore.entries);
  const [storeWritable, setStoreWritable] = useState(initialStore.writable);
  const [storeIssue, setStoreIssue] = useState<WikiStoreIssue | null>(initialStore.issue);
  const [rawBackup, setRawBackup] = useState<string | null>(initialStore.raw);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [filter, setFilter] = useState<WikiFilter>("all");
  const [searchText, setSearchText] = useState("");
  const [sourceSearchText, setSourceSearchText] = useState("");
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [newPageType, setNewPageType] = useState<WikiPageType>("note");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [showingOriginal, setShowingOriginal] = useState(false);
  const [editingSource, setEditingSource] = useState<Blob | null>(null);
  const [editingOriginalId, setEditingOriginalId] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingOriginalIdRef = useRef<string | null>(null);
  const pendingPagesRef = useRef<WikiPage[] | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const worldEntries = useMemo(() => entries.filter(entry => entry.worldId === worldId), [entries, worldId]);
  const characters = useMemo(() => worldEntries.filter(entry => entry.type === "character"), [worldEntries]);
  const documents = useMemo(() => worldEntries.filter(entry => entry.type !== "character"), [worldEntries]);
  const selectedPage = worldEntries.find(entry => entry.id === selectedPageId) ?? null;
  const sourceMessages = useMemo(() => {
    const available = messages.filter(message => message.kind !== "summary" && message.kind !== "handoff");
    const query = sourceSearchText.trim().toLocaleLowerCase("ko-KR");
    return (query
      ? available.filter(message => message.content.toLocaleLowerCase("ko-KR").includes(query))
      : available
    ).slice(-80);
  }, [messages, sourceSearchText]);
  const visibleEntries = useMemo(() => {
    const query = searchText.trim().toLocaleLowerCase("ko-KR");
    return worldEntries.filter(entry => {
      const matchesFilter = filter === "all" || (filter === "character" ? entry.type === "character" : entry.type !== "character");
      const searchableText = [entry.title, entry.summary, ...entry.tags].join(" ").toLocaleLowerCase("ko-KR");
      return matchesFilter && (!query || searchableText.includes(query));
    });
  }, [worldEntries, filter, searchText]);

  const cancelPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const queueSave = useCallback((next: WikiPage[]) => {
    if (!storeWritable) return;
    setEntries(next);
    pendingPagesRef.current = next;
    setSaveStatus("saving");
    cancelPendingSave();
    saveTimerRef.current = window.setTimeout(() => {
      const pending = pendingPagesRef.current;
      saveTimerRef.current = null;
      if (!pending) return;
      if (saveWorldWikiForWorld(worldId, pending)) {
        pendingPagesRef.current = null;
        setSaveStatus("saved");
      } else {
        setSaveStatus("failed");
      }
    }, 280);
  }, [cancelPendingSave, storeWritable]);

  const flushPendingSave = useCallback(() => {
    cancelPendingSave();
    const pending = pendingPagesRef.current;
    if (!pending) return true;
    if (saveWorldWikiForWorld(worldId, pending)) {
      pendingPagesRef.current = null;
      setSaveStatus("saved");
      return true;
    } else {
      setSaveStatus("failed");
      return false;
    }
  }, [cancelPendingSave, worldId]);

  const handleStudioBlur = useCallback((event: React.FocusEvent<HTMLElement>) => {
    const nextTarget = event.relatedTarget;
    if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) flushPendingSave();
  }, [flushPendingSave]);

  const saveImmediately = useCallback((next: WikiPage[]) => {
    if (!storeWritable) return false;
    cancelPendingSave();
    if (!saveWorldWikiForWorld(worldId, next)) {
      setSaveStatus("failed");
      return false;
    }
    pendingPagesRef.current = null;
    setEntries(next);
    setSaveStatus("saved");
    return true;
  }, [cancelPendingSave, storeWritable, worldId]);

  useEffect(() => {
    const flushOnPageHide = () => { flushPendingSave(); };
    const flushOnHidden = () => {
      if (document.visibilityState === "hidden") flushPendingSave();
    };
    const handleRequestedFlush = (event: Event) => {
      const detail = (event as CustomEvent<WorldWikiFlushDetail>).detail;
      if (detail?.worldId === worldId) detail.success = flushPendingSave();
    };
    window.addEventListener("pagehide", flushOnPageHide);
    document.addEventListener("visibilitychange", flushOnHidden);
    window.addEventListener(WORLD_WIKI_FLUSH_EVENT, handleRequestedFlush);
    return () => {
      window.removeEventListener("pagehide", flushOnPageHide);
      document.removeEventListener("visibilitychange", flushOnHidden);
      window.removeEventListener(WORLD_WIKI_FLUSH_EVENT, handleRequestedFlush);
    };
  }, [flushPendingSave, worldId]);

  useEffect(() => () => {
    cancelPendingSave();
    // Never write a whole-store snapshot while unmounting: another world may have been deleted.
    pendingPagesRef.current = null;
    const pendingImageId = pendingOriginalIdRef.current;
    if (pendingImageId) void deleteWikiImage(pendingImageId).catch(() => undefined);
  }, [cancelPendingSave]);

  const updatePage = (pageId: string, patch: Partial<WikiPage>) => {
    if (!storeWritable) return;
    const next = entries.map(entry => entry.id === pageId
      ? { ...entry, ...patch, updatedAt: new Date().toISOString() }
      : entry);
    queueSave(next);
  };

  const createPage = (type: WikiPageType) => {
    if (!storeWritable) return;
    const nextPage = createWikiPage(worldId, type);
    queueSave([nextPage, ...entries]);
    setSelectedPageId(nextPage.id);
    setSearchText("");
    setShowingOriginal(false);
    setFilter(type === "character" ? "character" : "all");
    setPhotoError("");
  };

  const downloadRawBackup = () => {
    if (!rawBackup) return;
    const url = URL.createObjectURL(new Blob([rawBackup], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "worldseed-wiki-backup.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const resetDamagedStore = () => {
    if (!window.confirm("위키 데이터를 초기화할까요? 먼저 JSON 백업을 내려받았는지 확인해 주세요. 초기화한 기록은 복구할 수 없습니다.")) return;
    if (!resetWorldWikiStore()) {
      setSaveStatus("failed");
      return;
    }
    setEntries([]);
    setSelectedPageId(null);
    setRawBackup(null);
    setStoreIssue(null);
    setStoreWritable(true);
    setSaveStatus("saved");
  };

  const cancelImageEditor = useCallback(() => {
    const pendingOriginalId = pendingOriginalIdRef.current;
    pendingOriginalIdRef.current = null;
    setEditingOriginalId(null);
    setEditingSource(null);
    if (pendingOriginalId) void deleteWikiImage(pendingOriginalId).catch(() => undefined);
  }, []);

  const openEditorWithFile = async (file: File) => {
    if (!selectedPage || !storeWritable) return;
    if (!new Set(["image/jpeg", "image/png", "image/webp"]).has(file.type.toLowerCase())) {
      setPhotoError("JPG, PNG, WebP 형식의 이미지 파일만 사용할 수 있습니다.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError("이미지는 최대 10MB까지 사용할 수 있습니다.");
      return;
    }
    if ((selectedPage.originalImageId || selectedPage.editedImageId) && !window.confirm("새 파일을 원본 이미지로 교체할까요? 기존 원본과 편집본은 새 파일을 저장한 뒤 제거됩니다.")) return;

    setPhotoError("");
    setImageBusy(true);
    try {
      const originalId = await putWikiImage(file);
      pendingOriginalIdRef.current = originalId;
      setEditingOriginalId(originalId);
      setEditingSource(file);
    } catch {
      setPhotoError("원본 이미지를 이 브라우저에 저장하지 못했습니다. 저장 공간이나 권한을 확인해 주세요.");
    } finally {
      setImageBusy(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) void openEditorWithFile(file);
  };

  const editExistingImage = async () => {
    if (!selectedPage || !storeWritable) return;
    const sourceId = selectedPage.editedImageId ?? selectedPage.originalImageId;
    if (!sourceId) return;
    setPhotoError("");
    setImageBusy(true);
    try {
      const blob = await getWikiImage(sourceId);
      if (!blob) throw new Error("missing-image");
      setEditingOriginalId(null);
      setEditingSource(blob);
    } catch {
      setPhotoError("저장된 이미지를 열지 못했어요. 이 브라우저의 이미지 저장소를 확인해 주세요.");
    } finally {
      setImageBusy(false);
    }
  };

  const applyImageEdit = async (edited: Blob) => {
    if (!selectedPage || !storeWritable) return false;
    setImageBusy(true);
    let editedId: string | null = null;
    try {
      editedId = await putWikiImage(edited);
      const replacementOriginal = editingOriginalId ?? selectedPage.originalImageId;
      const next = entries.map(entry => entry.id === selectedPage.id
        ? {
            ...entry,
            originalImageId: replacementOriginal,
            editedImageId: editedId,
            updatedAt: new Date().toISOString(),
          }
        : entry);
      if (!saveImmediately(next)) {
        void deleteWikiImage(editedId).catch(() => undefined);
        return false;
      }

      const oldImageIds = editingOriginalId
        ? [selectedPage.originalImageId, selectedPage.editedImageId]
        : [selectedPage.editedImageId];
      for (const oldId of oldImageIds) {
        if (oldId && oldId !== replacementOriginal && oldId !== editedId) {
          void deleteWikiImage(oldId).catch(() => setPhotoError("새 이미지는 저장했지만 이전 사진 일부를 정리하지 못했습니다."));
        }
      }
      pendingOriginalIdRef.current = null;
      setEditingOriginalId(null);
      setEditingSource(null);
      setPhotoError("");
      return true;
    } catch {
      if (editedId) void deleteWikiImage(editedId).catch(() => undefined);
      setPhotoError("편집 이미지를 브라우저에 저장하지 못했습니다. 저장 공간을 확인해 주세요.");
      return false;
    } finally {
      setImageBusy(false);
    }
  };

  const resetEditedImage = () => {
    if (!selectedPage?.editedImageId || !storeWritable) return;
    if (!window.confirm("편집본을 초기화하고 원본 이미지로 되돌릴까요?")) return;
    const oldEditedId = selectedPage.editedImageId;
    const next = entries.map(entry => entry.id === selectedPage.id
      ? { ...entry, editedImageId: null, updatedAt: new Date().toISOString() }
      : entry);
    if (!saveImmediately(next)) return;
    setShowingOriginal(false);
    void deleteWikiImage(oldEditedId).catch(() => setPhotoError("편집본을 목록에서 제거했지만 브라우저 저장소 일부를 정리하지 못했습니다."));
  };

  const removeImages = () => {
    if (!selectedPage || !storeWritable || (!selectedPage.originalImageId && !selectedPage.editedImageId)) return;
    if (!window.confirm("이 인물의 원본과 편집 이미지를 모두 제거할까요?")) return;
    const imageIds = [selectedPage.originalImageId, selectedPage.editedImageId].filter((id): id is string => Boolean(id));
    const next = entries.map(entry => entry.id === selectedPage.id
      ? { ...entry, originalImageId: null, editedImageId: null, updatedAt: new Date().toISOString() }
      : entry);
    if (!saveImmediately(next)) return;
    setShowingOriginal(false);
    setPhotoError("");
    void Promise.all(imageIds.map(id => deleteWikiImage(id))).catch(() => setPhotoError("문서에서 사진은 제거했지만 이미지 저장소 일부를 정리하지 못했습니다."));
  };

  const deletePage = () => {
    if (!selectedPage || !storeWritable) return;
    if (!window.confirm(`“${selectedPage.title || wikiPageTypeLabels[selectedPage.type]}” 문서를 삭제할까요? 인물 이미지도 함께 제거됩니다.`)) return;
    const next = entries.filter(entry => entry.id !== selectedPage.id);
    if (!saveImmediately(next)) return;
    const imageIds = [selectedPage.originalImageId, selectedPage.editedImageId].filter((id): id is string => Boolean(id));
    setSelectedPageId(null);
    setPhotoError("");
    void Promise.all(imageIds.map(id => deleteWikiImage(id))).catch(() => undefined);
  };

  const selectedImageId = selectedPage
    ? showingOriginal && selectedPage.originalImageId
      ? selectedPage.originalImageId
      : selectedPage.editedImageId ?? selectedPage.originalImageId
    : null;

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setPhotoUrl(null);
    if (!selectedImageId) {
      setPhotoLoading(false);
      return;
    }

    setPhotoLoading(true);
    void getWikiImage(selectedImageId)
      .then(blob => {
        if (cancelled) return;
        if (!blob) {
          setPhotoError("이미지 데이터가 이 브라우저에 없습니다. 원본 파일을 다시 선택해 주세요.");
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setPhotoUrl(objectUrl);
        setPhotoError("");
      })
      .catch(() => {
        if (!cancelled) setPhotoError("이미지 데이터를 불러올 수 없습니다.");
      })
      .finally(() => {
        if (!cancelled) setPhotoLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedImageId]);

  const downloadStatusLabel = saveStatus === "saving" ? "저장 중…" : saveStatus === "failed" ? "저장 실패" : "이 브라우저에 저장됨";

  return (
    <section className="wiki-studio" aria-label={`${worldTitle} 위키`} onBlurCapture={handleStudioBlur}>
      <input ref={fileInputRef} className="wiki-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} aria-label="인물 이미지 파일 선택" />

      {storeIssue && (
        <div className="wiki-store-warning" role="alert">
          <AlertTriangle size={18} />
          <div><strong>위키 저장을 보호하고 있어요</strong><p>{storeIssueMessages[storeIssue]}</p></div>
          <div className="wiki-store-recovery-actions">
            {rawBackup && <button type="button" className="wiki-button" onClick={downloadRawBackup}><Download size={14} /> JSON 백업</button>}
            {rawBackup && <button type="button" className="wiki-button wiki-button-danger" onClick={resetDamagedStore}>백업 후 초기화</button>}
          </div>
        </div>
      )}

      <header className="wiki-toolbar">
        <div className="wiki-toolbar-title">
          <span className="wiki-eyebrow"><BookOpen size={13} /> 현재 세계관</span>
          <h2>세계관 위키</h2>
          <p>{worldTitle} · 직접 기록하고 정리하는 문서 보관함</p>
        </div>
        <div className="wiki-toolbar-actions">
          <label className="wiki-create-type">
            <span>새 문서 유형</span>
            <select value={newPageType} onChange={event => setNewPageType(event.currentTarget.value as WikiPageType)} disabled={!storeWritable}>
              {WIKI_PAGE_TYPES.map(type => <option key={type} value={type}>{wikiPageTypeLabels[type]}</option>)}
            </select>
          </label>
          <button type="button" className="wiki-button wiki-button-primary" onClick={() => createPage(newPageType)} disabled={!storeWritable}>
            <Plus size={15} /> 문서 추가
          </button>
          <span className={`wiki-save-status ${saveStatus}`} role="status">{downloadStatusLabel}</span>
        </div>
      </header>

      <div className="wiki-main-layout">
        <aside className="wiki-library-pane" aria-label="위키 문서 목록">
          <div className="wiki-library-heading">
            <div><strong>문서 목록</strong><small>{worldEntries.length}개</small></div>
            <button type="button" className="wiki-icon-add" aria-label="새 인물 추가" title="새 인물 추가" onClick={() => createPage("character")} disabled={!storeWritable}><UserRound size={15} /><Plus size={11} /></button>
          </div>
          <div className="wiki-filter-tabs" role="group" aria-label="위키 문서 필터">
            <button type="button" aria-pressed={filter === "all"} className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>전체</button>
            <button type="button" aria-pressed={filter === "character"} className={filter === "character" ? "active" : ""} onClick={() => setFilter("character")}>인물</button>
            <button type="button" aria-pressed={filter === "documents"} className={filter === "documents" ? "active" : ""} onClick={() => setFilter("documents")}>문서</button>
          </div>
          <label className="wiki-search">
            <Search size={14} aria-hidden="true" />
            <input type="search" value={searchText} onChange={event => setSearchText(event.currentTarget.value)} placeholder="제목·태그 검색" aria-label="위키 문서 검색" />
          </label>
          <div className="wiki-list">
            {visibleEntries.length ? visibleEntries.map(entry => (
              <button key={entry.id} type="button" className={`wiki-list-item ${entry.id === selectedPageId ? "active" : ""}`} onClick={() => {
                cancelImageEditor();
                setSelectedPageId(entry.id);
                setShowingOriginal(false);
                setPhotoError("");
              }}>
                <span className="wiki-list-icon">{entry.type === "character" ? <UserRound size={16} /> : <FileText size={15} />}</span>
                <span className="wiki-list-copy"><strong>{entry.title || "제목 없음"}</strong><small>{wikiPageTypeLabels[entry.type]}{entry.summary ? ` · ${entry.summary}` : ""}</small></span>
              </button>
            )) : <div className="wiki-list-empty"><BookOpen size={21} /><p>{searchText ? "검색 결과가 없습니다." : "아직 문서가 없어요."}</p></div>}
          </div>
          <div className="wiki-library-footer">
            <span className="wiki-local-indicator" />이 기기에만 저장
          </div>
        </aside>

        <div className="wiki-work-pane">
          {selectedPage ? (
            <>
              <WikiPageEditor
                page={selectedPage}
                writable={storeWritable}
                photoUrl={photoUrl}
                photoLoading={photoLoading || imageBusy}
                photoError={photoError}
                showingOriginal={showingOriginal}
                onChange={patch => updatePage(selectedPage.id, patch)}
                onCharacterChange={(field: CharacterFieldKey, value: string) => updatePage(selectedPage.id, { character: { ...selectedPage.character, [field]: value } })}
                onChooseImage={() => fileInputRef.current?.click()}
                onEditImage={() => void editExistingImage()}
                onToggleOriginal={() => { setShowingOriginal(value => !value); setPhotoError(""); }}
                onResetEdited={resetEditedImage}
                onRemoveImage={removeImages}
                onDelete={deletePage}
                onFlush={flushPendingSave}
              />
              <section className="wiki-source-panel" aria-labelledby="wiki-source-heading">
                <div className="wiki-source-heading">
                  <div><span className="wiki-eyebrow">직접 연결 · 자동 추측 없음</span><h3 id="wiki-source-heading">이 문서의 출처 대화</h3><p>아래에서 근거가 된 원문을 직접 고르세요. 출처는 문서 내용과 함께 이 브라우저에 저장됩니다.</p></div>
                  <span className="wiki-source-count">{(selectedPage.sourceMessageIds ?? []).length}개 연결</span>
                </div>
                <label className="wiki-source-search">
                  <span>오래된 대화도 검색</span>
                  <input
                    type="search"
                    value={sourceSearchText}
                    onChange={event => setSourceSearchText(event.currentTarget.value)}
                    placeholder="출처 문장 일부를 입력하세요"
                    aria-label="기존 대화에서 출처 메시지 검색"
                  />
                </label>
                <label className="wiki-source-picker">
                  <span>출처 대화 선택 (최대 40개 · 기본 최근 80건)</span>
                  <select
                    multiple
                    size={Math.max(3, Math.min(7, sourceMessages.length || 3))}
                    value={(selectedPage.sourceMessageIds ?? []).filter(id => sourceMessages.some(message => message.id === id))}
                    disabled={!storeWritable || sourceMessages.length === 0}
                    aria-describedby="wiki-source-help"
                    onChange={event => {
                      const visibleIds = new Set(sourceMessages.map(message => message.id));
                      const preservedHidden = (selectedPage.sourceMessageIds ?? []).filter(id => !visibleIds.has(id));
                      const selectedVisible = [...event.currentTarget.selectedOptions].map(option => option.value);
                      updatePage(selectedPage.id, {
                        sourceMessageIds: [...new Set([...preservedHidden, ...selectedVisible])].slice(0, 40),
                      });
                    }}
                  >
                    {sourceMessages.map(message => <option key={message.id} value={message.id}>
                      {message.role === "user" ? "나" : "씨앗 도우미"} · {new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(message.createdAt))} · {message.content.replace(/\s+/g, " ").slice(0, 100)}
                    </option>)}
                  </select>
                  <small id="wiki-source-help">목록은 최근 80건이 기본이며 검색하면 이전 대화도 찾습니다. Ctrl (Mac은 Command)을 누른 채 여러 문장을 선택하고, 검색 결과에 없는 기존 연결은 아래 목록에서 해제할 수 있어요.</small>
                </label>
                {(selectedPage.sourceMessageIds ?? []).length > 0 && <ul className="wiki-source-linked-list">{(selectedPage.sourceMessageIds ?? []).map(messageId => {
                  const source = messages.find(message => message.id === messageId);
                  return <li key={messageId}><span>{source ? `${source.role === "user" ? "나" : "씨앗 도우미"} · ${source.content.replace(/\s+/g, " ").slice(0, 120)}` : "연결된 원문을 찾을 수 없음"}</span><button type="button" className="wiki-text-button" disabled={!source} onClick={() => onOpenMessage(messageId)}>원문 보기</button><button type="button" className="wiki-text-button" disabled={!storeWritable} onClick={() => updatePage(selectedPage.id, { sourceMessageIds: (selectedPage.sourceMessageIds ?? []).filter(id => id !== messageId) })}>연결 해제</button></li>;
                })}</ul>}
                {sourceMessages.length === 0 && <p className="wiki-source-empty">{sourceSearchText.trim() ? "검색 결과가 없습니다. 다른 문장으로 다시 검색해 보세요." : "연결할 대화가 아직 없습니다."}</p>}
              </section>
            </>
          ) : (
            <div className="wiki-dashboard">
              <div className="wiki-dashboard-heading">
                <span className="wiki-eyebrow">세계관 자료실 · 직접 편집</span>
                <h3>{worldTitle}</h3>
                <p>인물은 정리표로, 세계의 나머지 설정은 위키 문서로 모아보세요. AI 대화에 자동으로 전송하지 않습니다.</p>
              </div>
              <div className="wiki-stat-cards">
                <button type="button" className="wiki-stat-card" onClick={() => setFilter("character")}><UserRound size={18} /><span><strong>{characters.length}</strong><small>인물</small></span></button>
                <button type="button" className="wiki-stat-card" onClick={() => setFilter("documents")}><FileText size={18} /><span><strong>{documents.length}</strong><small>위키 문서</small></span></button>
              </div>
              <section className="wiki-character-directory" aria-labelledby="wiki-directory-heading">
                <div className="wiki-section-heading"><div><span className="wiki-eyebrow">인물 목록</span><h4 id="wiki-directory-heading">인물 정리표</h4></div><button type="button" className="wiki-button" onClick={() => createPage("character")} disabled={!storeWritable}><Plus size={14} /> 인물 추가</button></div>
                {characters.length ? (
                  <div className="wiki-directory-table-wrap">
                    <table className="wiki-directory-table">
                      <thead><tr><th scope="col">이름</th><th scope="col">역할</th><th scope="col">현재 상태</th><th scope="col">열기</th></tr></thead>
                      <tbody>{characters.map(character => (
                        <tr key={character.id}>
                          <th scope="row"><span className="wiki-character-cell"><UserRound size={15} />{character.title || "이름 없음"}</span></th>
                          <td>{character.character.role || <span className="wiki-table-empty">미입력</span>}</td>
                          <td>{character.character.status || <span className="wiki-table-empty">미입력</span>}</td>
                          <td><button type="button" className="wiki-table-open" onClick={() => { setSelectedPageId(character.id); setShowingOriginal(false); }}>편집</button></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : (
                  <div className="wiki-directory-empty"><UserRound size={22} /><p>아직 인물 기록이 없어요. 등장인물의 빈 칸부터 직접 채워보세요.</p><button type="button" className="wiki-button wiki-button-primary" onClick={() => createPage("character")} disabled={!storeWritable}><Plus size={14} /> 첫 인물 만들기</button></div>
                )}
              </section>
              <section className="wiki-quick-pages" aria-label="위키 문서 빠른 목록">
                <div className="wiki-section-heading"><div><span className="wiki-eyebrow">위키 문서</span><h4>최근 문서</h4></div></div>
                {documents.length ? documents.slice(0, 5).map(page => <button key={page.id} type="button" className="wiki-recent-page" onClick={() => setSelectedPageId(page.id)}><FileText size={15} /><span><strong>{page.title || "제목 없음"}</strong><small>{wikiPageTypeLabels[page.type]}</small></span></button>) : <p className="wiki-muted-note">장소·세력·사건 같은 문서를 추가해보세요.</p>}
              </section>
            </div>
          )}
        </div>
      </div>

      {saveStatus === "failed" && <div className="wiki-save-warning" role="alert">브라우저 저장 공간에 위키를 저장하지 못했어요. 편집 내용이 남아 있을 때 다른 곳에도 복사해 주세요.</div>}
      {editingSource && <WikiImageEditor source={editingSource} onCancel={cancelImageEditor} onApply={applyImageEdit} />}
    </section>
  );
}
