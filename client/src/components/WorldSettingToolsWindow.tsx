import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent } from "react";
import {
  AlertTriangle,
  Check,
  Clock3,
  History,
  LoaderCircle,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  X,
  Archive,
  ArchiveRestore,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import type {
  WorldChat,
  WorldMessage,
  WorldSettingHistoryEntry,
  WorldbuildingMemory,
} from "@/lib/worldbuilding-storage";
import type { ReplyLanguage } from "@shared/worldbuilding-language";
import { replyLanguageLabels } from "@shared/worldbuilding-language";
import "./WorldSettingToolsWindow.css";

type SettingToolsTab = "unresolved" | "conflicts" | "history" | "archive";
type ArchivedSetting = { id: string; text: string; archivedAt: string };
const archiveKey = (chatId: string) => `worldseed.abandoned-settings.${chatId}.v1`;
function loadArchivedSettings(chatId: string): ArchivedSetting[] { try { const data = JSON.parse(localStorage.getItem(archiveKey(chatId)) || "[]"); return Array.isArray(data) ? data.filter(x => x && typeof x.id === "string" && typeof x.text === "string") : []; } catch { return []; } }
type ReviewSource = {
  id: string;
  type: "message";
  label: string;
  text: string;
  truncated: boolean;
};
type WorldSettingToolsWindowProps = {
  chat: WorldChat;
  replyLanguage: ReplyLanguage;
  onClose: () => void;
  onMemoryChange: (memory: WorldbuildingMemory, summary: string) => void;
  onRestoreHistory: (entry: WorldSettingHistoryEntry) => void;
  onOpenMessage: (messageId: string) => void;
  onUseUnresolvedItem: (item: string) => void;
};

const MAX_MANUAL_UNRESOLVED = 30;

function formatDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function summarizeMemoryChange(entry: WorldSettingHistoryEntry) {
  const groups: Array<[string, string[]]> = [
    [
      "확정",
      entry.after.confirmed.filter(
        item => !entry.before.confirmed.includes(item)
      ),
    ],
    [
      "보류",
      entry.after.pending.filter(item => !entry.before.pending.includes(item)),
    ],
    [
      "미정",
      entry.after.unresolved.filter(
        item => !entry.before.unresolved.includes(item)
      ),
    ],
  ];
  const added = groups
    .filter(([, items]) => items.length)
    .map(([label, items]) => `${label} +${items.length}`);
  const removed = [
    entry.before.confirmed.filter(item => !entry.after.confirmed.includes(item))
      .length,
    entry.before.pending.filter(item => !entry.after.pending.includes(item))
      .length,
    entry.before.unresolved.filter(
      item => !entry.after.unresolved.includes(item)
    ).length,
  ].reduce((total, count) => total + count, 0);
  return (
    [...added, ...(removed ? [`정리 ${removed}`] : [])].join(" · ") ||
    "기억장 항목 변경"
  );
}

function closeOnBackdrop(
  event: MouseEvent<HTMLDivElement>,
  onClose: () => void
) {
  if (event.target === event.currentTarget) onClose();
}

export default function WorldSettingToolsWindow({
  chat,
  replyLanguage,
  onClose,
  onMemoryChange,
  onRestoreHistory,
  onOpenMessage,
  onUseUnresolvedItem,
}: WorldSettingToolsWindowProps) {
  const [activeTab, setActiveTab] = useState<SettingToolsTab>("unresolved");
  const [newUnresolved, setNewUnresolved] = useState("");
  const [archived, setArchived] = useState<ArchivedSetting[]>(() => loadArchivedSettings(chat.id));
  const [conflictChoices, setConflictChoices] = useState<
    Record<string, string>
  >({});
  const dialog = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const conflictReview = trpc.worldbuilding.reviewConflicts.useMutation();
  const sources = useMemo<ReviewSource[]>(() => {
    const messages = chat.messages
      .filter(
        message =>
          message.kind !== "summary" &&
          message.kind !== "handoff" &&
          message.content.trim()
      )
      .slice(-24)
      .map(message => ({
        id: `message:${message.id}`,
        type: "message" as const,
        label: `${message.role === "user" ? "내 대화" : "씨앗 도우미"} · ${formatDate(message.createdAt)}`,
        text: message.content,
        truncated: message.content.length > 1_000,
      }));
    return messages.slice(-36);
  }, [chat.messages]);
  const sourceById = useMemo(
    () => new Map(sources.map(source => [source.id, source])),
    [sources]
  );
  const history = [...(chat.settingHistory ?? [])].reverse();
  const unresolved = chat.memory.unresolved;

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const focusableSelector =
      "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        dialog.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? []
      ).filter(element => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) {
        event.preventDefault();
        dialog.current?.focus();
      } else if (
        event.shiftKey &&
        (document.activeElement === first ||
          !dialog.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !dialog.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, []);

  const addUnresolved = () => {
    const value = newUnresolved.trim();
    if (
      !value ||
      unresolved.length >= MAX_MANUAL_UNRESOLVED ||
      unresolved.includes(value)
    )
      return;
    onMemoryChange(
      { ...chat.memory, unresolved: [...unresolved, value] },
      "미정 설정을 직접 보관함에 추가"
    );
    setNewUnresolved("");
  };

  const resolveUnresolved = (index: number) => {
    const item = unresolved[index];
    if (!item || !window.confirm(`“${item}” 항목을 미정 목록에서 제거할까요? 원문은 바뀌지 않으며, 복구할 수 있도록 버려진 설정 보관함에 보존됩니다.`)) return;
    const next = unresolved.filter((_, itemIndex) => itemIndex !== index);
    const archive = [...archived, { id: crypto.randomUUID(), text: item, archivedAt: new Date().toISOString() }];
    setArchived(archive);
    try { localStorage.setItem(archiveKey(chat.id), JSON.stringify(archive)); } catch { window.alert("보관함에 저장하지 못해 미정 항목을 그대로 두었습니다."); return; }
    onMemoryChange({ ...chat.memory, unresolved: next }, "미정 설정을 버려진 설정 보관함으로 이동");
  };
  const restoreArchived = (item: ArchivedSetting) => {
    if (unresolved.includes(item.text)) { window.alert("같은 문장이 이미 미정 보관함에 있어요. 중복 복구하지 않았습니다."); return; }
    if (!window.confirm(`“${item.text}” 항목을 미정 보관함으로 복구할까요?`)) return;
    if (unresolved.length >= MAX_MANUAL_UNRESOLVED) { window.alert("미정 보관함이 가득 찼어요."); return; }
    const nextArchive = archived.filter(entry => entry.id !== item.id);
    try { localStorage.setItem(archiveKey(chat.id), JSON.stringify(nextArchive)); } catch { window.alert("보관함을 갱신하지 못했어요."); return; }
    setArchived(nextArchive);
    onMemoryChange({ ...chat.memory, unresolved: [...unresolved, item.text] }, "버려진 설정을 미정 보관함으로 복구");
  };

  const runConflictReview = async () => {
    if (sources.length < 2 || conflictReview.isPending) return;
    setConflictChoices({});
    try {
      await conflictReview.mutateAsync({
        replyLanguage,
        sources: sources.map(({ id, type, label, text }) => ({
          id,
          type,
          label,
          text: text.slice(0, 1_000),
        })),
      });
    } catch {
      // The mutation error is shown below; this review never writes to the user's settings.
    }
  };

  const selectConflictSource = (
    leftId: string,
    rightId: string,
    selectedId: string
  ) => {
    const pairId = [leftId, rightId].sort().join("|");
    setConflictChoices(current => ({ ...current, [pairId]: selectedId }));
  };

  const restore = (entry: WorldSettingHistoryEntry) => {
    if (
      !window.confirm(
        `“${formatDate(entry.changedAt)}” 변경 이전의 기억장으로 되돌릴까요? 현재 기억장은 새 이력으로 남고, 채팅 원문은 바뀌지 않습니다.`
      )
    )
      return;
    onRestoreHistory(entry);
  };

  const renderConflictSource = (sourceId: string) => {
    const source = sourceById.get(sourceId);
    if (!source)
      return (
        <p className="setting-tool-error">
          출처를 현재 자료에서 찾지 못했습니다.
        </p>
      );
    return (
      <div className="conflict-source-card">
        <strong>{source.label}</strong>
        <blockquote>{source.text.slice(0, 1_000)}</blockquote>
        {source.truncated && (
          <small>검토에는 이 출처의 앞 1,000자만 포함됐어요.</small>
        )}
        {source.type === "message" && (
          <button
            type="button"
            className="setting-tool-link"
            onClick={() => onOpenMessage(source.id.slice("message:".length))}
          >
            <MessageCircle size={13} /> 원문 대화로 이동
          </button>
        )}
      </div>
    );
  };

  const handleTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    currentTab: SettingToolsTab
  ) => {
    const order: SettingToolsTab[] = ["unresolved", "conflicts", "history"];
    const currentIndex = order.indexOf(currentTab);
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight")
      nextIndex = (currentIndex + 1) % order.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (currentIndex + order.length - 1) % order.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = order.length - 1;
    else return;
    event.preventDefault();
    const nextTab = order[nextIndex]!;
    setActiveTab(nextTab);
    document.getElementById(`setting-tab-${nextTab}`)?.focus();
  };

  return (
    <div
      className="setting-tools-backdrop"
      onMouseDown={event => closeOnBackdrop(event, onClose)}
    >
      <section
        ref={dialog}
        className="setting-tools-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby="setting-tools-title"
        aria-describedby="setting-tools-description"
        tabIndex={-1}
      >
        <header className="setting-tools-titlebar">
          <span className="setting-tools-mark">
            <Search size={15} />
          </span>
          <div>
            <strong id="setting-tools-title">세계관 설정 도구</strong>
            <small>{chat.title} · 로컬 자료 검토</small>
          </div>
          <button
            ref={closeButton}
            type="button"
            className="retro-window-close"
            aria-label="설정 도구 닫기"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </header>
        <p id="setting-tools-description" className="setting-tools-description">
          원문을 확인하고 직접 선택해요. 자동 수정이나 자동 해결은 하지
          않습니다.
        </p>
        <div
          className="setting-tools-tabs"
          role="tablist"
          aria-label="세계관 설정 도구"
        >
          <button
            type="button"
            role="tab"
            id="setting-tab-unresolved"
            aria-selected={activeTab === "unresolved"}
            tabIndex={activeTab === "unresolved" ? 0 : -1}
            aria-controls="setting-panel-unresolved"
            onClick={() => setActiveTab("unresolved")}
            onKeyDown={event => handleTabKeyDown(event, "unresolved")}
          >
            <AlertTriangle size={14} /> 미정 보관함{" "}
            <span>{unresolved.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="setting-tab-conflicts"
            aria-selected={activeTab === "conflicts"}
            tabIndex={activeTab === "conflicts" ? 0 : -1}
            aria-controls="setting-panel-conflicts"
            onClick={() => setActiveTab("conflicts")}
            onKeyDown={event => handleTabKeyDown(event, "conflicts")}
          >
            <Search size={14} /> 충돌 검토
          </button>
          <button
            type="button"
            role="tab"
            id="setting-tab-history"
            aria-selected={activeTab === "history"}
            tabIndex={activeTab === "history" ? 0 : -1}
            aria-controls="setting-panel-history"
            onClick={() => setActiveTab("history")}
            onKeyDown={event => handleTabKeyDown(event, "history")}
          >
            <History size={14} /> 변경 이력
          </button>
          <button type="button" role="tab" id="setting-tab-archive" aria-selected={activeTab === "archive"} tabIndex={activeTab === "archive" ? 0 : -1} aria-controls="setting-panel-archive" onClick={() => setActiveTab("archive")}>
            <Archive size={14} /> 버려진 설정 <span>{archived.length}</span>
          </button>
        </div>

        <div className="setting-tools-body">
          <section
            id="setting-panel-unresolved"
            role="tabpanel"
            aria-labelledby="setting-tab-unresolved"
            hidden={activeTab !== "unresolved"}
            tabIndex={0}
            className="setting-tools-panel"
          >
            <div className="setting-panel-heading">
              <span className="setting-panel-icon">
                <AlertTriangle size={16} />
              </span>
              <div>
                <h2>미정 설정 보관함</h2>
                <p>
                  이 화면을 열었을 때만 확인할 수 있어요. 대화에 자동으로
                  끼어들지 않습니다.
                </p>
              </div>
            </div>
            <form
              className="unresolved-add-form"
              onSubmit={event => {
                event.preventDefault();
                addUnresolved();
              }}
            >
              <label htmlFor="new-unresolved-item">
                확인할 질문이나 미정 설정을 직접 추가
              </label>
              <div>
                <input
                  id="new-unresolved-item"
                  value={newUnresolved}
                  onChange={event =>
                    setNewUnresolved(event.currentTarget.value)
                  }
                  maxLength={500}
                  placeholder="예: 북쪽 항구가 폐쇄된 이유는?"
                  disabled={unresolved.length >= MAX_MANUAL_UNRESOLVED}
                />
                <button
                  type="submit"
                  className="setting-primary-button"
                  disabled={
                    !newUnresolved.trim() ||
                    unresolved.length >= MAX_MANUAL_UNRESOLVED
                  }
                >
                  <Plus size={14} /> 추가
                </button>
              </div>
              <small>
                {unresolved.length} / {MAX_MANUAL_UNRESOLVED}개 · 추가/해결
                내역은 변경 이력에 남아요.
              </small>
            </form>
            {unresolved.length ? (
              <ul className="unresolved-list">
                {unresolved.map((item, index) => (
                  <li key={`${item}-${index}`}>
                    <p>{item}</p>
                    <div>
                      <button
                        type="button"
                        className="setting-tool-link"
                        onClick={() => onUseUnresolvedItem(item)}
                      >
                        <MessageCircle size={13} /> 질문으로 가져오기
                      </button>
                      <button
                        type="button"
                        className="setting-tool-link"
                        onClick={() => resolveUnresolved(index)}
                      >
                        <Check size={13} /> 해결 처리
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="setting-empty-state">
                <Check size={20} />
                <strong>보관된 미정 항목이 없어요</strong>
                <p>
                  대화에서 AI가 기억장에 남긴 미정 항목이나 직접 추가한 항목이
                  여기 모입니다.
                </p>
              </div>
            )}
          </section>
          <section
            id="setting-panel-conflicts"
            role="tabpanel"
            aria-labelledby="setting-tab-conflicts"
            hidden={activeTab !== "conflicts"}
            tabIndex={0}
            className="setting-tools-panel"
          >
            <div className="setting-panel-heading">
              <span className="setting-panel-icon">
                <Search size={16} />
              </span>
              <div>
                <h2>설정 충돌 검토</h2>
                <p>
                  검토는 직접 실행해야 시작됩니다. 결과는 가능성 안내이며,
                  설정을 자동 변경하지 않아요.
                </p>
              </div>
            </div>
            <div className="conflict-privacy-note">
                  검토를 누르면 최근 대화 최대 24건의 내용 일부만 AI 검토에
                  전달됩니다. 각 출처는 최대 1,000자까지 확인하며, 검토 결과·선택은
                  기억장을 수정하지 않습니다. 이전 위키 자료는 검토에서 제외됩니다.
            </div>
            <div className="conflict-source-count">
              검토 가능한 출처:{" "}
              {sources.length}개 대화 출처 · 응답 언어 {replyLanguageLabels[replyLanguage]}
            </div>
            <button
              type="button"
              className="setting-primary-button conflict-run-button"
              onClick={() => void runConflictReview()}
              disabled={sources.length < 2 || conflictReview.isPending}
            >
              {conflictReview.isPending ? (
                <LoaderCircle className="setting-tool-spinner" size={15} />
              ) : (
                <Search size={15} />
              )}
              {conflictReview.isPending
                ? "자료를 비교하는 중…"
                : "설정 충돌 검토하기"}
            </button>
            {conflictReview.error && (
              <p className="setting-tool-error" role="alert">
                {conflictReview.error.message}
              </p>
            )}
            {conflictReview.data &&
              (conflictReview.data.conflicts.length ? (
                <div className="conflict-results" aria-live="polite">
                  <h3>확인할 후보 {conflictReview.data.conflicts.length}개</h3>
                  <p className="setting-tool-note">
                    두 문장 중 어느 쪽을 기준으로 볼지 선택하거나, 아직 결정하지
                    않을 수 있어요. 선택은 이 검토 화면에만 표시됩니다.
                  </p>
                  {conflictReview.data.conflicts.map((conflict, index) => {
                    const pairId = [conflict.leftId, conflict.rightId]
                      .sort()
                      .join("|");
                    const selectedId = conflictChoices[pairId];
                    return (
                      <article
                        className="conflict-result-card"
                        key={`${pairId}-${index}`}
                      >
                        <div className="conflict-result-heading">
                          <span>검토 후보 {index + 1}</span>
                          <p>{conflict.reason}</p>
                        </div>
                        <div className="conflict-pair-grid">
                          {[conflict.leftId, conflict.rightId].map(sourceId => {
                            const source = sourceById.get(sourceId);
                            return (
                              <div key={sourceId}>
                                {renderConflictSource(sourceId)}
                                <button
                                  type="button"
                                  className={`setting-choice-button ${selectedId === sourceId ? "selected" : ""}`}
                                  aria-pressed={selectedId === sourceId}
                                  onClick={() =>
                                    selectConflictSource(
                                      conflict.leftId,
                                      conflict.rightId,
                                      sourceId
                                    )
                                  }
                                >
                                  {selectedId === sourceId ? (
                                    <Check size={13} />
                                  ) : null}{" "}
                                  이 문장을 기준으로 보기
                                </button>
                                {source?.type === "message" && (
                                  <span className="setting-choice-label">
                                    {source.label}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          className="setting-text-button"
                          onClick={() =>
                            selectConflictSource(
                              conflict.leftId,
                              conflict.rightId,
                              "undecided"
                            )
                          }
                        >
                          아직 결정하지 않음
                        </button>
                        {selectedId && (
                          <small
                            className="conflict-choice-status"
                            role="status"
                          >
                            {selectedId === "undecided"
                              ? "아직 기준을 정하지 않았어요."
                              : "검토 중 기준을 표시했어요. 원문과 설정은 수정되지 않았습니다."}
                          </small>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="setting-empty-state" aria-live="polite">
                  <Check size={20} />
                  <strong>명확한 충돌 후보가 없어요</strong>
                  <p>
                    이번 검토 범위에서 명확한 모순을 찾지 못했어요. 미정인
                    내용이나 다른 해석 가능성은 충돌로 처리하지 않았습니다.
                  </p>
                </div>
              ))}
          </section>
          <section
            id="setting-panel-history"
            role="tabpanel"
            aria-labelledby="setting-tab-history"
            hidden={activeTab !== "history"}
            tabIndex={0}
            className="setting-tools-panel"
          >
            <div className="setting-panel-heading">
              <span className="setting-panel-icon">
                <Clock3 size={16} />
              </span>
              <div>
                <h2>기억장 변경 이력</h2>
                <p>
                  AI 대화 뒤 기억장이나 미정 보관함이 바뀐 순간을 기록합니다.
                  최대 {20}개를 이 기기에 보관해요.
                </p>
              </div>
            </div>
            {history.length ? (
              <ol className="setting-history-list">
                {history.map(entry => (
                  <li key={entry.id} className="setting-history-item">
                    <span className="setting-history-marker">
                      <History size={13} />
                    </span>
                    <div className="setting-history-content">
                      <div className="setting-history-meta">
                        <time>{formatDate(entry.changedAt)}</time>
                        <span>
                          {entry.sourceMessageId
                            ? "대화 뒤 변경"
                            : entry.summary.includes("되돌림")
                              ? "되돌리기"
                              : "보관함에서 직접 변경"}
                        </span>
                      </div>
                      <strong>{entry.summary}</strong>
                      <p>{summarizeMemoryChange(entry)}</p>
                      <div className="setting-history-actions">
                        {entry.sourceMessageId &&
                        chat.messages.some(
                          message => message.id === entry.sourceMessageId
                        ) ? (
                          <button
                            type="button"
                            className="setting-tool-link"
                            onClick={() =>
                              onOpenMessage(entry.sourceMessageId!)
                            }
                          >
                            <MessageCircle size={13} /> 원인 대화 보기
                          </button>
                        ) : entry.sourceMessageId ? (
                          <span className="setting-tool-note">
                            연결된 원문을 찾을 수 없습니다.
                          </span>
                        ) : null}
                        <button
                          type="button"
                          className="setting-tool-link"
                          onClick={() => restore(entry)}
                        >
                          <RotateCcw size={13} /> 이전 기억장으로 되돌리기
                        </button>
                      </div>
                      <details className="setting-history-details">
                        <summary>당시 확정·보류·미정 항목 보기</summary>
                        <div>
                          <strong>확정</strong>
                          <ul>
                            {entry.after.confirmed.length ? (
                              entry.after.confirmed.map((item, index) => (
                                <li key={`c-${index}`}>{item}</li>
                              ))
                            ) : (
                              <li>없음</li>
                            )}
                          </ul>
                          <strong>보류</strong>
                          <ul>
                            {entry.after.pending.length ? (
                              entry.after.pending.map((item, index) => (
                                <li key={`p-${index}`}>{item}</li>
                              ))
                            ) : (
                              <li>없음</li>
                            )}
                          </ul>
                          <strong>미정</strong>
                          <ul>
                            {entry.after.unresolved.length ? (
                              entry.after.unresolved.map((item, index) => (
                                <li key={`u-${index}`}>{item}</li>
                              ))
                            ) : (
                              <li>없음</li>
                            )}
                          </ul>
                        </div>
                      </details>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="setting-empty-state">
                <History size={20} />
                <strong>아직 변경 이력이 없어요</strong>
                <p>
                  AI 응답이 기억장을 바꾸거나, 이 보관함에서 항목을 직접
                  편집하면 이력이 쌓입니다.
                </p>
              </div>
            )}
          </section>
          <section id="setting-panel-archive" role="tabpanel" aria-labelledby="setting-tab-archive" hidden={activeTab !== "archive"} tabIndex={0} className="setting-tools-panel">
            <div className="setting-panel-heading"><span className="setting-panel-icon"><Archive size={16}/></span><div><h2>버려진 설정 보관함</h2><p>미정 목록에서 제거한 설정을 복구할 수 있도록 이 기기에 보관합니다. 대화 원문은 수정하지 않아요.</p></div></div>
            {archived.length ? <ul className="unresolved-list">{[...archived].reverse().map(item => <li key={item.id}><p>{item.text}</p><div><small>{formatDate(item.archivedAt)}</small><button type="button" className="setting-tool-link" onClick={() => restoreArchived(item)}><ArchiveRestore size={13}/> 미정 보관함으로 복구</button></div></li>)}</ul> : <div className="setting-empty-state"><Archive size={20}/><strong>보관된 설정이 없어요</strong><p>미정 보관함에서 해결 처리한 항목이 여기에 남습니다.</p></div>}
          </section>
        </div>
        <footer className="setting-tools-footer">
          <span>이력은 이 브라우저에만 저장됩니다.</span>
          <button
            type="button"
            className="setting-secondary-button"
            onClick={onClose}
          >
            닫기
          </button>
        </footer>
      </section>
    </div>
  );
}
