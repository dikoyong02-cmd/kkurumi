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
import { useLanguage } from "@/contexts/LanguageContext";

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
  const { uiLanguage, copy } = useLanguage();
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
    setInvolvement(nextMode === "new" ? "draft" : null);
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
          content: ({
            ko: "좋아요. 이 세계관의 빈칸은 함부로 채우지 않고, 창작의 주도권을 남겨둘게요. 지금 가장 막히거나 가볍게 살펴보고 싶은 지점이 있나요? 소재가 필요하면 작은 씨앗부터 함께 찾아볼 수 있어요.",
            en: "Great. I’ll leave open spaces in your world untouched and keep the creative choices yours. What would you like to explore first? If you need inspiration, we can start with a small idea seed.",
            ja: "いいですね。この世界観の空白は勝手に埋めず、創作の主導権はあなたにお任せします。まず一緒に考えたいことはありますか？アイデアが必要なら、小さな種から探していきましょう。",
            zh: "好的，我不会擅自填补这个世界观中的留白，创作主导权始终属于你。现在最想一起探索什么？如果需要灵感，我们可以从一颗小小的种子开始。",
          } as const)[uiLanguage],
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
          <Leaf size={15} /> 꾸러미 · {copy.newWorld}
        </span>
        {canCancel && (
          <button className="quiet-button" onClick={onCancel}>
            {uiLanguage === "en" ? "Back" : uiLanguage === "ja" ? "戻る" : uiLanguage === "zh" ? "返回" : "돌아가기"}
          </button>
        )}
      </div>
      <div className="setup-heading">
        <div className="seed-emblem">
          <img className="worldseed-mascot" src={MASCOT_IMAGE} alt="꾸러미 마스코트" />
        </div>
        <p className="eyebrow">{uiLanguage === "en" ? "Start with a small seed" : uiLanguage === "ja" ? "小さな種から始めましょう" : uiLanguage === "zh" ? "从一颗小种子开始" : "작은 씨앗에서 시작해요"}</p>
        <h1>
          {uiLanguage === "en" ? "What world" : uiLanguage === "ja" ? "どんな世界を" : uiLanguage === "zh" ? "想一起探索" : "어떤 세계를"}
          <br />
          <em>{uiLanguage === "en" ? "shall we explore?" : uiLanguage === "ja" ? "一緒に見てみますか？" : uiLanguage === "zh" ? "一起探索呢？" : "함께 살펴볼까요?"}</em>
        </h1>
        <p className="setup-lede">
          {uiLanguage === "en" ? "Your existing settings stay yours, and blank spaces can remain blank." : uiLanguage === "ja" ? "決めた設定は尊重し、空白は空白のまま残します。" : uiLanguage === "zh" ? "我们会尊重已有设定，也会让空白保持空白。" : "이미 만든 설정은 그대로 존중하고, 아직 비워둔 곳은 비워둔 채로 둘게요."}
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
              <h2>{uiLanguage === "en" ? "Choose a starting point" : uiLanguage === "ja" ? "出発点を選びましょう" : uiLanguage === "zh" ? "选择一个起点" : "출발점을 골라주세요"}</h2>
            </div>
            <BookOpen className="muted-icon" size={20} />
          </div>
          <p className="setup-prompt">
            <strong>
              {uiLanguage === "en"
                ? "If you already have worldbuilding notes, paste them here. Otherwise, choose a genre above or tell us what you have in mind!"
                : uiLanguage === "ja"
                  ? "すでに世界観の設定があれば貼り付けてください。なければ上のジャンルから選ぶか、自由に話してください！"
                  : uiLanguage === "zh"
                    ? "如果已经有世界观设定，请粘贴到这里；如果没有，可以选择上面的类型或自由描述！"
                    : "이미 짜둔 세계관 설정 글이 있다면 붙여넣어 주시고, 없다면 위 장르 중 관심 가는 것을 고르거나 자유롭게 말씀해주세요!"}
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
                <strong>{uiLanguage === "en" ? "I have settings" : uiLanguage === "ja" ? "設定があります" : uiLanguage === "zh" ? "已有设定" : "설정이 있어요"}</strong>
                <small>{uiLanguage === "en" ? "Continue an existing world" : uiLanguage === "ja" ? "既存の世界観を続ける" : uiLanguage === "zh" ? "继续已有世界观" : "기존 세계관을 이어서 작업"}</small>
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
                <strong>{uiLanguage === "en" ? "Start fresh" : uiLanguage === "ja" ? "新しく始める" : uiLanguage === "zh" ? "重新开始" : "새로 시작할래요"}</strong>
                <small>{uiLanguage === "en" ? "Choose the first genre seed" : uiLanguage === "ja" ? "ジャンルの最初の種を選ぶ" : uiLanguage === "zh" ? "选择第一个类型种子" : "장르의 첫 씨앗부터 선택"}</small>
              </span>
              {mode === "new" && <Check className="choice-check" size={18} />}
            </button>
          </div>

          {mode === "existing" && (
            <div className="input-stack reveal-in">
              <label className="field-label" htmlFor="lore-input">
                {uiLanguage === "en" ? "Existing worldbuilding settings" : uiLanguage === "ja" ? "既存の世界観設定" : uiLanguage === "zh" ? "已有世界观设定" : "기존 세계관 설정"} <span>{uiLanguage === "en" ? "Paste the original text as-is" : uiLanguage === "ja" ? "原文をそのまま貼り付けてください" : uiLanguage === "zh" ? "请原样粘贴原文" : "원문을 그대로 붙여넣어 주세요"}</span>
              </label>
              <textarea
                id="lore-input"
                className="text-field lore-field"
                value={lore}
                onChange={event => setLore(event.target.value)}
                placeholder={uiLanguage === "en" ? "Paste your existing settings freely. You can mark anything you have not decided yet." : uiLanguage === "ja" ? "決めた設定を自由に貼り付けてください。未定の部分は別に印を付けても構いません。" : uiLanguage === "zh" ? "请自由粘贴已有设定。尚未决定的部分也可以单独标记。" : "이미 정해둔 설정을 자유롭게 붙여넣어 주세요. 아직 정하지 않은 부분은 따로 표시해 두셔도 좋아요."}
              />
              <label className="field-label" htmlFor="existing-genre">
                {uiLanguage === "en" ? "Genre" : uiLanguage === "ja" ? "ジャンル" : uiLanguage === "zh" ? "类型" : "장르"} <span>{uiLanguage === "en" ? "Optional · separate multiple genres with commas" : uiLanguage === "ja" ? "任意入力 · 複数はカンマで区切る" : uiLanguage === "zh" ? "可选 · 多个类型请用逗号分隔" : "선택 입력 · 여러 장르라면 쉼표로 구분"}</span>
              </label>
              <input
                id="existing-genre"
                className="text-field"
                value={existingGenre}
                onChange={event => setExistingGenre(event.target.value)}
                placeholder={uiLanguage === "en" ? "e.g. dark fantasy, mystery" : uiLanguage === "ja" ? "例：ダークファンタジー、ミステリー" : uiLanguage === "zh" ? "例：黑暗奇幻、悬疑" : "예: 다크판타지, 미스터리"}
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
                            ? "설정이 구체적으로 짜여 있다면 간단한 단어 키워드를 추천해요."
                            : "설정·스토리·세계관이 조금 부족할 때 간단한 대사나 상황을 추천해요."}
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
            {(mode === "new" ? (["draft"] as Involvement[]) : (["minimal", "detailed", "draft"] as Involvement[])).map(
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
          {mode === "new" && (
            <div className="boundary-note">
              <span className="boundary-dot" />
              <p>
                <strong>{uiLanguage === "en" ? "New worlds use draft suggestions only." : uiLanguage === "ja" ? "新しい世界観では初稿提案のみ利用できます。" : uiLanguage === "zh" ? "新世界观只能使用初稿建议。" : "새로 시작하는 세계관은 초안 제안만 사용해요."}</strong>{" "}
                {uiLanguage === "en" ? "Once you have established settings, you can start another chat with a lighter level of help." : uiLanguage === "ja" ? "設定ができたら、より控えめなサポートで新しいチャットを始められます。" : uiLanguage === "zh" ? "设定完成后，可以用更少的帮助程度开始新的对话。" : "설정이 구체화되면 더 적은 도움 수준으로 새 채팅을 시작할 수 있어요."}
              </p>
            </div>
          )}
          {mode !== "new" && <div className="boundary-note">
            <span className="boundary-dot" />
            <p>
              <strong>최소 개입은 글 씨앗만</strong>, 세부 제안은 설명용 그림과
              짧은 대사 예시(최대 2개)까지예요.{" "}
              <strong>초안 제안은 요청한 범위의 완성형 텍스트</strong>(웹툰
              콘티·소설·대본 등)를 쓸 수 있지만 실제 그림·영상 파일을 만들지는
              않아요.
            </p>
          </div>}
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
