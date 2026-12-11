import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, ArrowDown, Bookmark, BookOpen, Check, ChevronDown, Copy, Dices, Download, FileText, Leaf, Menu, MessageCircle,
  Film, HelpCircle, Languages, Map as MapIcon, Moon, Network, Plus, Search, Send, Sparkles, Sun, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import FeatureGuideWindow from "@/components/FeatureGuideWindow";
import MindmapWindow from "@/components/MindmapWindow";
import MapMakerWindow from "@/components/MapMakerWindow";
import ProductionPlannerWindow from "@/components/ProductionPlannerWindow";
import WorldSettingToolsWindow from "@/components/WorldSettingToolsWindow";
import "@/components/LanguageControl.css";
import SetupWizard from "@/components/SetupWizard";
import WorldbuildingBackupDialog from "@/components/WorldbuildingBackupDialog";
import TopicRouletteWindow from "@/components/TopicRouletteWindow";
import { useTheme } from "@/contexts/ThemeContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { isWorldseedRestoreInProgress, WORLDSEED_RESTORE_ACTIVE, WORLDSEED_RESTORE_MARKER_KEY } from "@/lib/backup-restore-state";
import { buildConversationInput } from "@/lib/worldbuilding-api";
import { buildHandoffPrompt, buildWorldSummary } from "@/lib/worldbuilding-format";
import { deleteWikiImage } from "@/lib/wiki-image-storage";
import { readWorldWiki, removeWorldWikiForChat } from "@/lib/worldbuilding-wiki";
import {
  createId, involvementDescriptions, involvementLabels, loadWorldChats, recordWorldSettingChange, saveWorldChats,
  type Involvement, type ReplyMode, type WorldChat, type WorldMessage, type WorldSettingHistoryEntry,
} from "@/lib/worldbuilding-storage";

const ReactMarkdown = lazy(() => import("react-markdown").then(module => ({ default: module.default })));
const MASCOT_IMAGE = "/manus-storage/async-images/SG61sh8mqLKRpdyrVrDqJZ/image-1.webp";

function WorldseedMascot({ className = "", alt = "꾸러미 마스코트" }: { className?: string; alt?: string }) {
  return <img className={`worldseed-mascot ${className}`.trim()} src={MASCOT_IMAGE} alt={alt} />;
}

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const QUICK_PROMPTS: Record<"ko" | "en" | "ja" | "zh", string[]> = {
  ko: ["이 세계관에 어울리는 소재 씨앗을 부탁해요", "이미 정한 설정 안에서 막힌 부분을 같이 살펴봐줘", "아직 비워둔 곳은 건드리지 않고 질문을 던져줘"],
  en: ["Suggest a small idea seed for this world.", "Help me explore a difficult part without changing established settings.", "Ask me questions without filling in any intentional blanks."],
  ja: ["この世界観に合う小さなアイデアの種をください。", "確定した設定を変えずに、行き詰まった部分を一緒に考えてください。", "空白を埋めずに、考えるための質問をしてください。"],
  zh: ["请为这个世界观提供一个小小的灵感种子。", "不要更改已确定的设定，帮我一起看看卡住的部分。", "不要填补留白，请提出一些引导我思考的问题。"],
};


const levelPhrases: Array<[RegExp, Involvement]> = [
  [/(?:관여도|개입\s*수준|도움\s*수준)\s*(?:을|를)?\s*최소\s*개입(?:으로|로)?\s*(?:바꿔|변경|전환|해줘|설정|진행)/, "minimal"],
  [/(?:관여도|개입\s*수준|도움\s*수준)\s*(?:을|를)?\s*세부\s*제안(?:으로|로)?\s*(?:바꿔|변경|전환|해줘|설정|진행)/, "detailed"],
  [/(?:관여도|개입\s*수준|도움\s*수준)\s*(?:을|를)?\s*초안\s*제안(?:으로|로)?\s*(?:바꿔|변경|전환|해줘|설정|진행)/, "draft"],
  [/최소\s*개입(?:으로|로)\s*(?:바꿔|변경|전환|해줘|설정|진행)/, "minimal"],
  [/세부\s*제안(?:으로|로)\s*(?:바꿔|변경|전환|해줘|설정|진행)/, "detailed"],
  [/초안\s*제안(?:으로|로)\s*(?:바꿔|변경|전환|해줘|설정|진행)/, "draft"],
];

function formatTime(value: string) {
  return new Intl.DateTimeFormat(document.documentElement.lang || "ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function makeTitle(message: string) {
  const normalized = message.replace(/\s+/g, " ").trim();
  return normalized.length > 30 ? `${normalized.slice(0, 30)}…` : normalized || "새 세계관";
}

export default function Home() {
  const { theme, toggleTheme } = useTheme();
  const { uiLanguage, setUiLanguage, labels, copy } = useLanguage();
  const replyLanguage = uiLanguage;
  const [initialChats] = useState(() => loadWorldChats());
  const [chats, setChats] = useState<WorldChat[]>(initialChats);
  const [activeChatId, setActiveChatId] = useState<string | null>(initialChats[0]?.id ?? null);
  const [setupOpen, setSetupOpen] = useState(initialChats.length === 0);
  const [draft, setDraft] = useState("");
  const [busyChatId, setBusyChatId] = useState<string | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showLore, setShowLore] = useState(false);
  const [showMindmap, setShowMindmap] = useState(false);
  const [mapMakerOpen, setMapMakerOpen] = useState(false);
  const [productionPlannerOpen, setProductionPlannerOpen] = useState(false);
  const [worldSettingsOpen, setWorldSettingsOpen] = useState(false);
  const [featureGuideOpen, setFeatureGuideOpen] = useState(false);
  const [sourceFocusId, setSourceFocusId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"chat" | "roulette">("chat");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [otherTabRestore, setOtherTabRestore] = useState(() => isWorldseedRestoreInProgress());
  const [storageWarning, setStorageWarning] = useState(false);
  const [lastCopiedId, setLastCopiedId] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const restoreNotice = useRef<HTMLElement>(null);
  const endOfMessages = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const mutation = trpc.worldbuilding.reply.useMutation();

  useEffect(() => {
    try {
      saveWorldChats(chats);
      setStorageWarning(false);
    } catch {
      setStorageWarning(true);
    }
  }, [chats]);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
      toast.success("월드시드를 앱으로 설치했어요.");
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  useEffect(() => {
    const syncRestoreLock = (event: StorageEvent) => {
      if (event.key !== WORLDSEED_RESTORE_MARKER_KEY) return;
      if (event.newValue === WORLDSEED_RESTORE_ACTIVE) {
        setOtherTabRestore(true);
        return;
      }
      if (event.oldValue === WORLDSEED_RESTORE_ACTIVE && event.newValue === null) {
        window.location.reload();
      }
    };
    window.addEventListener("storage", syncRestoreLock);
    return () => window.removeEventListener("storage", syncRestoreLock);
  }, []);

  useEffect(() => {
    if (otherTabRestore) restoreNotice.current?.focus();
  }, [otherTabRestore]);

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeChatId, chats, busyChatId]);

  useEffect(() => {
    if (!sourceFocusId || activeView !== "chat") return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(`world-message-${sourceFocusId}`);
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.focus({ preventScroll: true });
    });
    const timer = window.setTimeout(() => setSourceFocusId(null), 2_800);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [sourceFocusId, activeView]);

  const sortedChats = useMemo(() => [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [chats]);
  const visibleChats = useMemo(() => sortedChats.filter(chat => !favoritesOnly || chat.favorite), [sortedChats, favoritesOnly]);
  const favoriteCount = chats.filter(chat => chat.favorite).length;
  const activeChat = chats.find(chat => chat.id === activeChatId) ?? null;
  const isBusy = busyChatId === activeChat?.id;

  const updateChat = (id: string, updater: (chat: WorldChat) => WorldChat) => {
    setChats(current => current.map(chat => chat.id === id ? updater(chat) : chat));
  };

  // 위키 편집 화면은 은퇴했지만, 기존 자료 삭제·백업 흐름이 호출하는
  // flush 지점은 호환성을 위해 유지합니다. 현재는 편집 중인 위키가 없습니다.
  const flushActiveWiki = () => true;

  const toggleRouletteView = () => {
    setWorldSettingsOpen(false);
    setShowLore(false);
    setShowMindmap(false);
    setProductionPlannerOpen(false);
    setActiveView(view => view === "roulette" ? "chat" : "roulette");
  };

  const returnToChatView = () => {
    setActiveView("chat");
    return true;
  };

  const useRouletteTopic = (topic: string) => {
    setDraft(topic);
    setActiveView("chat");
    window.requestAnimationFrame(() => composerInput.current?.focus());
  };

  const openSourceMessage = (messageId: string) => {
    setWorldSettingsOpen(false);
    setShowLore(false);
    setShowMindmap(false);
    setProductionPlannerOpen(false);
    setSourceFocusId(messageId);
    setActiveView("chat");
  };

  const useUnresolvedItemAsDraft = (item: string) => {
    setDraft(`아직 정하지 않은 설정: ${item}\n\n이 내용을 단정하거나 대신 정하지 말고, 내가 직접 판단할 수 있도록 질문이나 확인할 점만 제안해줘.`);
    setWorldSettingsOpen(false);
    setActiveView("chat");
    toast.info("질문 초안을 입력 칸에 넣었어요. 확인한 뒤 직접 보내세요.");
  };

  const restoreSettingHistory = (entry: WorldSettingHistoryEntry) => {
    if (!activeChat) return;
    updateChat(activeChat.id, current => recordWorldSettingChange(current, entry.before, {
      summary: `이력 ${formatTime(entry.changedAt)} 이전 상태로 되돌림`,
    }));
    toast.success("기억장을 이전 상태로 되돌렸어요. 이 되돌리기도 새 이력으로 기록됩니다.");
  };

  const createChat = (chat: WorldChat) => {
    setChats(current => [chat, ...current]);
    setActiveChatId(chat.id);
    setSetupOpen(false);
    setDraft("");
    setShowLore(false);
    setShowMindmap(false);
    setProductionPlannerOpen(false);
    setWorldSettingsOpen(false);
    setActiveView("chat");
    setFavoritesOnly(false);
    setMobileSidebarOpen(false);
    toast.success("새 작업실을 만들었어요.");
  };

  const installApp = async () => {
    if (isStandalone) {
      toast.info("이미 앱으로 사용 중이에요.");
      return;
    }
    if (!installPrompt) {
      toast.info("브라우저 메뉴에서 ‘앱 설치’ 또는 ‘홈 화면에 추가’를 선택해 주세요.");
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    if (choice.outcome === "accepted") toast.success("홈 화면에서 바로 열 수 있어요.");
  };

  const addMessage = (chatId: string, message: WorldMessage) => {
    updateChat(chatId, chat => ({ ...chat, messages: [...chat.messages, message], updatedAt: message.createdAt }));
  };

  const changeInvolvement = (chat: WorldChat, level: Involvement, userRequested = false, requestText = "") => {
    if (chat.involvement === level) return;
    const now = new Date().toISOString();
    const acknowledgement = `이제부터는 **${involvementLabels[level]}** 수준으로 진행할게요. ${level === "minimal" ? "막힌 지점에만 작게 도움을 드리고, 더 많은 아이디어를 요청하셔도 이 경계를 지킬게요." : involvementDescriptions[level]}`;
    updateChat(chat.id, current => ({
      ...current,
      involvement: level,
      updatedAt: now,
      messages: [
        ...current.messages,
        ...(userRequested && requestText ? [{ id: createId(), role: "user" as const, content: requestText, createdAt: now }] : []),
        { id: createId(), role: "assistant", content: acknowledgement, createdAt: now },
      ],
    }));
  };

  const executeRequest = async (chat: WorldChat, messageList: WorldMessage[], mode: ReplyMode) => {
    if (mode !== "chat") {
      const answer: WorldMessage = {
        id: createId(),
        role: "assistant",
        content: mode === "summary" ? buildWorldSummary(chat) : buildHandoffPrompt(chat),
        kind: mode,
        createdAt: new Date().toISOString(),
      };
      addMessage(chat.id, answer);
      return;
    }
    if (busyChatId) return;
    setBusyChatId(chat.id);
    try {
      const result = await mutation.mutateAsync({
        genre: chat.genre,
        lore: chat.lore,
        toneContrast: chat.toneContrast,
        involvement: chat.involvement,
        replyLanguage,
        memory: chat.memory,
        messages: buildConversationInput(messageList),
      });
      const answer: WorldMessage = {
        id: createId(),
        role: "assistant",
        content: result.response,
        createdAt: new Date().toISOString(),
      };
      const sourceMessage = [...messageList].reverse().find(message => message.role === "user");
      updateChat(chat.id, current => {
        const withHistory = recordWorldSettingChange(current, result.memory, {
          summary: "AI 응답에 따른 기억장 변경",
          sourceMessageId: sourceMessage?.id ?? null,
          changedAt: answer.createdAt,
        });
        return { ...withHistory, messages: [...current.messages, answer], updatedAt: answer.createdAt };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "응답에 실패했어요. 입력은 남아 있으니 다시 시도해 주세요.";
      toast.error(message);
    } finally {
      setBusyChatId(null);
    }
  };

  const sendMessage = async (rawText: string, explicitMode?: ReplyMode) => {
    const chat = activeChat;
    const content = rawText.trim();
    if (!chat || !content || busyChatId) return;

    const requestedLevel = levelPhrases.find(([pattern]) => pattern.test(content))?.[1];
    if (requestedLevel) {
      changeInvolvement(chat, requestedLevel, true, content);
      setDraft("");
      return;
    }

    const mode = explicitMode ?? (
      /이동용\s*프롬프트|다른\s*AI.*이어|다른\s*계정.*이어/.test(content) ? "handoff" :
      /정리해\s*줘|정리해줘|현재까지\s*정리/.test(content) ? "summary" : "chat"
    );
    const now = new Date().toISOString();
    const userMessage: WorldMessage = { id: createId(), role: "user", content, createdAt: now };
    const messages = [...chat.messages, userMessage];
    updateChat(chat.id, current => ({
      ...current,
      title: current.messages.filter(item => item.role === "user").length === 0 ? makeTitle(content) : current.title,
      messages,
      updatedAt: now,
    }));
    setDraft("");
    await executeRequest(chat, messages, mode);
  };

  const copyMessage = async (message: WorldMessage) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setLastCopiedId(message.id);
      window.setTimeout(() => setLastCopiedId(current => current === message.id ? null : current), 1800);
      toast.success(message.kind === "handoff" ? "이동용 프롬프트를 복사했어요." : "내용을 복사했어요.");
    } catch {
      toast.error("복사할 수 없었어요. 브라우저의 클립보드 권한을 확인해 주세요.");
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void sendMessage(draft);
  };

  const activeChanged = (level: Involvement) => {
    if (activeChat) changeInvolvement(activeChat, level);
  };

  const handleDeleteChat = async (chat: WorldChat) => {
    if (!flushActiveWiki()) return;
    const wikiStore = readWorldWiki();
    if (!wikiStore.writable) {
      toast.error("이전 위키 자료를 확인할 수 없어 채팅 삭제를 중단했어요. 위키 JSON을 백업하거나 저장소 문제를 해결한 뒤 다시 시도해 주세요.");
      return;
    }
    const wikiCount = wikiStore.entries.filter(entry => entry.worldId === chat.id).length;
    const wikiNotice = wikiCount ? ` 연결된 이전 위키 자료 ${wikiCount}개와 인물 이미지도 함께 삭제됩니다.` : "";
    if (!window.confirm(`“${chat.title}” 채팅을 이 브라우저에서 삭제할까요?${wikiNotice} 삭제한 대화와 이전 자료는 복구할 수 없어요.`)) return;
    const remaining = chats.filter(item => item.id !== chat.id);
    try {
      saveWorldChats(remaining);
    } catch {
      toast.error("채팅 기록을 저장하지 못해 삭제를 취소했어요. 브라우저 저장 공간을 확인해 주세요.");
      return;
    }

    let imageIds: string[];
    try {
      imageIds = removeWorldWikiForChat(chat.id);
    } catch {
      try {
        saveWorldChats(chats);
      } catch {
        setStorageWarning(true);
      }
      toast.error("연결된 이전 위키 자료를 안전하게 정리하지 못해 채팅 삭제를 취소했어요.");
      return;
    }

    setChats(remaining);
    if (activeChatId === chat.id) {
      setActiveChatId(remaining[0]?.id ?? null);
      setActiveView("chat");
      setShowMindmap(false);
      setProductionPlannerOpen(false);
      setShowLore(false);
    }
    const imageResults = await Promise.allSettled(imageIds.map(id => deleteWikiImage(id)));
    toast.success(wikiCount ? "채팅과 연결된 이전 자료를 삭제했어요." : "채팅을 삭제했어요.");
    if (imageResults.some(result => result.status === "rejected")) {
      toast.error("이전 자료는 삭제했지만 저장소의 사진 일부를 정리하지 못했어요.");
    }
  };

  const handleToggleFavorite = (chat: WorldChat) => {
    const favorite = !chat.favorite;
    setChats(current => current.map(item => item.id === chat.id ? { ...item, favorite } : item));
    toast.success(favorite ? "즐겨찾기에 추가했어요." : "즐겨찾기에서 해제했어요.");
  };

  const handleToggleAutoMindmap = (chatId: string) => {
    updateChat(chatId, current => ({ ...current, autoMindmap: !current.autoMindmap }));
  };

  const toolsUnavailable = !activeChat || setupOpen;

  return (
    <div className="app-frame">
      {mobileSidebarOpen && <button className="mobile-backdrop" aria-label="메뉴 닫기" inert={otherTabRestore} onClick={() => setMobileSidebarOpen(false)} />}
      <aside className={`sidebar ${mobileSidebarOpen ? "mobile-open" : ""}`} inert={otherTabRestore} aria-hidden={otherTabRestore}>
        <div className="brand-row">
          <div className="brand-mark"><WorldseedMascot /></div>
          <div className="brand-copy"><strong>꾸러미</strong><span>{copy.appTagline}</span></div>
          <button className="icon-button sidebar-close" aria-label="메뉴 닫기" onClick={() => setMobileSidebarOpen(false)}><X size={18} /></button>
        </div>
        <button className="new-chat-button" onClick={() => { if (!flushActiveWiki()) return; setSetupOpen(true); setMobileSidebarOpen(false); setShowMindmap(false); setProductionPlannerOpen(false); setActiveView("chat"); setFavoritesOnly(false); }}><Plus size={18} /><span>{copy.newChat}</span><span className="new-chat-shortcut">{copy.newWorld}</span></button>
        <div className="sidebar-section-title"><span>{favoritesOnly ? "즐겨찾기" : "내 작업실"}</span><button type="button" className={`favorites-filter-toggle ${favoritesOnly ? "active" : ""}`} aria-pressed={favoritesOnly} aria-label={favoritesOnly ? "전체 채팅 보기" : "즐겨찾기한 채팅만 보기"} onClick={() => setFavoritesOnly(value => !value)}><Bookmark size={12} /><span>{favoritesOnly ? copy.all : copy.favorites}</span></button><span className="chat-count">{favoritesOnly ? favoriteCount : chats.length}</span></div>
        <div className="chat-list">
          {visibleChats.length === 0 ? <div className="sidebar-empty"><Bookmark size={19} /><p>{favoritesOnly ? <>{copy.noFavorites}<br />{copy.chooseBookmark}</> : <>{copy.noWorlds}<br />{copy.firstWorkspace}</>}</p>{favoritesOnly && <button type="button" className="quiet-button" onClick={() => setFavoritesOnly(false)}>{copy.all} {copy.chat}</button>}</div> : visibleChats.map(chat => (
            <div key={chat.id} className={`chat-list-item ${chat.id === activeChatId && !setupOpen ? "active" : ""}`}>
              <button className="chat-select" onClick={() => { if (!flushActiveWiki()) return; setActiveChatId(chat.id); setSetupOpen(false); setMobileSidebarOpen(false); setShowLore(false); setShowMindmap(false); setProductionPlannerOpen(false); setActiveView("chat"); }}>
                <span className="chat-item-icon"><MessageCircle size={16} /></span><span className="chat-item-copy"><strong>{chat.title}</strong><small>{chat.genre.slice(0, 2).join(" · ") || copy.worldWork}</small></span>
              </button>
              <button type="button" className={`chat-favorite ${chat.favorite ? "is-favorite" : ""}`} aria-pressed={chat.favorite} aria-label={chat.favorite ? `${chat.title} 즐겨찾기 해제` : `${chat.title} 즐겨찾기 추가`} title={chat.favorite ? "즐겨찾기 해제" : "즐겨찾기 추가"} onClick={() => handleToggleFavorite(chat)}><Bookmark size={14} fill={chat.favorite ? "currentColor" : "none"} /></button>
              <button className="chat-delete" aria-label={`${chat.title} 채팅 삭제`} title={copy.deleteChat} onClick={() => void handleDeleteChat(chat)}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
        <div className="sidebar-bottom">
          <button className="theme-toggle" type="button" aria-pressed={theme === "dark"} aria-label={theme === "dark" ? "다크 모드 끄기" : "다크 모드 켜기"} onClick={() => toggleTheme?.()}>
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            <span>{theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환"}</span>
          </button>
          <button className="backup-open-button" type="button" aria-label={copy.backup} onClick={() => {
            if (!flushActiveWiki()) {
              toast.error("이전 위키 자료 변경을 저장하지 못해 ZIP 백업 창을 열지 않았어요.");
              return;
            }
            setBackupOpen(true);
            setMobileSidebarOpen(false);
          }}>
            <Archive size={15} /><span>{copy.backup}</span>
          </button>
          {!isStandalone && <button className="install-app-button" type="button" onClick={() => void installApp()}>
            <Download size={15} /><span>{installPrompt ? copy.install : copy.addHome}</span><small>PWA</small>
          </button>}
          <div className="local-storage-badge"><span className="status-pip" />이 기기에만 저장 중</div>
          <p>{copy.noAccount}<br />{copy.noSync}</p>
          <span className="sidebar-version">세계관 씨앗 · 창작 작업실</span>
        </div>
      </aside>

      <main className="workspace" inert={otherTabRestore} aria-hidden={otherTabRestore}>
        <header className="workspace-header">
          <div className="header-left"><button className="icon-button mobile-menu" aria-label={copy.menu} onClick={() => setMobileSidebarOpen(true)}><Menu size={20} /></button><div className="breadcrumb"><span>{copy.workspace}</span><span className="breadcrumb-sep">/</span><strong>{activeView === "roulette" ? copy.roulette : setupOpen ? copy.newWorld : activeChat?.title ?? copy.chat}</strong></div></div>
          <div className="header-actions">
            <label className="language-control ui-language-control"><Languages size={14} /><span className="sr-only">{copy.responseLanguage} / {copy.screenLanguage}</span><select aria-label={`${copy.screenLanguage} · ${copy.responseLanguage}`} value={uiLanguage} onChange={event => setUiLanguage(event.target.value as typeof uiLanguage)}>{(Object.keys(labels) as typeof uiLanguage[]).map(language => <option key={language} value={language}>{labels[language]}</option>)}</select></label>
          {activeChat && !setupOpen && <>
            <div className="level-control" title={involvementDescriptions[activeChat.involvement]}><span>{copy.helpLevel}</span><select aria-label={`${copy.helpLevel}: ${involvementDescriptions[activeChat.involvement]}`} value={activeChat.involvement} disabled={!!busyChatId} onChange={event => activeChanged(event.target.value as Involvement)}><option value="minimal">최소 개입</option><option value="detailed">세부 제안</option><option value="draft">초안 제안</option></select><ChevronDown className="level-chevron" size={13} /></div>

          </>}
          </div>
        </header>

        {backupOpen && <WorldbuildingBackupDialog onClose={() => setBackupOpen(false)} onRestored={() => window.location.reload()} />}

        {featureGuideOpen && <FeatureGuideWindow onClose={() => setFeatureGuideOpen(false)} />}
        {mapMakerOpen && activeChat && !setupOpen && activeView === "chat" && <MapMakerWindow chat={activeChat} onClose={() => setMapMakerOpen(false)} />}
        {showMindmap && activeChat && !setupOpen && activeView === "chat" && <MindmapWindow chat={activeChat} onClose={() => setShowMindmap(false)} onToggleAuto={() => handleToggleAutoMindmap(activeChat.id)} />}
        {productionPlannerOpen && activeChat && !setupOpen && activeView === "chat" && <ProductionPlannerWindow chat={activeChat} replyLanguage={replyLanguage} onClose={() => setProductionPlannerOpen(false)} />}
        {worldSettingsOpen && activeChat && !setupOpen && activeView === "chat" && <WorldSettingToolsWindow
          chat={activeChat}
          replyLanguage={replyLanguage}
          onClose={() => setWorldSettingsOpen(false)}
          onMemoryChange={(memory, summary) => updateChat(activeChat.id, current => recordWorldSettingChange(current, memory, { summary }))}
          onRestoreHistory={restoreSettingHistory}
          onOpenMessage={openSourceMessage}
          onUseUnresolvedItem={useUnresolvedItemAsDraft}
        />}

        {storageWarning && <div className="storage-warning">브라우저 저장 공간에 기록하지 못했어요. 일부 변경 사항이 사라질 수 있습니다.</div>}

        {setupOpen ? <div className="workspace-scroll setup-scroll"><SetupWizard onCreate={createChat} canCancel={chats.length > 0} onCancel={() => { setSetupOpen(false); setActiveChatId(chats[0]?.id ?? null); setActiveView("chat"); }} /></div> : activeChat && activeView === "roulette" ? (
          <TopicRouletteWindow key={activeChat.id} worldId={activeChat.id} worldTitle={activeChat.title} onBack={returnToChatView} onUseTopic={useRouletteTopic} />
        ) : activeChat ? (
          <div className="conversation-shell">
            {showLore && <section className="lore-banner"><div className="lore-banner-icon"><BookOpen size={18} /></div><div className="lore-banner-body"><div className="lore-banner-heading"><span>세계관 기준 노트</span><button className="icon-button" aria-label="설정 노트 닫기" onClick={() => setShowLore(false)}><X size={16} /></button></div><div className="lore-tags">{activeChat.genre.map(genre => <span key={genre} className="lore-tag">{genre}</span>)}{activeChat.toneContrast && <span className="lore-tag accent-tag">톤 반전 · {activeChat.toneContrast}</span>}<span className="lore-tag involvement-tag">{involvementLabels[activeChat.involvement]}</span></div><p>{activeChat.lore || "아직 입력된 기존 설정이 없어요. 새로 합의된 내용을 아래 대화에서 함께 쌓아가요."}</p></div></section>}
            <div className="conversation-top"><div className="conversation-title-group"><span className="eyebrow"><span className="tiny-leaf"><Leaf size={13} /></span> 당신의 세계, 당신의 규칙</span><h1>{activeChat.title}</h1><div className="conversation-meta">{activeChat.genre.map(genre => <span key={genre}>{genre}</span>)}<i />{involvementLabels[activeChat.involvement]}<i />{formatTime(activeChat.updatedAt)} 업데이트</div></div><div className="top-seed-decoration" aria-hidden="true"><div className="seed-orbit orbit-one" /><div className="seed-orbit orbit-two" /><div className="seed-core"><WorldseedMascot /></div></div></div>

            <div className="message-scroll">
              <div className="message-column">
                <div className="day-divider"><span>{copy.firstPage}</span></div>
                {activeChat.messages.map(message => (
                  <article id={`world-message-${message.id}`} key={message.id} tabIndex={-1} className={`message-row ${message.role === "user" ? "user-row" : "assistant-row"} ${sourceFocusId === message.id ? "source-message-highlight" : ""}`}>
                    {message.role === "assistant" && <div className="assistant-avatar"><WorldseedMascot /></div>}
                    <div className={`message-content-wrap ${message.role === "user" ? "user-content-wrap" : ""}`}>
                      <div className="message-meta"><span>{message.role === "user" ? copy.you : copy.assistant}</span><time>{formatTime(message.createdAt)}</time></div>
                      <div className={`message-bubble ${message.role === "user" ? "user-bubble" : "assistant-bubble"}`}>
                        {message.role === "assistant" ? <div className="markdown-content"><Suspense fallback={<p>내용을 불러오는 중…</p>}><ReactMarkdown>{message.content}</ReactMarkdown></Suspense></div> : <p>{message.content}</p>}
                      </div>
                      {message.role === "assistant" && <button className="message-copy" onClick={() => void copyMessage(message)}>{lastCopiedId === message.id ? <Check size={13} /> : <Copy size={13} />}{lastCopiedId === message.id ? copy.copied : message.kind === "handoff" ? copy.copyPrompt : copy.copy}</button>}
                    </div>
                  </article>
                ))}
                {isBusy && <article className="message-row assistant-row"><div className="assistant-avatar thinking-avatar"><WorldseedMascot /></div><div className="thinking-bubble"><span className="thinking-dots"><i /><i /><i /></span><span>{copy.busy}</span></div></article>}
                {activeChat.messages.length <= 1 && !isBusy && <div className="suggestion-area"><span className="suggestion-heading"><Sparkles size={14} />{copy.startHere}</span><div className="suggestion-list">{QUICK_PROMPTS[uiLanguage].map(prompt => <button key={prompt} className="suggestion-chip" onClick={() => void sendMessage(prompt)}>{prompt}<ArrowDown size={13} /></button>)}</div></div>}
                <div ref={endOfMessages} />
              </div>
            </div>

            <div className="composer-zone"><form className="composer" onSubmit={handleSubmit}><textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(draft); } }} placeholder={copy.draftPlaceholder} rows={1} disabled={isBusy} aria-label={copy.draftPlaceholder}/><button className="send-button" type="submit" disabled={!draft.trim() || isBusy} aria-label={copy.sendMessage}>{isBusy ? <span className="send-spinner" /> : <Send size={17} />}</button></form><div className="composer-hint"><span><Sparkles size={12} />{copy.aiSmallIdeas}</span><span><kbd>Enter</kbd> {copy.enterToSend} · <kbd>Shift + Enter</kbd> {copy.shiftEnter}</span></div></div>
          </div>
        ) : (
          <div className="no-chat-state"><div className="seed-emblem"><WorldseedMascot /></div><h1>다시 심을 세계를 골라주세요</h1><p>저장된 채팅을 열거나 새로운 세계관을 시작해 보세요.</p><button className="primary-button" onClick={() => { setSetupOpen(true); setActiveView("chat"); }}><Plus size={17} /> 새 세계관 채팅</button></div>
        )}
      </main>
      <aside className="tools-sidebar" inert={otherTabRestore} aria-hidden={otherTabRestore} aria-label="세계관 기능 칸">
        <header className="tools-dock-titlebar"><span className="tools-dock-mark"><Sparkles size={14} /></span><div><strong>{copy.featureDesk}</strong><small>TOOL DESK</small></div></header>
        <nav className="tools-dock-list" aria-label="이 세계관의 기능">
          <button type="button" className="tools-dock-card tools-dock-guide-card" aria-label="세계관 기능 안내 보기" onClick={() => setFeatureGuideOpen(true)}>
            <span className="tools-dock-icon"><HelpCircle size={17} /></span><span className="tools-dock-copy"><strong>기능 안내</strong><small>{copy.guideHint}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
          <button type="button" className={`tools-dock-card ${activeView === "roulette" ? "active" : ""}`} disabled={toolsUnavailable} aria-pressed={activeView === "roulette"} onClick={toggleRouletteView}>
            <span className="tools-dock-icon"><Dices size={17} /></span><span className="tools-dock-copy"><strong>{activeView === "roulette" ? "대화로 돌아가기" : "주제 돌림판"}</strong><small>{toolsUnavailable ? "채팅을 만든 뒤 이용할 수 있어요" : activeView === "roulette" ? "뽑은 주제를 대화로 가져가기" : "창작 소재를 모으고 하나 뽑기"}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
          <button type="button" className="tools-dock-card" disabled={toolsUnavailable} onClick={() => { if (!returnToChatView()) return; setShowLore(false); setShowMindmap(true); setProductionPlannerOpen(false); }}>
            <span className="tools-dock-icon"><Network size={17} /></span><span className="tools-dock-copy"><strong>{copy.mindmap}</strong><small>{toolsUnavailable ? "채팅을 만든 뒤 이용할 수 있어요" : activeChat?.autoMindmap ? "설정 관계 보기" : "자동 갱신 꺼짐"}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
          <button type="button" className="tools-dock-card" disabled={toolsUnavailable} onClick={() => { if (!returnToChatView()) return; setShowLore(false); setShowMindmap(false); setProductionPlannerOpen(false); setMapMakerOpen(true); }}>
            <span className="tools-dock-icon"><MapIcon size={17} /></span><span className="tools-dock-copy"><strong>{copy.mapMaker}</strong><small>{copy.mapHint}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
          <button type="button" className="tools-dock-card" disabled={toolsUnavailable} aria-label="영상·만화 연출 계획 열기" onClick={() => { if (!returnToChatView()) return; setShowLore(false); setShowMindmap(false); setProductionPlannerOpen(true); }}>
            <span className="tools-dock-icon"><Film size={17} /></span><span className="tools-dock-copy"><strong>{copy.production}</strong><small>{copy.productionHint}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
          <button type="button" className="tools-dock-card" disabled={toolsUnavailable} onClick={() => { if (!returnToChatView()) return; setShowLore(false); setShowMindmap(false); setProductionPlannerOpen(false); setWorldSettingsOpen(true); }}>
            <span className="tools-dock-icon"><Search size={17} /></span><span className="tools-dock-copy"><strong>{copy.settings}</strong><small>{copy.settingsHint}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
          <button type="button" className={`tools-dock-card ${showLore ? "active" : ""}`} disabled={toolsUnavailable} aria-pressed={showLore} onClick={() => { if (!returnToChatView()) return; setShowMindmap(false); setProductionPlannerOpen(false); setShowLore(value => !value); }}>
            <span className="tools-dock-icon"><BookOpen size={17} /></span><span className="tools-dock-copy"><strong>{copy.lore}</strong><small>{copy.loreHint}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
          <button type="button" className="tools-dock-card" disabled={toolsUnavailable || !!busyChatId} onClick={() => { if (returnToChatView()) void sendMessage("정리해줘", "summary"); }}>
            <span className="tools-dock-icon"><FileText size={17} /></span><span className="tools-dock-copy"><strong>{copy.summary}</strong><small>{copy.summaryHint}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
          <button type="button" className="tools-dock-card" disabled={toolsUnavailable || !!busyChatId} onClick={() => { if (returnToChatView()) void sendMessage("이동용 프롬프트를 만들어줘", "handoff"); }}>
            <span className="tools-dock-icon"><Copy size={16} /></span><span className="tools-dock-copy"><strong>{copy.handoff}</strong><small>{copy.handoffHint}</small></span><ChevronDown size={13} className="tools-dock-arrow" />
          </button>
        </nav>
        <div className="tools-dock-future"><span className="tools-future-mark"><Plus size={14} /></span><div><strong>{toolsUnavailable ? "먼저 세계관 채팅을 만드세요" : "추가 기능 칸"}</strong><small>{toolsUnavailable ? "기능 안내는 지금 열 수 있어요." : "새 도구도 이쪽에 나란히 놓여요."}</small></div></div>
      </aside>
      {otherTabRestore && <div className="backup-dialog-backdrop restore-cross-tab-backdrop">
        <section ref={restoreNotice} className="backup-dialog-window restore-cross-tab-window" role="alertdialog" aria-modal="true" aria-labelledby="cross-tab-restore-title" aria-describedby="cross-tab-restore-description" tabIndex={-1}>
          <header className="backup-dialog-titlebar"><span className="backup-window-mark"><Archive size={15} /></span><h2 id="cross-tab-restore-title">다른 탭에서 ZIP 복원 중</h2></header>
          <div className="backup-dialog-body restore-cross-tab-body">
            <div className="backup-message backup-info" role="status">복원이 끝날 때까지 이 탭의 편집 기능을 잠시 잠갔어요.</div>
            <p id="cross-tab-restore-description">다른 탭에서 채팅·이전 위키 자료·이미지를 복원하고 있어요. 자료가 섞이지 않도록 현재 화면은 수정할 수 없으며, 작업이 완료되면 이 탭이 자동으로 새로고침돼 새 자료를 불러옵니다.</p>
            <div className="restore-cross-tab-progress"><span className="backup-spinner" aria-hidden="true">◌</span> 복원 완료를 기다리는 중</div>
          </div>
        </section>
      </div>}
    </div>
  );
}
