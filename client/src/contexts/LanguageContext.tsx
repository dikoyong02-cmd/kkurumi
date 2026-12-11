import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { replyLanguageLabels, type ReplyLanguage } from "@shared/worldbuilding-language";
import { appShellCopies, type AppShellCopy } from "./AppShellCopy";

const UI_LANGUAGE_KEY = "kkurumi-ui-language";

type UiCopy = {
  appTagline: string;
  workspace: string;
  newWorld: string;
  newChat: string;
  helpLevel: string;
  responseLanguage: string;
  screenLanguage: string;
  chat: string;
  roulette: string;
  backToChat: string;
  install: string;
};

const copies: Record<ReplyLanguage, UiCopy> = {
  ko: { appTagline: "창작의 작은 씨앗", workspace: "작업실", newWorld: "새 세계관", newChat: "새 세계관 채팅", helpLevel: "도움 수준", responseLanguage: "AI 응답 언어", screenLanguage: "화면 언어", chat: "대화", roulette: "주제 돌림판", backToChat: "대화로 돌아가기", install: "앱으로 설치" },
  en: { appTagline: "Small seeds for making", workspace: "Workspace", newWorld: "New world", newChat: "New world chat", helpLevel: "Help level", responseLanguage: "AI response language", screenLanguage: "Screen language", chat: "Chat", roulette: "Topic roulette", backToChat: "Back to chat", install: "Install app" },
  ja: { appTagline: "創作の小さな種", workspace: "ワークスペース", newWorld: "新しい世界観", newChat: "新しい世界観チャット", helpLevel: "サポートレベル", responseLanguage: "AIの回答言語", screenLanguage: "画面の言語", chat: "チャット", roulette: "テーマルーレット", backToChat: "チャットに戻る", install: "アプリとしてインストール" },
  zh: { appTagline: "创作的小小种子", workspace: "工作室", newWorld: "新世界观", newChat: "新世界观对话", helpLevel: "帮助程度", responseLanguage: "AI 回复语言", screenLanguage: "界面语言", chat: "对话", roulette: "主题转盘", backToChat: "返回对话", install: "安装应用" },
};

type LanguageContextValue = { uiLanguage: ReplyLanguage; setUiLanguage: (language: ReplyLanguage) => void; labels: typeof replyLanguageLabels; copy: UiCopy & AppShellCopy };
const LanguageContext = createContext<LanguageContextValue | null>(null);

function readLanguage(): ReplyLanguage {
  if (typeof window === "undefined") return "ko";
  try {
    const stored = window.localStorage.getItem(UI_LANGUAGE_KEY);
    if (stored && stored in replyLanguageLabels) return stored as ReplyLanguage;
  } catch { /* continue with browser locale */ }
  const locale = window.navigator.language.toLowerCase();
  if (locale.startsWith("en")) return "en";
  if (locale.startsWith("ja")) return "ja";
  if (locale.startsWith("zh")) return "zh";
  return "ko";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [uiLanguage, setUiLanguageState] = useState<ReplyLanguage>(readLanguage);
  const setUiLanguage = (language: ReplyLanguage) => {
    setUiLanguageState(language);
    try { window.localStorage.setItem(UI_LANGUAGE_KEY, language); } catch { /* selection remains active for this session */ }
  };

  useEffect(() => {
    document.documentElement.lang = uiLanguage;
  }, [uiLanguage]);

  const value = useMemo(() => ({ uiLanguage, setUiLanguage, labels: replyLanguageLabels, copy: { ...copies[uiLanguage], ...appShellCopies[uiLanguage] } }), [uiLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used inside LanguageProvider");
  return value;
}
