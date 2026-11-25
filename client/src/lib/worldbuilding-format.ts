import {
  involvementDescriptions,
  involvementLabels,
  type Involvement,
  type WorldChat,
} from "./worldbuilding-storage";

function memorySection(title: string, items: string[]) {
  return `## ${title}\n${items.length ? items.map(item => `- ${item}`).join("\n") : "- 아직 기록된 항목이 없어요."}`;
}

function chatMetadata(chat: WorldChat) {
  const genre = chat.genre.length ? chat.genre.join(" / ") : "미정";
  const level = `${involvementLabels[chat.involvement]} — ${involvementDescriptions[chat.involvement]}${chat.involvement === "minimal" ? " 더 많은 제안을 요청받아도 이 경계를 넘지 않는다." : ""}`;
  return { genre, level };
}

function creativeBoundary(involvement: Involvement) {
  if (involvement === "minimal") {
    return "최소 개입: 글로 된 짧은 씨앗만 제안하고 대사 예시·완성 초안은 쓰지 않는다. 최소 개입 경계는 더 많은 요청을 받아도 넘지 않는다.";
  }
  if (involvement === "detailed") {
    return "세부 제안: 요청 시 한 줄짜리 짧은 대사 예시를 최대 2개(각 120자 이내) 제공할 수 있지만, 완성 장면·연속 대화·대본은 쓰지 않는다. 설명용 그림만 허용한다.";
  }
  return "초안 제안: 이용자가 요청한 범위에서 컷별 웹툰 콘티·소설 원고·영상 및 기타 대본 등 완성형 텍스트 초안을 작성할 수 있다. 실제 그림·영상 파일은 만들지 않으며, 초안에서 새로 지어낸 설정을 이용자 확인 없이 확정 기억장에 추가하지 않는다.";
}

export function buildWorldSummary(chat: WorldChat) {
  const { genre, level } = chatMetadata(chat);
  return [
    "# 현재까지 세계관 정리",
    `**장르:** ${genre}  \n**현재 관여 수준:** ${level}`,
    ...(chat.toneContrast ? [`**톤 반전:** ${chat.toneContrast}`] : []),
    ...(chat.lore.trim() ? [`## 처음 입력한 설정 원문\n${chat.lore}`] : []),
    memorySection("대화에서 확정된 설정", chat.memory.confirmed),
    memorySection(
      "제안되었지만 미채택·확인 대기 중인 아이디어",
      chat.memory.pending
    ),
    memorySection("논의 중·미정인 부분", chat.memory.unresolved),
  ].join("\n\n");
}

export function buildHandoffPrompt(chat: WorldChat) {
  const { genre, level } = chatMetadata(chat);
  return [
    "# 이동용 프롬프트",
    `아래 내용을 이어받아 창작자를 돕는다. ${creativeBoundary(chat.involvement)} 설정의 모순은 먼저 질문하고, 명시적으로 비워둔 부분은 어떤 경우에도 임의로 채우지 않는다. 새 종족·규칙 등 요소를 추가하기 전에 허락을 구한다.`,
    `## 장르\n${genre}`,
    `## 현재 관여 수준\n${level}`,
    ...(chat.toneContrast ? [`## 톤 반전 요소\n${chat.toneContrast}`] : []),
    ...(chat.lore.trim()
      ? [
          `## 사용자가 처음 입력한 세계관 설정 원문\n아래 원문을 왜곡하거나 재작성하지 않는다.\n\n${chat.lore}`,
        ]
      : []),
    memorySection("대화에서 확정된 설정", chat.memory.confirmed),
    memorySection("미채택·확인 대기 중인 아이디어", chat.memory.pending),
    memorySection("논의 중·미정인 부분", chat.memory.unresolved),
  ].join("\n\n");
}
