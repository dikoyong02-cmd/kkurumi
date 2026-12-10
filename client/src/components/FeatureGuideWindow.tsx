import { useEffect, useRef } from "react";
import {
  Archive,
  BookOpen,
  Copy,
  Dices,
  FileText,
  Film,
  HelpCircle,
  Network,
  Search,
  Settings2,
  X,
} from "lucide-react";
import "./FeatureGuideWindow.css";

const guideSections = [
  {
    icon: Dices,
    title: "주제 돌림판",
    path: "오른쪽 기능 칸 → 주제 돌림판",
    purpose:
      "캐릭터를 세세하게 정리하기보다, 창작을 시작할 주제와 소재를 모아 무작위로 뽑을 때 사용해요.",
    steps: [
      "인물, 사건, 장소, 분위기처럼 떠오르는 소재를 오른쪽 목록에 직접 추가하세요. 주제는 현재 세계관별로 이 기기에 저장돼요.",
      "‘주제 뽑기’를 누르면 목록에서 하나를 골라 결과 카드로 보여줘요. 돌림판은 AI를 호출하거나 메시지를 자동으로 보내지 않아요.",
      "‘채팅 입력 칸에 넣기’를 누른 뒤 내용을 확인·수정하고 직접 보내세요. 목록의 주제는 언제든 고치거나 삭제할 수 있어요.",
    ],
  },
  {
    icon: Network,
    title: "마인드맵",
    path: "오른쪽 기능 칸 → 마인드맵",
    purpose:
      "세계관의 큰 구조와 설정 사이의 관계를 한눈에 훑고 싶을 때 사용해요.",
    steps: [
      "현재 채팅의 최초 설정, 장르와 기억장에 있는 확정·검토 중·미정 항목을 갈래별로 보여줘요.",
      "‘자동 마인드맵’ 스위치로 채팅별 자동 갱신을 켜거나 끌 수 있어요. 꺼도 이미 저장된 채팅 설정은 지워지지 않아요.",
      "마인드맵은 관계를 보는 요약 화면이며, 여기서 바꾼 내용이 세계관 설정을 수정하지는 않아요.",
    ],
  },
  {
    icon: Search,
    title: "설정 살펴보기",
    path: "오른쪽 기능 칸 → 설정 살펴보기",
    purpose:
      "아직 정하지 않은 질문, 서로 맞지 않을 수 있는 설정, 이전 기억장 변경을 확인할 때 사용해요.",
    steps: [
      "미정 설정 보관함에 항목을 직접 추가하거나 해결 처리하고, 질문 초안으로 가져와 직접 검토할 수 있어요.",
      "충돌 검토는 이용자가 눌러 실행해요. 후보·이유·출처를 확인하고 기준으로 볼 쪽이나 아직 결정을 보류할지 표시할 수 있어요. 이 선택은 검토 화면에만 반영되며 원문이나 설정을 자동으로 고치지 않아요.",
      "변경 이력에서 원인이 된 대화를 확인하고 이전 기억장으로 되돌릴 수 있어요. 되돌리기도 새 이력으로 남아요.",
    ],
  },
  {
    icon: Film,
    title: "영상·만화 연출 계획",
    path: "오른쪽 기능 칸 → 연출 계획",
    purpose:
      "완성 콘텐츠가 아니라 창작에 참고할 영상 쇼트별 스토리보드나 만화 컷 구성 메모를 잡을 때 사용해요.",
    steps: [
      "영상 스토리보드 또는 만화 컷 구성을 고르고 목표를 적으세요. 영상 길이와 만화 컷 수를 정해 계획을 만들 수 있어요.",
      "참고 이미지 검색은 원본 출처와 제공되는 저작자·라이선스 정보를 함께 보여줘요. 재사용 전 출처에서 조건을 확인하세요.",
      "이 도구는 연출 계획만 만들어요. 대화에서 도움 수준을 ‘초안 제안’으로 바꾸고 요청하면 완성형 텍스트 초안도 쓸 수 있지만, 실제 그림·영상 파일은 생성하지 않아요. 계획과 초안은 설정 기억장에 자동 추가되지 않아요.",
    ],
  },
  {
    icon: BookOpen,
    title: "설정 노트",
    path: "오른쪽 기능 칸 → 설정 노트",
    purpose:
      "대화 중 기준으로 삼는 기존 세계관 원문, 장르, 톤 반전과 현재 도움 수준을 빠르게 확인할 때 사용해요.",
    steps: [
      "이 영역은 현재 기준을 보여주는 참고 노트예요. 설정 원문 자체를 수정하려면 새 대화에서 직접 정리하세요.",
      "도움 수준과 AI 응답 언어는 화면 상단 선택 메뉴에서 바꿀 수 있어요. 바꾼 언어는 새 응답에 적용되고 기존 원문을 번역하지 않아요.",
      "최소 개입은 작품에 설정이 구체적으로 짜여진 경우 간단한 단어 키워드를 추천하고, 세부 제안은 설정·스토리·세계관이 조금 부족할 경우 간단한 대사나 상황을 추천해요. 초안 제안은 요청한 범위의 완성형 텍스트 초안까지 허용해요.",
    ],
  },
  {
    icon: FileText,
    title: "세계관 정리",
    path: "오른쪽 기능 칸 → 세계관 정리",
    purpose:
      "현재까지 기억장에 모인 설정을 한 번에 다시 훑고 싶을 때 사용해요.",
    steps: [
      "저장된 기억장을 기준으로 정리문을 채팅에 추가해요. 확정·검토 중·미정 항목의 구분을 확인하는 데 활용하세요.",
      "원본 설정을 대신 수정하는 기능은 아니에요. 내용을 바꾸려면 직접 편집하거나 대화에서 변경을 요청하세요.",
    ],
  },
  {
    icon: Copy,
    title: "이동용 프롬프트",
    path: "오른쪽 기능 칸 → 이동용 프롬프트",
    purpose: "다른 AI 서비스에서 같은 세계관 작업을 이어가고 싶을 때 사용해요.",
    steps: [
      "현재 장르, 도움 수준, 확정 설정과 검토할 내용을 포함한 이어쓰기용 프롬프트를 채팅에 만들어요.",
      "프롬프트를 복사해 다른 AI에 직접 붙여넣으세요. 계정이나 다른 기기로 자동 전송·동기화되지는 않아요.",
    ],
  },
] as const;

type FeatureGuideWindowProps = {
  onClose: () => void;
};

export default function FeatureGuideWindow({
  onClose,
}: FeatureGuideWindowProps) {
  const dialog = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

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

  return (
    <div
      className="feature-guide-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialog}
        className="feature-guide-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feature-guide-title"
        aria-describedby="feature-guide-intro"
        tabIndex={-1}
      >
        <header className="feature-guide-titlebar">
          <span className="feature-guide-app-icon">
            <HelpCircle size={16} />
          </span>
          <div className="feature-guide-title-copy">
            <strong id="feature-guide-title">세계관 기능 안내</strong>
            <span>도구를 언제, 어떻게 쓰는지 한눈에 확인해요</span>
          </div>
          <button
            ref={closeButton}
            className="retro-window-close"
            type="button"
            aria-label="기능 안내 닫기"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </header>

        <div className="feature-guide-body">
          <p id="feature-guide-intro" className="feature-guide-intro">
            오른쪽 기능 칸의 도구별 사용법과 주의점을 정리했어요. 최소 개입은 작품에
            설정이 구체적으로 짜여진 경우 간단한 단어 키워드를 추천하고, 세부 제안은
            설정·스토리·세계관이 조금 부족할 경우 간단한 대사나 상황을 추천해요.
            초안 제안은 요청한 범위의 완성형 텍스트 초안까지 가능해요. 실제 그림·영상
            파일은 만들지 않고, 초안 설정도 기억장에 자동 반영하지 않아요.
          </p>
          <div className="feature-guide-grid">
            {guideSections.map(section => {
              const Icon = section.icon;
              return (
                <article className="feature-guide-card" key={section.title}>
                  <header className="feature-guide-card-heading">
                    <span className="feature-guide-icon">
                      <Icon size={16} />
                    </span>
                    <div>
                      <h2>{section.title}</h2>
                      <small>{section.path}</small>
                    </div>
                  </header>
                  <p className="feature-guide-purpose">{section.purpose}</p>
                  <ol>
                    {section.steps.map(step => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </article>
              );
            })}
          </div>
          <aside className="feature-guide-storage-note">
            <Archive size={15} />
            <p>
              채팅과 주제 돌림판 목록은 이 브라우저에 저장되며 다른 기기와 자동
              동기화되지 않아요. 기존 버전에서 만든 위키 문서·인물표·이미지는
              새 돌림판으로 변환되거나 자동 삭제되지 않고 ZIP 백업 / 복원에서
              이전 자료로 보존돼요. 백업 파일은 사이드바 아래에서 직접 관리할 수 있어요.
            </p>
          </aside>
        </div>

        <footer className="feature-guide-footer">
          <span>
            필요할 때 오른쪽 기능 칸의 ‘기능 안내’를 다시 열 수 있어요.
          </span>
          <button className="classic-button" type="button" onClick={onClose}>
            닫기
          </button>
        </footer>
      </section>
    </div>
  );
}
