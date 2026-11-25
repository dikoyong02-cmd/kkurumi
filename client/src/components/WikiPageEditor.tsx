import { ImagePlus, RotateCw, Trash2, UserRound } from "lucide-react";
import {
  CHARACTER_FIELDS,
  WIKI_PAGE_TYPES,
  wikiPageTypeLabels,
  type CharacterFieldKey,
  type WikiPage,
  type WikiPageType,
} from "@/lib/worldbuilding-wiki";

type WikiPageEditorProps = {
  page: WikiPage;
  writable: boolean;
  photoUrl: string | null;
  photoLoading: boolean;
  photoError: string;
  showingOriginal: boolean;
  onChange: (patch: Partial<WikiPage>) => void;
  onCharacterChange: (field: CharacterFieldKey, value: string) => void;
  onChooseImage: () => void;
  onEditImage: () => void;
  onToggleOriginal: () => void;
  onResetEdited: () => void;
  onRemoveImage: () => void;
  onDelete: () => void;
  onFlush: () => void;
};

export default function WikiPageEditor({
  page,
  writable,
  photoUrl,
  photoLoading,
  photoError,
  showingOriginal,
  onChange,
  onCharacterChange,
  onChooseImage,
  onEditImage,
  onToggleOriginal,
  onResetEdited,
  onRemoveImage,
  onDelete,
  onFlush,
}: WikiPageEditorProps) {
  const hasPortrait = Boolean(page.originalImageId || page.editedImageId);
  const hasBothVersions = Boolean(page.originalImageId && page.editedImageId);

  return (
    <article className="wiki-entry-editor" onBlurCapture={onFlush}>
      <header className="wiki-entry-header">
        <div>
          <span className="wiki-entry-kicker">{wikiPageTypeLabels[page.type]} 문서 · 직접 편집</span>
          <h2>{page.type === "character" ? "인물 정리표" : "위키 문서"}</h2>
        </div>
        <div className="wiki-entry-actions">
          <label className="wiki-type-control">
            <span>문서 유형</span>
            <select
              value={page.type}
              disabled={!writable}
              onChange={event => onChange({ type: event.currentTarget.value as WikiPageType })}
              aria-label="위키 문서 유형"
            >
              {WIKI_PAGE_TYPES.map(type => <option key={type} value={type}>{wikiPageTypeLabels[type]}</option>)}
            </select>
          </label>
          <button type="button" className="wiki-delete-button" onClick={onDelete} disabled={!writable}>
            <Trash2 size={14} /> 문서 삭제
          </button>
        </div>
      </header>

      {page.type === "character" && (
        <section className="wiki-character-hero" aria-label="인물 초상화와 기본 정보">
          <div className="wiki-portrait-card">
            <div className="wiki-portrait-frame">
              {photoLoading ? <span className="wiki-photo-placeholder">불러오는 중…</span> : photoUrl ? (
                <img src={photoUrl} alt={`${page.title || "인물"} 이미지`} />
              ) : (
                <div className="wiki-photo-placeholder"><UserRound size={40} /><span>인물 이미지를 추가하세요</span></div>
              )}
            </div>
            <div className="wiki-photo-actions">
              <button type="button" className="wiki-button wiki-button-primary" onClick={onChooseImage} disabled={!writable}>
                <ImagePlus size={15} /> {hasPortrait ? "새 원본 이미지" : "이미지 추가"}
              </button>
              {hasPortrait && <button type="button" className="wiki-button" onClick={onEditImage} disabled={!writable || photoLoading}>
                <RotateCw size={14} /> 이미지 편집
              </button>}
            </div>
            {hasBothVersions && <div className="wiki-image-version-actions">
              <button type="button" className="wiki-text-button" onClick={onToggleOriginal} aria-pressed={showingOriginal}>
                {showingOriginal ? "편집본 보기" : "원본 보기"}
              </button>
              <button type="button" className="wiki-text-button" onClick={onResetEdited} disabled={!writable}>
                편집본 초기화
              </button>
            </div>}
            {hasPortrait && <button type="button" className="wiki-text-button wiki-remove-image" onClick={onRemoveImage} disabled={!writable}>
              사진 모두 제거
            </button>}
            <p className="wiki-photo-storage-note">원본과 편집본은 이 브라우저에 각각 보관됩니다.</p>
            {photoError && <p className="wiki-inline-error" role="alert">{photoError}</p>}
          </div>

          <div className="wiki-character-basics">
            <label className="wiki-field wiki-field-title">
              <span>이름</span>
              <input value={page.title} maxLength={200} disabled={!writable} onChange={event => onChange({ title: event.currentTarget.value })} placeholder="인물 이름" />
            </label>
            <label className="wiki-field">
              <span>한 줄 소개</span>
              <textarea value={page.summary} maxLength={5000} rows={3} disabled={!writable} onChange={event => onChange({ summary: event.currentTarget.value })} placeholder="원하는 내용만 직접 작성하세요." />
            </label>
            <label className="wiki-field">
              <span>태그</span>
              <input value={page.tags.join(", ")} maxLength={1200} disabled={!writable} onChange={event => onChange({ tags: parseTags(event.currentTarget.value) })} placeholder="예: 주인공, 항해사" />
              <small>쉼표로 구분해요.</small>
            </label>
          </div>
        </section>
      )}

      {page.type === "character" ? (
        <section className="wiki-character-fields" aria-label="인물 상세 설정">
          {CHARACTER_FIELDS.map(field => (
            <label className="wiki-field" key={field.key}>
              <span>{field.label}</span>
              <textarea
                value={page.character[field.key]}
                rows={field.rows}
                maxLength={5000}
                disabled={!writable}
                onChange={event => onCharacterChange(field.key, event.currentTarget.value)}
                placeholder={`${field.label}을(를) 직접 입력하세요. 비워둬도 괜찮아요.`}
              />
            </label>
          ))}
        </section>
      ) : (
        <section className="wiki-document-fields" aria-label="위키 문서 내용">
          <label className="wiki-field wiki-field-title">
            <span>문서 제목</span>
            <input value={page.title} maxLength={200} disabled={!writable} onChange={event => onChange({ title: event.currentTarget.value })} placeholder="문서 제목을 입력하세요" />
          </label>
          <label className="wiki-field">
            <span>한 줄 요약</span>
            <textarea value={page.summary} maxLength={5000} rows={3} disabled={!writable} onChange={event => onChange({ summary: event.currentTarget.value })} placeholder="이 문서에서 기억할 내용을 직접 정리하세요." />
          </label>
          <label className="wiki-field">
            <span>태그</span>
            <input value={page.tags.join(", ")} maxLength={1200} disabled={!writable} onChange={event => onChange({ tags: parseTags(event.currentTarget.value) })} placeholder="예: 북부, 미정, 정치" />
            <small>쉼표로 구분해요.</small>
          </label>
        </section>
      )}

      <label className="wiki-field wiki-body-field">
        <span>{page.type === "character" ? "추가 메모" : "본문"}</span>
        <textarea
          value={page.body}
          maxLength={50000}
          rows={page.type === "character" ? 6 : 12}
          disabled={!writable}
          onChange={event => onChange({ body: event.currentTarget.value })}
          placeholder="직접 쓰고 싶은 설정과 메모를 여기에 적어주세요. 이 문서는 AI 대화에 자동으로 보내지지 않아요."
        />
        <small>{page.body.length.toLocaleString("ko-KR")} / 50,000자</small>
      </label>
    </article>
  );
}

function parseTags(value: string) {
  return [...new Set(value.split(/[，,\n]/).map(tag => tag.trim().slice(0, 80)).filter(Boolean))].slice(0, 24);
}
