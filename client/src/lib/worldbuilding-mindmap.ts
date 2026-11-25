import { involvementLabels, type WorldChat } from "./worldbuilding-storage";

export type MindMapBranch = {
  id: "source" | "context" | "confirmed" | "pending" | "unresolved";
  title: string;
  className: string;
  items: string[];
};

function compactItems(items: string[], limit = 8): string[] {
  const normalized = items
    .map(item => item.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const visible = normalized.slice(0, limit).map(item => item.length > 150 ? `${item.slice(0, 147)}…` : item);
  if (normalized.length > limit) visible.push(`외 ${normalized.length - limit}개 항목`);
  return visible;
}

export function buildWorldMindMap(chat: WorldChat): MindMapBranch[] {
  const sourceLines = chat.lore.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const context = [
    ...chat.genre,
    chat.toneContrast ? `톤 반전: ${chat.toneContrast}` : "",
    `도움 수준: ${involvementLabels[chat.involvement]}`,
  ];

  return [
    {
      id: "source",
      title: "기준 설정",
      className: "source",
      items: compactItems(sourceLines.length ? sourceLines : ["붙여넣은 설정 원문 없음"]),
    },
    { id: "context", title: "장르·방향", className: "context", items: compactItems(context) },
    { id: "confirmed", title: "확정 설정", className: "confirmed", items: compactItems(chat.memory.confirmed) },
    { id: "pending", title: "검토 중", className: "pending", items: compactItems(chat.memory.pending) },
    { id: "unresolved", title: "미정·빈칸", className: "unresolved", items: compactItems(chat.memory.unresolved) },
  ];
}
