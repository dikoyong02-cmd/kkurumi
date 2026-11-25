import { describe, expect, it } from "vitest";
import {
  buildProductionSystemPrompt,
  parseProductionPlan,
} from "./worldbuilding-production";

const videoPlan = {
  mode: "video",
  title: "빛이 들어오는 순간",
  overview: "정적에서 시작해 넓은 공간으로 시선을 확장한다.",
  shots: [
    {
      number: 1,
      beat: "정적",
      duration: "3초",
      shotType: "익스트림 클로즈업",
      camera: "고정",
      composition: "화면 구석의 작은 빛",
      soundOrTransition: "낮은 실내음",
    },
    {
      number: 2,
      beat: "흔들림",
      duration: "4초",
      shotType: "클로즈업",
      camera: "느린 틸트",
      composition: "빛을 향한 대각선",
      soundOrTransition: "짧은 전환",
    },
    {
      number: 3,
      beat: "확장",
      duration: "5초",
      shotType: "미디엄",
      camera: "후진 이동",
      composition: "인물과 배경의 거리",
      soundOrTransition: "잔향",
    },
    {
      number: 4,
      beat: "여운",
      duration: "3초",
      shotType: "와이드",
      camera: "고정",
      composition: "여백을 남긴 중앙",
      soundOrTransition: "페이드 아웃",
    },
  ],
};

const comicPlan = {
  mode: "comic",
  title: "시선이 이동하는 페이지",
  overview: "큰 컷과 작은 인셋으로 속도를 조절한다.",
  panels: [
    {
      number: 1,
      frameShape: "wide",
      panelSize: "와이드",
      framing: "넓은 공간",
      focalPoint: "왼쪽 위",
      eyeFlow: "오른쪽 아래로",
      balloonPlacement: "상단 여백",
      rhythm: "느리게 시작",
    },
    {
      number: 2,
      frameShape: "square",
      panelSize: "정사각",
      framing: "손 클로즈업",
      focalPoint: "중앙",
      eyeFlow: "손끝 방향",
      balloonPlacement: "오른쪽 바깥 여백",
      rhythm: "짧은 박자",
    },
    {
      number: 3,
      frameShape: "vertical",
      panelSize: "세로 컷",
      framing: "실루엣",
      focalPoint: "아래쪽",
      eyeFlow: "위에서 아래",
      balloonPlacement: "상단 빈 공간",
      rhythm: "잠시 멈춤",
    },
    {
      number: 4,
      frameShape: "inset",
      panelSize: "인셋",
      framing: "작은 디테일",
      focalPoint: "오른쪽",
      eyeFlow: "다음 컷으로 연결",
      balloonPlacement: "말풍선 없음",
      rhythm: "빠른 강조",
    },
  ],
};

describe("production plan validation", () => {
  it("keeps production requests to text planning and forbids finished works at every involvement level", () => {
    for (const involvement of ["minimal", "detailed", "draft"] as const) {
      const prompt = buildProductionSystemPrompt(
        "video",
        "ko",
        30,
        6,
        involvement
      );
      expect(prompt).toContain("finished webtoon, comic page/art, novel");
      expect(prompt).toContain(
        "written production plan, not the requested media itself"
      );
      expect(prompt).toContain(
        "Do not resurface a past unresolved or deliberately blank setting"
      );
    }
    expect(
      buildProductionSystemPrompt("comic", "ko", 30, 6, "minimal")
    ).toContain("strictly text-only and concise");
  });

  it("accepts a short numbered video storyboard", () => {
    expect(parseProductionPlan(JSON.stringify(videoPlan), "video", 6)).toEqual(
      videoPlan
    );
  });

  it("accepts a comic page with the requested panel count", () => {
    expect(parseProductionPlan(JSON.stringify(comicPlan), "comic", 4)).toEqual(
      comicPlan
    );
    expect(
      parseProductionPlan(JSON.stringify(comicPlan), "comic", 6)
    ).toBeNull();
  });

  it("rejects skipped panel numbering and dialogue fields", () => {
    const skipped = {
      ...comicPlan,
      panels: comicPlan.panels.map((panel, index) => ({
        ...panel,
        number: index === 1 ? 5 : panel.number,
      })),
    };
    expect(parseProductionPlan(JSON.stringify(skipped), "comic", 4)).toBeNull();

    const dialogue = {
      ...videoPlan,
      shots: videoPlan.shots.map((shot, index) =>
        index === 0 ? { ...shot, beat: "대사: 문을 열어" } : shot
      ),
    };
    expect(
      parseProductionPlan(JSON.stringify(dialogue), "video", 6)
    ).toBeNull();
  });
});
