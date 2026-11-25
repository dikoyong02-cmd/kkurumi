import { z } from "zod";

export const memorySchema = z
  .object({
    confirmed: z.array(z.string().min(1).max(500)).max(30),
    pending: z.array(z.string().min(1).max(500)).max(30),
    unresolved: z.array(z.string().min(1).max(500)).max(30),
  })
  .strict();

export const aiReplySchema = z
  .object({
    lead: z.string().max(200),
    body: z.string().max(30_000).optional(),
    dialogue: z.array(z.string().trim().min(1).max(120)).max(2).optional(),
    seeds: z.array(z.string().max(100)).max(3),
    question: z.string().max(160),
    memory: memorySchema,
  })
  .strict();

export type Memory = z.infer<typeof memorySchema>;
export type AiReply = z.infer<typeof aiReplySchema>;
export type ReplyInvolvement = "minimal" | "detailed" | "draft";

export function parseAiReply(
  raw: string,
  involvement: ReplyInvolvement = "minimal"
): AiReply | null {
  const unwrapped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const firstBrace = unwrapped.indexOf("{");
  const lastBrace = unwrapped.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;
  try {
    const parsed: unknown = JSON.parse(
      unwrapped.slice(firstBrace, lastBrace + 1)
    );
    const checked = aiReplySchema.safeParse(parsed);
    if (!checked.success) return null;

    const body = checked.data.body ?? "";
    const dialogue = checked.data.dialogue ?? [];
    const bodyLimit = involvement === "draft" ? 30_000 : 12_000;
    if (body.length > bodyLimit) return null;
    if (dialogue.length > 0 && involvement !== "detailed") return null;
    if (dialogue.some(line => /[\r\n]/.test(line))) return null;

    const candidateText = [
      checked.data.lead,
      ...checked.data.seeds,
      checked.data.question,
    ].join(" ");
    if (!candidateText.trim() && !body.trim() && dialogue.length === 0)
      return null;
    if (
      /["“”‘’]|(?:라고\s*(?:말했|속삭였|대답했)|대사\s*:|장면\s*묘사)/.test(
        candidateText
      )
    )
      return null;

    const scriptLikeBody =
      /(?:라고\s*(?:말했|속삭였|대답했)|(?:^|\n)\s*(?:대사|장면(?:\s*\d+)?|컷\s*\d+|[가-힣A-Za-z]{1,4})\s*[:：]\s*[^:\n]+)/m;
    const consecutiveQuotedDialogueLines =
      /(?:^|\n)\s*(?:[-*>]\s*)?[“"][^“”"\n]{1,120}[”"]\s*\n\s*(?:[-*>]\s*)?[“"][^“”"\n]{1,120}[”"]/m;
    if (
      involvement !== "draft" &&
      (scriptLikeBody.test(body) || consecutiveQuotedDialogueLines.test(body))
    )
      return null;
    return checked.data;
  } catch {
    return null;
  }
}

export function renderSeedReply(reply: AiReply, involvement: ReplyInvolvement) {
  const lead = reply.lead.trim();
  const seedLimit = involvement === "minimal" ? 1 : 3;
  const seeds = reply.seeds
    .map(seed => seed.trim())
    .filter(Boolean)
    .slice(0, seedLimit);
  const question = reply.question.trim();
  const body = reply.body?.trim() ?? "";

  if (involvement === "draft" && body) {
    return [lead, body].filter(Boolean).join("\n\n");
  }

  const dialogue =
    involvement === "detailed" ? (reply.dialogue ?? []).filter(Boolean) : [];
  const dialogueExample = dialogue.length
    ? ["**짧은 대사 예시**", ...dialogue.map(line => `> ${line}`)].join("\n")
    : "";

  return [
    ...(lead ? [lead] : []),
    ...(body ? [body] : []),
    ...(dialogueExample ? [dialogueExample] : []),
    ...seeds.map(seed => `- ${seed}`),
    ...(question ? [question] : []),
  ].join("\n\n");
}

export function memoryForAssistantContext(
  memory: Memory
): Pick<Memory, "confirmed" | "pending"> {
  return {
    confirmed: [...memory.confirmed],
    pending: [...memory.pending],
  };
}

function normalizeMemoryText(value: string) {
  return value
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("ko-KR");
}

export function mergeUnresolvedMemory(
  replyMemory: Memory,
  previousMemory: Memory,
  latestUserMessage: string
): Memory {
  const unresolved = [...previousMemory.unresolved];
  const seen = new Set(unresolved.map(normalizeMemoryText));
  const latestText = normalizeMemoryText(latestUserMessage);
  for (const item of replyMemory.unresolved) {
    const key = normalizeMemoryText(item);
    if (key.length < 2 || !latestText.includes(key) || seen.has(key)) continue;
    seen.add(key);
    unresolved.push(item);
    if (unresolved.length >= 30) break;
  }
  return { ...replyMemory, unresolved: unresolved.slice(0, 30) };
}

export function memoryForInvolvement(
  replyMemory: Memory,
  previousMemory: Memory,
  latestUserMessage: string,
  involvement: ReplyInvolvement
): Memory {
  if (involvement === "draft") {
    return {
      confirmed: [...previousMemory.confirmed],
      pending: [...previousMemory.pending],
      unresolved: [...previousMemory.unresolved],
    };
  }
  return mergeUnresolvedMemory(replyMemory, previousMemory, latestUserMessage);
}
