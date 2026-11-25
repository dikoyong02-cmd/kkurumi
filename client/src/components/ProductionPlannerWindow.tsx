import { useEffect, useRef, useState } from "react";
import {
  ExternalLink,
  Film,
  LoaderCircle,
  PanelsTopLeft,
  Search,
  X,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import {
  searchCommonsImages,
  type CommonsReferenceImage,
} from "@/lib/worldbuilding-image-search";
import type { WorldChat } from "@/lib/worldbuilding-storage";
import type { ReplyLanguage } from "@shared/worldbuilding-language";
import { replyLanguageLabels } from "@shared/worldbuilding-language";
import type {
  ComicProductionPlan,
  ProductionMode,
  VideoProductionPlan,
} from "@shared/worldbuilding-production";
import "./ProductionPlannerWindow.css";

type ProductionPlannerWindowProps = {
  chat: WorldChat;
  replyLanguage: ReplyLanguage;
  onClose: () => void;
};

function closeOnBackdrop(
  event: React.MouseEvent<HTMLDivElement>,
  onClose: () => void
) {
  if (event.target === event.currentTarget) onClose();
}

export default function ProductionPlannerWindow({
  chat,
  replyLanguage,
  onClose,
}: ProductionPlannerWindowProps) {
  const [mode, setMode] = useState<ProductionMode>("video");
  const [brief, setBrief] = useState("");
  const [targetDuration, setTargetDuration] = useState<15 | 30 | 60>(30);
  const [panelCount, setPanelCount] = useState<4 | 6 | 8>(6);
  const [plan, setPlan] = useState<
    VideoProductionPlan | ComicProductionPlan | null
  >(null);
  const [planError, setPlanError] = useState("");
  const [searchQuery, setSearchQuery] = useState(
    () => chat.title || chat.genre.join(" ")
  );
  const [images, setImages] = useState<CommonsReferenceImage[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchState, setSearchState] = useState("");
  const [searchFailed, setSearchFailed] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const planner = trpc.worldbuilding.productionPlan.useMutation();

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

  const createPlan = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!brief.trim() || planner.isPending) return;
    setPlanError("");
    setPlan(null);
    try {
      const messages = chat.messages
        .filter(
          message => message.kind !== "summary" && message.kind !== "handoff"
        )
        .slice(-12)
        .map(message => ({
          role: message.role,
          content: message.content.slice(-2_000),
        }));
      const result = await planner.mutateAsync({
        mode,
        brief: brief.trim(),
        replyLanguage,
        genre: chat.genre,
        lore: chat.lore,
        toneContrast: chat.toneContrast,
        involvement: chat.involvement,
        memory: chat.memory,
        messages,
        targetDuration,
        panelCount,
      });
      setPlan(result.plan);
    } catch (error) {
      setPlanError(
        error instanceof Error
          ? error.message
          : "연출 계획을 만들지 못했어요. 잠시 후 다시 시도해 주세요."
      );
    }
  };

  const searchImages = async (event: React.FormEvent) => {
    event.preventDefault();
    setSearching(true);
    setImages([]);
    setSearchState("");
    setSearchFailed(false);
    try {
      const results = await searchCommonsImages(searchQuery);
      setImages(results);
      setSearchState(
        results.length
          ? `${results.length}개의 참고 이미지를 찾았어요.`
          : "검색 결과가 없어요. 검색어를 바꿔 다시 시도해 주세요."
      );
    } catch (error) {
      setSearchFailed(true);
      setSearchState(
        error instanceof Error
          ? error.message
          : "참고 이미지 검색에 실패했어요. 연결 상태를 확인해 주세요."
      );
    } finally {
      setSearching(false);
    }
  };

  return (
    <div
      className="production-backdrop"
      onMouseDown={event => closeOnBackdrop(event, onClose)}
    >
      <section
        ref={dialog}
        className="production-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby="production-title"
        aria-describedby="production-description"
        tabIndex={-1}
      >
        <header className="production-titlebar">
          <span className="production-app-icon">
            <Film size={15} />
          </span>
          <div className="production-title-copy">
            <strong id="production-title">영상·만화 연출 보드</strong>
            <span>
              {chat.title} · 응답 언어 {replyLanguageLabels[replyLanguage]}
            </span>
          </div>
          <button
            ref={closeButton}
            className="retro-window-close"
            type="button"
            aria-label="연출 보드 닫기"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </header>

        <div className="production-window-body">
          <p id="production-description" className="production-intro">
            완성 웹툰·소설·영상은 만들지 않고 글로 된 연출 계획만 정리해요.
            {chat.involvement === "minimal"
              ? " 최소 개입에서는 글로만 설명하고 참고 이미지나 그림을 표시하지 않아요."
              : " 설명용 참고 이미지와 도식은 완성물을 대신하지 않아요."}
            계획은 채팅 기억장에 저장되지 않아요.
          </p>
          <nav className="production-mode-tabs" aria-label="연출 유형">
            <button
              type="button"
              className={mode === "video" ? "active" : ""}
              aria-pressed={mode === "video"}
              onClick={() => {
                setMode("video");
                setPlan(null);
                setPlanError("");
              }}
            >
              <Film size={15} /> 영상 스토리보드
            </button>
            <button
              type="button"
              className={mode === "comic" ? "active" : ""}
              aria-pressed={mode === "comic"}
              onClick={() => {
                setMode("comic");
                setPlan(null);
                setPlanError("");
              }}
            >
              <PanelsTopLeft size={15} /> 만화 컷 구성
            </button>
          </nav>

          <form className="production-brief" onSubmit={createPlan}>
            <label htmlFor="production-brief-text">
              연출 메모로 정리할 목표 (완성 콘텐츠는 만들지 않아요)
            </label>
            <textarea
              id="production-brief-text"
              value={brief}
              onChange={event => setBrief(event.target.value)}
              placeholder={
                mode === "video"
                  ? "예: 오래된 역의 긴장감을 쇼트별 텍스트 메모로 정리하고 싶어요."
                  : "예: 인물의 결심이 바뀌는 순간의 컷 구성 메모가 필요해요."
              }
              maxLength={1_600}
              rows={3}
            />
            <div className="production-form-row">
              {mode === "video" ? (
                <label className="production-select-label">
                  목표 길이
                  <select
                    value={targetDuration}
                    onChange={event =>
                      setTargetDuration(
                        Number(event.target.value) as 15 | 30 | 60
                      )
                    }
                  >
                    <option value={15}>약 15초</option>
                    <option value={30}>약 30초</option>
                    <option value={60}>약 60초</option>
                  </select>
                </label>
              ) : (
                <label className="production-select-label">
                  패널 수
                  <select
                    value={panelCount}
                    onChange={event =>
                      setPanelCount(Number(event.target.value) as 4 | 6 | 8)
                    }
                  >
                    <option value={4}>4컷</option>
                    <option value={6}>6컷</option>
                    <option value={8}>8컷</option>
                  </select>
                </label>
              )}
              <span className="production-language-note">
                AI 응답: {replyLanguageLabels[replyLanguage]}
              </span>
              <button
                className="production-primary"
                type="submit"
                disabled={!brief.trim() || planner.isPending}
              >
                {planner.isPending ? (
                  <LoaderCircle className="production-spin" size={15} />
                ) : (
                  <Film size={15} />
                )}
                {planner.isPending ? "구성 중…" : "연출 계획 만들기"}
              </button>
            </div>
            {planError && (
              <p className="production-error" role="alert">
                {planError}
              </p>
            )}
          </form>

          {plan && (
            <section className="production-plan" aria-live="polite">
              <div className="production-section-heading">
                <div>
                  <span className="production-kicker">PRODUCTION NOTES</span>
                  <h3>{plan.title}</h3>
                  <p>{plan.overview}</p>
                </div>
                <span className="production-generated">기억장 미반영</span>
              </div>
              {plan.mode === "video" ? (
                <VideoStoryboard plan={plan} />
              ) : chat.involvement === "minimal" ? (
                <ComicTextOutline plan={plan} />
              ) : (
                <ComicPanelBoard plan={plan} />
              )}
            </section>
          )}

          {chat.involvement !== "minimal" && (
            <section
              className="production-reference-search"
              aria-labelledby="reference-images-title"
            >
              <div className="production-section-heading production-reference-heading">
                <div>
                  <span className="production-kicker">VISUAL REFERENCE</span>
                  <h3 id="reference-images-title">연출 참고 이미지 검색</h3>
                  <p>
                    실제 공개 이미지와 출처 정보를 찾아 시각적 방향을
                    살펴보세요.
                  </p>
                </div>
                <Search size={22} aria-hidden="true" />
              </div>
              <form className="production-search-form" onSubmit={searchImages}>
                <label htmlFor="commons-search-query">검색어</label>
                <div className="production-search-row">
                  <input
                    id="commons-search-query"
                    value={searchQuery}
                    onChange={event => setSearchQuery(event.target.value)}
                    placeholder="예: film noir lighting, manga panel composition"
                    maxLength={180}
                  />
                  <button
                    className="production-secondary"
                    type="submit"
                    disabled={searchQuery.trim().length < 2 || searching}
                  >
                    {searching ? (
                      <LoaderCircle className="production-spin" size={14} />
                    ) : (
                      <Search size={14} />
                    )}
                    {searching ? "검색 중…" : "이미지 검색"}
                  </button>
                </div>
                <small>
                  검색어는 Wikimedia Commons에 전달됩니다. 이미지는 이 앱에
                  저장되지 않아요.
                </small>
              </form>
              {searchState && (
                <p
                  className="production-search-state"
                  role={searchFailed ? "alert" : "status"}
                >
                  {searchState}
                </p>
              )}
              {images.length > 0 && (
                <div className="production-image-grid">
                  {images.map(image => (
                    <article
                      className="production-image-card"
                      key={image.sourceUrl}
                    >
                      <a
                        className="production-image-preview"
                        href={image.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`${image.title} 원본 출처 열기`}
                      >
                        <img
                          src={image.thumbnailUrl}
                          alt={image.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      </a>
                      <div className="production-image-copy">
                        <h4>{image.title}</h4>
                        <p>
                          <strong>저작자</strong>{" "}
                          {image.author || "정보 미표시"}
                        </p>
                        <p>
                          <strong>라이선스</strong>{" "}
                          {image.licenseUrl ? (
                            <a
                              href={image.licenseUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {image.license} <ExternalLink size={11} />
                            </a>
                          ) : (
                            image.license
                          )}
                        </p>
                        <a
                          href={image.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          원본·재사용 조건 확인 <ExternalLink size={12} />
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
        <footer className="production-window-footer">
          <span>
            <span className="retro-status-led" /> 세계관 설정 보호 · 완성물 생성
            안 함
          </span>
          <button className="classic-button" type="button" onClick={onClose}>
            닫기
          </button>
        </footer>
      </section>
    </div>
  );
}

function VideoStoryboard({ plan }: { plan: VideoProductionPlan }) {
  return (
    <div className="production-table-wrap">
      <table className="production-storyboard-table">
        <caption>쇼트별 화면·카메라·사운드 연출 메모</caption>
        <thead>
          <tr>
            <th scope="col">순서</th>
            <th scope="col">박자·길이</th>
            <th scope="col">쇼트</th>
            <th scope="col">카메라</th>
            <th scope="col">화면 구성</th>
            <th scope="col">사운드·전환</th>
          </tr>
        </thead>
        <tbody>
          {plan.shots.map(shot => (
            <tr key={shot.number}>
              <th scope="row">{String(shot.number).padStart(2, "0")}</th>
              <td>
                <strong>{shot.beat}</strong>
                <small>{shot.duration}</small>
              </td>
              <td>{shot.shotType}</td>
              <td>{shot.camera}</td>
              <td>{shot.composition}</td>
              <td>{shot.soundOrTransition}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ComicTextOutline({ plan }: { plan: ComicProductionPlan }) {
  return (
    <div className="production-table-wrap">
      <table className="production-storyboard-table">
        <caption>텍스트 전용 컷 연출 메모</caption>
        <thead>
          <tr>
            <th scope="col">컷</th>
            <th scope="col">크기·프레이밍</th>
            <th scope="col">시선 중심·흐름</th>
            <th scope="col">말풍선 자리</th>
            <th scope="col">컷 리듬</th>
          </tr>
        </thead>
        <tbody>
          {plan.panels.map(panel => (
            <tr key={panel.number}>
              <th scope="row">{String(panel.number).padStart(2, "0")}</th>
              <td>
                <strong>{panel.panelSize}</strong>
                <small>{panel.framing}</small>
              </td>
              <td>
                <strong>{panel.focalPoint}</strong>
                <small>{panel.eyeFlow}</small>
              </td>
              <td>{panel.balloonPlacement}</td>
              <td>{panel.rhythm}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ComicPanelBoard({ plan }: { plan: ComicProductionPlan }) {
  return (
    <div
      className="production-comic-board"
      aria-label={`${plan.panels.length}컷 만화 연출 구성`}
    >
      {plan.panels.map(panel => (
        <article className="production-comic-panel" key={panel.number}>
          <div
            className={`production-panel-frame shape-${panel.frameShape}`}
            aria-hidden="true"
          >
            <span>컷 {String(panel.number).padStart(2, "0")}</span>
            <small>{panel.panelSize}</small>
          </div>
          <div className="production-panel-copy">
            <span className="production-panel-index">
              PANEL {String(panel.number).padStart(2, "0")}
            </span>
            <p>
              <strong>프레이밍</strong>
              {panel.framing}
            </p>
            <p>
              <strong>시선 중심</strong>
              {panel.focalPoint}
            </p>
            <p>
              <strong>읽기 흐름</strong>
              {panel.eyeFlow}
            </p>
            <p>
              <strong>말풍선 자리</strong>
              {panel.balloonPlacement}
            </p>
            <p>
              <strong>컷 리듬</strong>
              {panel.rhythm}
            </p>
          </div>
        </article>
      ))}
    </div>
  );
}
