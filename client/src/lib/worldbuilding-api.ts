import type { WorldMessage } from "./worldbuilding-storage";

export function buildConversationInput(messages: WorldMessage[]) {
  return messages
    .filter(message => message.kind !== "summary" && message.kind !== "handoff")
    .slice(-60)
    .map(message => ({ role: message.role, content: message.content }));
}
