import { useState } from "react";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Leaf,
  Sparkles,
} from "lucide-react";
import {
  createEmptyMemory,
  involvementDescriptions,
  involvementLabels,
  type Involvement,
  type WorldChat,
  createId,
} from "@/lib/worldbuilding-storage";

const MASCOT_IMAGE = "/manus-storage/async-images/SG61sh8mqLKRpdyrVrDqJZ/image-1.webp";

const GENRES = [
  "액션",
  "일상",
  "다크판타지",
  "로맨스",
  "미스터리/스릴러",
  "SF",
  "포스트아포칼립스",
];

type SetupWizardProps = {
  onCreate: (chat: WorldChat) => void;
  onCancel: () => void;
  canCancel: boolean;
};

export default function SetupWizard({
  onCreate,
  onCancel,
  canCancel,
}: SetupWizardProps) {
  const [mode, setMode] = useState<"existing" | "new" | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [lore, setLore] = useState("");
  const [existingGenre, setExistingGenre] = useState("");
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [customGenre, setCustomGenre] = useState("");
  const [toneContrast, setToneContrast] = useState("");
  const [involvement, setInvolvement] = useState<Involvement | null>(null);

  const chooseMode = (nextMode: "existing" | "new") => {
    setMode(nextMode);
    setStep(1);
  };

  const toggleGenre = (genre: string) => {
    setSelectedGenres(current =>
      current.includes(genre)
        ? current.filter(item => item !== genre)
        : [...current, genre]
    );
  };

  const selectedNewGenres = [
    ...selectedGenres,
    ...customGenre
      .split(/[，,\n]/)
      .map(item => item.trim())
      .filter(Boolean),
  ];
  const canContinue =
    mode === "existing"
      ? lore.trim().length > 0 &&
        (involvement === "minimal" || involvement === "detailed")
      : mode === "new" && selectedNewGenres.length > 0;

  const createChat = () => {
    if (
      !involvement ||
      (mode === "existing" &&
        involvement !== "minimal" &&
        involvement !== "detailed")
    )
      return;
    const now = new Date().toISOString();
    const genre =
      mode === "existing"
        ? existingGenre
            .split(/[，,\n]/)
            .map(item => item.trim())
            .filter(Boolean)
        : selectedNewGenres;
    const title =
      mode === "existing"
        ? lore
            .trim()
            .split("\n")
            .find(line => line.trim())
            ?.replace(/^#+\s*/, "")
            .slice(0, 32) || "기존 세계관 설정"
        : genre.slice(0, 2).join(" · ") || "새 세계관";

    const chat: WorldChat = {
      id: createId(),
      title,
      createdAt: now,
      updatedAt: now,
      genre: genre.length ? genre : ["기존 세계관 기반"],
      lore: lore.trim(),
      toneContrast: toneContrast.trim(),
      involvement,
      favorite: false,
      autoMindmap: true,
      memory: createEmptyMemory(),
      messages: [
        {
          id: createId(),
          role: "assistant",
          content:
            "좋아요. 이 세계관의 빈칸은 함부로 채우지 않고, 창작의 주도권을 남겨둘게요. 지금 가장 막히거나 가볍게 살펴보고 싶은 지점이 있나요? 소재가 필요하면 작은 씨앗부터 함께 찾아볼 수 있어요.",
          createdAt: now,
        },
      ],
    };
    onCreate(chat);
  };

  return (
    <section className="setup-shell" aria-label="새 세계관 채팅 만들기">
      <div className="setup-topline">
        <span className="eyebrow">
          <Leaf size={15} /> WORLDSEED · 새 작업실
        </span>
        {canCancel && (
          <button className="quiet-button" onClick={onCancel}>
            돌아가기
          </button>
        )}
      </div>
      <div className="setup-heading">
        <div className="seed-emblem">
          <img className="worldseed-mascot" src={MASCOT_IMAGE} alt="월드시드 마스코트" />
        </div>
        <p className="eyebrow">작은 씨앗에서 시작해요</p>
        <h1>
          어떤 세계를
          <br />
          <em>함께 살펴볼까요?</em>
        </h1>
        <p className="setup-lede">
          이미 만든 설정은 그대로 존중하고, 아직 비워둔 곳은 비워둔 채로 둘게요.
        </p>
      </div>

      <div
        className="setup-progress"
        aria-label={
          mode === "existing"
            ? "기존 설정과 도움 수준 선택"
            : `설정 ${step}/2단계`
        }
      >
        <span
          className={
            step === 1 ? "progress-dot active" : "progress-dot complete"
          }
        >
          {step === 1 ? "1" : <Check size={13} />}
        </span>
        {mode !== "existing" && (
          <>
            <span
              className={step === 2 ? "progress-line active" : "progress-line"}
            />
            <span className={`progress-dot ${step === 2 ? "active" : ""}`}>
              2
            </span>
          </>
        )}
        <span className="progress-caption">
          {mode === "existing"
            ? "기존 설정과 도움 수준"
            : step === 1
              ? "세계관 설정"
              : "함께할 거리 정하기"}
        </span>
      </div>

      {step === 1 ? (
        <div className="setup-card">
          <div className="card-title-row">
            <div>
              <span className="section-kicker">1단계</span>
              <h2>출발점을 골라주세요</h2>
            </div>
            <BookOpen className="muted-icon" size={20} />
          </div>
          <p className="setup-prompt">
            <strong>
              이미 짜둔 세계관 설정 글이 있다면 붙여넣어 주시고, 없다면 위 장르
              중 관심 가는 것을 고르거나 자유롭게 말씀해주세요!
            </strong>
          </p>

          <div className="start-choice-grid">
            <button
              className={`start-choice ${mode === "existing" ? "selected" : ""}`}
              onClick={() => chooseMode("existing")}
            >
              <span className="choice-icon">
                <BookOpen size={18} />
              </span>
              <span>
                <strong>설정이 있어요</strong>
                <small>기존 세계관을 이어서 작업</small>
              </span>
              {mode === "existing" && (
                <Check className="choice-check" size={18} />
              )}
            </button>
            <button
              className={`start-choice ${mode === "new" ? "selected" : ""}`}
              onClick={() => chooseMode("new")}
            >
              <span className="choice-icon">
                <Sparkles size={18} />
              </span>
              <span>
                <strong>새로 시작할래요</strong>
                <small>장르의 첫 씨앗부터 선택</small>
              </span>
              {mode === "new" && <Check className="choice-check" size={18} />}
            </button>
          </div>

          {mode === "existing" && (
            <div className="input-stack reveal-in">
              <label className="field-label" htmlFor="lore-input">
                기존 세계관 설정 <span>원문을 그대로 붙여넣어 주세요</span>
              </label>
              <textarea
                id="lore-input"
                className="text-field lore-field"
                value={lore}
                onChange={event => setLore(event.target.value)}
                placeholder="이미 정해둔 설정을 자유롭게 붙여넣어 주세요. 아직 정하지 않은 부분은 따로 표시해 두셔도 좋아요."
              />
              <label className="field-label" htmlFor="existing-genre">
                장르 <span>선택 입력 · 여러 장르라면 쉼표로 구분</span>
              </label>
              <input
                id="existing-genre"
                className="text-field"
                value={existingGenre}
                onChange={event => setExistingGenre(event.target.value)}
                placeholder="예: 다크판타지, 미스터리"
              />
              <fieldset className="existing-level-picker">
                <legend className="field-label">
                  이 설정을 어떤 방식으로 살펴볼까요?
                </legend>
                <div className="participation-options">
                  {(["minimal", "detailed"] as const).map((level, index) => (
                    <button
                      type="button"
                      key={level}
                      className={`participation-option ${involvement === level ? "selected" : ""}`}
                      onClick={() => setInvolvement(level)}
                      aria-pressed={involvement === level}
                    >
                      <span className="option-index">0{index + 1}</span>
                      <span className="option-copy">
                        <strong>{involvementLabels[level]}</strong>
                        <small>
                          {level === "minimal"
                            ? "글로만 작은 씨앗을 제안해요. 대사나 완성 초안은 만들지 않아요."
                            : "설명용 그림과 짧은 대사 예시(최대 2개)는 가능하지만 완성 장면·대본은 만들지 않아요."}
                        </small>
                      </span>
                      {involvement === level && (
                        <Check size={17} className="choice-check" />
                      )}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
          )}

          {mode === "new" && (
            <div className="input-stack reveal-in">
              <span className="field-label">
                관심 가는 장르를 골라주세요 <span>여러 개 선택 가능</span>
              </span>
              <div className="genre-chips">
                {GENRES.map(genre => (
                  <button
                    key={genre}
                    className={`genre-chip ${selectedGenres.includes(genre) ? "chosen" : ""}`}
                    onClick={() => toggleGenre(genre)}
                    aria-pressed={selectedGenres.includes(genre)}
                  >
                    {selectedGenres.includes(genre) && <Check size={13} />}
                    {genre}
                  </button>
                ))}
              </div>
              <p className="field-hint">
                위 목록은 예시예요.{" "}
                <strong>여러 장르를 섞거나 목록 밖 장르</strong>를 자유롭게
                말씀하셔도 돼요.
              </p>
              <label className="field-label" htmlFor="custom-genre">
                직접 입력 <span>선택 입력</span>
              </label>
              <input
                id="custom-genre"
                className="text-field"
                value={customGenre}
                onChange={event => setCustomGenre(event.target.value)}
                placeholder="예: 어반 판타지, 사극 미스터리"
              />
            </div>
          )}

          {mode && (
            <div className="tone-tip">
              <div className="tip-mark">✳</div>
              <div>
                <strong>참고 · 톤 반전 활용하기</strong>
                <p>
                  “귀여운 그림체로 다루는 기괴하고 무서운 이야기”처럼 겉의
                  분위기와 내용의 톤을 대비해도 좋아요. 색다른 매력을 만들고
                  싶다면 함께 적어주세요.
                </p>
                <label className="field-label" htmlFor="tone-contrast">
                  톤 반전 요소 <span>선택 입력</span>
                </label>
                <input
                  id="tone-contrast"
                  className="text-field tone-input"
                  value={toneContrast}
                  onChange={event => setToneContrast(event.target.value)}
                  placeholder="예: 포근한 일러스트와 서늘한 이야기"
                />
              </div>
            </div>
          )}

          <div className="setup-actions">
            <span className="privacy-note">
              설정과 대화는 이 브라우저에만 저장돼요.
            </span>
            <button
              className="primary-button"
              disabled={!canContinue}
              onClick={() => (mode === "existing" ? createChat() : setStep(2))}
            >
              {mode === "existing" ? "이 설정으로 시작하기" : "다음 단계"}{" "}
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      ) : (
        <div className="setup-card reveal-in">
          <div className="card-title-row">
            <div>
              <span className="section-kicker">2단계</span>
              <h2>얼마나 함께할까요?</h2>
            </div>
            <Sparkles className="muted-icon" size={20} />
          </div>
          <p className="setup-prompt">
            도움의 크기는 언제든 바꿀 수 있어요. 선택한 경계를 지키며
            함께할게요.
          </p>
          <div className="participation-options">
            {(["minimal", "detailed", "draft"] as Involvement[]).map(
              (level, index) => (
                <button
                  key={level}
                  className={`participation-option ${involvement === level ? "selected" : ""}`}
                  onClick={() => setInvolvement(level)}
                  aria-pressed={involvement === level}
                >
                  <span className="option-index">0{index + 1}</span>
                  <span className="option-copy">
                    <strong>{involvementLabels[level]}</strong>
                    <small>{involvementDescriptions[level]}</small>
                  </span>
                  {involvement === level && (
                    <Check size={17} className="choice-check" />
                  )}
                </button>
              )
            )}
          </div>
          <div className="boundary-note">
            <span className="boundary-dot" />
            <p>
              <strong>최소 개입은 글 씨앗만</strong>, 세부 제안은 설명용 그림과
              짧은 대사 예시(최대 2개)까지예요.{" "}
              <strong>초안 제안은 요청한 범위의 완성형 텍스트</strong>(웹툰
              콘티·소설·대본 등)를 쓸 수 있지만 실제 그림·영상 파일을 만들지는
              않아요.
            </p>
          </div>
          <div className="setup-actions">
            <button
              className="quiet-button back-button"
              onClick={() => setStep(1)}
            >
              <ChevronLeft size={16} /> 이전 단계
            </button>
            <button
              className="primary-button"
              disabled={!involvement}
              onClick={createChat}
            >
              이 세계관 시작하기 <Sparkles size={16} />
            </button>
          </div>
        </div>
      )}
      <p className="setup-footer">창작의 주도권은 언제나 당신에게 있어요.</p>
    </section>
  );
}
