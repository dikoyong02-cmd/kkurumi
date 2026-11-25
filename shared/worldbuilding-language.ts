import { z } from "zod";

export const replyLanguageSchema = z.enum(["ko", "en", "ja", "zh"]);
export type ReplyLanguage = z.infer<typeof replyLanguageSchema>;

export const replyLanguageLabels: Record<ReplyLanguage, string> = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  zh: "简体中文",
};
