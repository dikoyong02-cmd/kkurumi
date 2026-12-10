import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const API_BASE_URL = "https://worldseed-eeyawptr.manus.space";
const STORAGE_KEY = "kkurumi.mobile.chat.v1";
const LANGUAGE_KEY = "kkurumi.mobile.language.v1";
const MASCOT = require("./assets/icon.png");

const LANGUAGES = [
  { id: "ko", label: "한국어" },
  { id: "en", label: "English" },
  { id: "ja", label: "日本語" },
  { id: "zh", label: "简体中文" },
] as const;
type Language = (typeof LANGUAGES)[number]["id"];

const COPY = {
  ko: { sub: "창작의 작은 씨앗", setupEyebrow: "꾸러미 모바일", title: "작은 씨앗에서\n새로운 세계로", lede: "로그인 없이 이 기기에 작업을 저장하고, 주제 하나로 세계관을 키워보세요.", genre: "세계관의 장르", genrePlaceholder: "판타지, 미스터리", lore: "처음 심을 설정", lorePlaceholder: "비워두어도 괜찮아요", open: "작업실 열기", privacy: "이 앱은 채팅을 이 기기에만 저장해요.", roulette: "주제 돌림판", workspace: "작업실", first: "첫 씨앗을 심어보세요", firstHint: "아래 질문을 고르거나, 떠오르는 장면을 자유롭게 적어보세요.", openRoulette: "주제 돌림판 열기", seedPlaceholder: "세계관의 씨앗을 적어보세요", send: "보내기", thinking: "씨앗을 살펴보는 중이에요…", me: "나", ai: "꾸러미 AI", close: "닫기", pickHint: "하나를 골라 입력 칸에 넣어보세요.", random: "무작위로 뽑기", loading: "작업실을 여는 중이에요…", savedError: "작업실 저장에 실패했어요.", loadError: "이전에 저장한 작업실을 읽지 못했어요.", replyError: "AI 응답을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", formatError: "AI 응답 형식을 읽지 못했어요.", failed: "응답에 실패했어요.", tone: "따뜻함과 낯섦이 함께 있는 분위기", newWorld: "새 세계관", topics: ["이 세계의 밤에는 무엇이 달라질까?", "가장 오래된 금지된 장소를 정해보자", "누군가 숨기고 있는 작은 진실은 무엇일까?", "이 세계에서만 가능한 축제를 만들어보자", "주인공이 처음 마주칠 낯선 생명체는?", "서로 다른 두 세력이 잠시 손잡아야 하는 이유는?", "지도에 표시되지 않은 길의 끝에는 무엇이 있을까?", "평범한 물건 하나에 특별한 역사를 붙여보자"] },
  en: { sub: "A small seed for creation", setupEyebrow: "Kkurumi mobile", title: "From a small seed\nto a new world", lede: "Save your work on this device without signing in, and grow a world from one topic.", genre: "World genre", genrePlaceholder: "Fantasy, mystery", lore: "First setting seed", lorePlaceholder: "You can leave this blank", open: "Open workspace", privacy: "Chats are saved only on this device.", roulette: "Topic roulette", workspace: "Workspace", first: "Plant your first seed", firstHint: "Choose a prompt below or write any scene that comes to mind.", openRoulette: "Open topic roulette", seedPlaceholder: "Write a worldbuilding seed", send: "Send", thinking: "Looking over your seed…", me: "Me", ai: "Kkurumi AI", close: "Close", pickHint: "Choose one to place it in the input.", random: "Pick randomly", loading: "Opening your workspace…", savedError: "Could not save the workspace.", loadError: "Could not read the saved workspace.", replyError: "Could not load an AI reply. Please try again.", formatError: "Could not read the AI reply format.", failed: "The reply failed.", tone: "Warmth mixed with the unfamiliar", newWorld: "New world", topics: ["What changes in this world's nights?", "Choose the oldest forbidden place", "What small truth is someone hiding?", "Create a festival unique to this world", "What strange creature will the hero meet first?", "Why must two rival groups work together?", "What lies at the end of an unmapped path?", "Give an ordinary object an extraordinary history"] },
  ja: { sub: "創作の小さな種", setupEyebrow: "くるみ モバイル", title: "小さな種から\n新しい世界へ", lede: "ログインなしでこの端末に保存し、ひとつのテーマから世界観を育てましょう。", genre: "世界観のジャンル", genrePlaceholder: "ファンタジー、ミステリー", lore: "最初の設定の種", lorePlaceholder: "空欄でも大丈夫です", open: "作業室を開く", privacy: "チャットはこの端末だけに保存されます。", roulette: "テーマルーレット", workspace: "作業室", first: "最初の種を植えましょう", firstHint: "下の質問を選ぶか、思いついた場面を自由に書いてください。", openRoulette: "テーマルーレットを開く", seedPlaceholder: "世界観の種を書いてください", send: "送る", thinking: "種を見つめています…", me: "私", ai: "くるみ AI", close: "閉じる", pickHint: "ひとつ選んで入力欄に入れましょう。", random: "ランダムに選ぶ", loading: "作業室を開いています…", savedError: "作業室を保存できませんでした。", loadError: "保存した作業室を読めませんでした。", replyError: "AIの返答を取得できませんでした。もう一度お試しください。", formatError: "AI返答の形式を読めませんでした。", failed: "返答に失敗しました。", tone: "温かさと未知が同居する雰囲気", newWorld: "新しい世界観", topics: ["この世界の夜は何が違う？", "最も古い禁断の場所を決めよう", "誰かが隠している小さな真実は？", "この世界だけの祭りを作ろう", "主人公が最初に出会う不思議な生き物は？", "敵対する二つの勢力が手を組む理由は？", "地図にない道の先には何がある？", "普通の物に特別な歴史を与えよう"] },
  zh: { sub: "创作的小小种子", setupEyebrow: "꾸러미 移动版", title: "从一颗小种子\n到全新的世界", lede: "无需登录即可保存到本设备，从一个主题开始构建世界观。", genre: "世界观类型", genrePlaceholder: "奇幻、悬疑", lore: "最初的设定种子", lorePlaceholder: "留空也没关系", open: "打开工作室", privacy: "聊天记录只保存在本设备。", roulette: "主题转盘", workspace: "工作室", first: "种下第一颗种子", firstHint: "选择下面的问题，或自由写下脑海中的场景。", openRoulette: "打开主题转盘", seedPlaceholder: "写下世界观的种子", send: "发送", thinking: "正在查看你的种子…", me: "我", ai: "꾸러미 AI", close: "关闭", pickHint: "选择一个放入输入框。", random: "随机抽取", loading: "正在打开工作室…", savedError: "无法保存工作室。", loadError: "无法读取已保存的工作室。", replyError: "无法获取 AI 回复，请稍后再试。", formatError: "无法读取 AI 回复格式。", failed: "回复失败了。", tone: "温暖与陌生感并存的氛围", newWorld: "新世界观", topics: ["这个世界的夜晚有什么不同？", "确定最古老的禁地", "有人隐藏着什么小秘密？", "创造这个世界独有的节日", "主角最先遇到的陌生生物是什么？", "两个对立势力暂时合作的理由是什么？", "没有标在地图上的路尽头有什么？", "为一件普通物品赋予特别的历史"] },
} as const;

const languageCode = (language: Language) => language;


type Message = { id: string; role: "user" | "assistant"; content: string };
type Memory = { confirmed: string[]; pending: string[]; unresolved: string[] };
type Chat = {
  title: string;
  genre: string[];
  lore: string;
  toneContrast: string;
  involvement: "minimal" | "detailed" | "draft";
  memory: Memory;
  messages: Message[];
};

const emptyMemory = (): Memory => ({ confirmed: [], pending: [], unresolved: [] });

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function requestWorldseedReply(chat: Chat, messages: Message[], language: Language) {
  const input = {
    genre: chat.genre,
    lore: chat.lore,
    toneContrast: chat.toneContrast,
    involvement: chat.involvement,
    replyLanguage: languageCode(language),
    memory: chat.memory,
    messages: messages.map(({ role, content }) => ({ role, content })),
  };
  const response = await fetch(`${API_BASE_URL}/api/trpc/worldbuilding.reply?batch=1`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ 0: { json: input } }),
  });
  if (!response.ok) throw new Error(COPY[language].replyError);
  const payload = await response.json();
  const result = payload?.[0]?.result?.data?.json;
  if (!result?.response) throw new Error(COPY[language].formatError);
  return result as { response: string; memory: Memory };
}

export default function App() {
  const [chat, setChat] = useState<Chat | null>(null);
  const [language, setLanguage] = useState<Language>("ko");
  const [genre, setGenre] = useState("판타지");
  const [lore, setLore] = useState("");
  const [draft, setDraft] = useState("");
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const copy = COPY[language];

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(STORAGE_KEY), AsyncStorage.getItem(LANGUAGE_KEY)])
      .then(([raw, savedLanguage]) => {
        if (savedLanguage && LANGUAGES.some(item => item.id === savedLanguage)) setLanguage(savedLanguage as Language);
        if (raw) setChat(JSON.parse(raw) as Chat);
      })
      .catch(() => setError(COPY.ko.loadError))
      .finally(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (chat) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(chat)).catch(() => setError(copy.savedError));
  }, [chat, hydrated, copy.savedError]);

  useEffect(() => {
    if (hydrated) void AsyncStorage.setItem(LANGUAGE_KEY, language);
  }, [language, hydrated]);


  const createChat = () => {
    const next: Chat = {
      title: lore.trim() ? lore.trim().slice(0, 22) : copy.newWorld,
      genre: genre.split(",").map(item => item.trim()).filter(Boolean),
      lore: lore.trim(),
      toneContrast: copy.tone,
      involvement: "detailed",
      memory: emptyMemory(),
      messages: [],
    };
    setChat(next);
    setError("");
  };

  const sendMessage = async () => {
    if (!chat || !draft.trim() || busy) return;
    const userMessage: Message = { id: makeId(), role: "user", content: draft.trim() };
    const nextMessages = [...chat.messages, userMessage];
    setChat(current => current ? { ...current, messages: nextMessages } : current);
    setDraft("");
    setBusy(true);
    setError("");
    try {
      const result = await requestWorldseedReply(chat, nextMessages, language);
      setChat(current => current ? {
        ...current,
        memory: result.memory,
        messages: [...nextMessages, { id: makeId(), role: "assistant", content: result.response }],
      } : current);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : copy.failed);
    } finally {
      setBusy(false);
    }
  };

  if (!hydrated) {
    return <SafeAreaView style={styles.loading}><ActivityIndicator color="#8f3b3b" /><Text style={styles.muted}>{copy.loading}</Text></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Image source={MASCOT} style={styles.brandIcon} />
            <View><Text style={styles.brand}>꾸러미</Text><Text style={styles.brandSub}>{copy.sub}</Text></View>
          </View>
          <View style={styles.languageRow}>{LANGUAGES.map(item => <Pressable key={item.id} onPress={() => setLanguage(item.id)} style={[styles.languageButton, language === item.id && styles.languageButtonActive]}><Text style={[styles.languageText, language === item.id && styles.languageTextActive]}>{item.label}</Text></Pressable>)}</View>
          {chat && <Pressable style={styles.headerButton} onPress={() => setRouletteOpen(true)}><Text style={styles.headerButtonText}>{copy.roulette}</Text></Pressable>}
        </View>

        {!chat ? (
          <ScrollView contentContainerStyle={styles.setupContent} keyboardShouldPersistTaps="handled">
            <Image source={MASCOT} style={styles.heroIcon} />
            <Text style={styles.eyebrow}>{copy.setupEyebrow}</Text>
            <Text style={styles.title}>{copy.title}</Text>
            <Text style={styles.lede}>{copy.lede}</Text>
            <View style={styles.card}>
              <Text style={styles.label}>{copy.genre}</Text>
              <TextInput value={genre} onChangeText={setGenre} placeholder={copy.genrePlaceholder} placeholderTextColor="#8d8ba0" style={styles.input} />
              <Text style={styles.label}>{copy.lore}</Text>
              <TextInput value={lore} onChangeText={setLore} placeholder={copy.lorePlaceholder} placeholderTextColor="#8d8ba0" multiline style={[styles.input, styles.multiline]} />
              <Pressable style={styles.primary} onPress={createChat}><Text style={styles.primaryText}>{copy.open}</Text></Pressable>
            </View>
            <Text style={styles.privacy}>{copy.privacy}</Text>
          </ScrollView>
        ) : (
          <View style={styles.flex}>
            <View style={styles.workspaceTitle}><Text style={styles.eyebrow}>{copy.workspace}</Text><Text style={styles.chatTitle}>{chat.title}</Text></View>
            <ScrollView contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled">
              {chat.messages.length === 0 && <View style={styles.emptyCard}><Text style={styles.emptyTitle}>{copy.first}</Text><Text style={styles.muted}>{copy.firstHint}</Text><Pressable style={styles.topicChip} onPress={() => setRouletteOpen(true)}><Text style={styles.topicChipText}>{copy.openRoulette}</Text></Pressable></View>}
              {chat.messages.map(message => <View key={message.id} style={[styles.message, message.role === "user" ? styles.userMessage : styles.aiMessage]}><Text style={styles.messageRole}>{message.role === "user" ? copy.me : copy.ai}</Text><Text style={styles.messageText}>{message.content}</Text></View>)}
              {busy && <View style={[styles.message, styles.aiMessage]}><ActivityIndicator color="#8f3b3b" /><Text style={styles.muted}>{copy.thinking}</Text></View>}
              {!!error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View>}
            </ScrollView>
            <View style={styles.composer}><TextInput value={draft} onChangeText={setDraft} placeholder={copy.seedPlaceholder} placeholderTextColor="#8d8ba0" multiline style={styles.composerInput} /><Pressable style={[styles.send, (!draft.trim() || busy) && styles.disabled]} disabled={!draft.trim() || busy} onPress={() => void sendMessage()}><Text style={styles.sendText}>{copy.send}</Text></Pressable></View>
          </View>
        )}

        <Modal visible={rouletteOpen} transparent animationType="slide" onRequestClose={() => setRouletteOpen(false)}>
          <View style={styles.modalBackdrop}><View style={styles.modalCard}><View style={styles.modalHeader}><Text style={styles.modalTitle}>{copy.roulette}</Text><Pressable onPress={() => setRouletteOpen(false)}><Text style={styles.close}>{copy.close}</Text></Pressable></View><Text style={styles.muted}>{copy.pickHint}</Text>{copy.topics.map(topic => <Pressable key={topic} style={styles.rouletteItem} onPress={() => { setDraft(topic); setRouletteOpen(false); }}><Text style={styles.rouletteText}>{topic}</Text></Pressable>)}<Pressable style={styles.primary} onPress={() => { setDraft(copy.topics[Math.floor(Math.random() * copy.topics.length)]); setRouletteOpen(false); }}><Text style={styles.primaryText}>{copy.random}</Text></Pressable></View></View>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8e7a8" },
  flex: { flex: 1 },
  loading: { flex: 1, backgroundColor: "#f8e7a8", alignItems: "center", justifyContent: "center", gap: 12 },
  muted: { color: "#5f6383", fontSize: 14, lineHeight: 21 },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 2, borderBottomColor: "#34436a" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandIcon: { width: 42, height: 42, borderRadius: 12, borderWidth: 2, borderColor: "#34436a" },
  brand: { color: "#3d4f73", fontSize: 23, fontWeight: "900", letterSpacing: -1 },
  brandSub: { color: "#5f6383", fontSize: 11, fontWeight: "700" },
  languageRow: { flexDirection: "row", gap: 3, marginLeft: "auto", marginRight: 5 },
  languageButton: { paddingHorizontal: 5, paddingVertical: 5, borderRadius: 7 },
  languageButtonActive: { backgroundColor: "#34436a" },
  languageText: { color: "#5f6383", fontSize: 9, fontWeight: "800" },
  languageTextActive: { color: "#fffdf3" },
  headerButton: { paddingHorizontal: 12, paddingVertical: 9, backgroundColor: "#cfe3a2", borderRadius: 12, borderWidth: 2, borderColor: "#34436a" },
  headerButtonText: { color: "#3d4f73", fontWeight: "800", fontSize: 12 },
  setupContent: { padding: 22, paddingBottom: 36 },
  heroIcon: { width: 112, height: 112, alignSelf: "center", borderRadius: 32, borderWidth: 3, borderColor: "#34436a", marginTop: 18, marginBottom: 18 },
  eyebrow: { color: "#8f3b3b", fontSize: 11, fontWeight: "900", letterSpacing: 1.5 },
  title: { color: "#3d4f73", fontSize: 34, lineHeight: 40, fontWeight: "900", marginTop: 8 },
  lede: { color: "#5f6383", fontSize: 15, lineHeight: 23, marginTop: 14, marginBottom: 20 },
  card: { backgroundColor: "#fffdf3", borderWidth: 2, borderColor: "#34436a", borderRadius: 18, padding: 17, shadowColor: "#34436a", shadowOffset: { width: 4, height: 5 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 },
  label: { color: "#3d4f73", fontSize: 13, fontWeight: "900", marginBottom: 8, marginTop: 3 },
  input: { backgroundColor: "#fff6dc", borderWidth: 2, borderColor: "#b9ad8b", borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, color: "#3d4f73", fontSize: 15, marginBottom: 14 },
  multiline: { minHeight: 92, textAlignVertical: "top" },
  primary: { backgroundColor: "#b4544a", borderWidth: 2, borderColor: "#34436a", borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 3 },
  primaryText: { color: "#fffdf3", fontWeight: "900", fontSize: 15 },
  privacy: { color: "#6b6d86", fontSize: 12, textAlign: "center", marginTop: 18 },
  workspaceTitle: { paddingHorizontal: 20, paddingTop: 17, paddingBottom: 7 },
  chatTitle: { color: "#3d4f73", fontSize: 24, fontWeight: "900", marginTop: 3 },
  messages: { padding: 16, paddingBottom: 26, gap: 12 },
  emptyCard: { backgroundColor: "#fffdf3", borderWidth: 2, borderColor: "#34436a", borderRadius: 16, padding: 18, marginTop: 8 },
  emptyTitle: { color: "#3d4f73", fontSize: 18, fontWeight: "900", marginBottom: 6 },
  topicChip: { alignSelf: "flex-start", backgroundColor: "#bfe3f2", borderWidth: 2, borderColor: "#34436a", borderRadius: 12, paddingHorizontal: 13, paddingVertical: 9, marginTop: 14 },
  topicChipText: { color: "#3d4f73", fontWeight: "800", fontSize: 13 },
  message: { borderWidth: 2, borderColor: "#34436a", borderRadius: 16, padding: 14, maxWidth: "92%" },
  userMessage: { alignSelf: "flex-end", backgroundColor: "#bfe3f2", borderTopRightRadius: 4 },
  aiMessage: { alignSelf: "flex-start", backgroundColor: "#fffdf3", borderTopLeftRadius: 4, gap: 6 },
  messageRole: { color: "#8f3b3b", fontSize: 11, fontWeight: "900", marginBottom: 4 },
  messageText: { color: "#3d4f73", fontSize: 15, lineHeight: 23 },
  errorBox: { backgroundColor: "#f6c4bd", borderWidth: 2, borderColor: "#8f3b3b", borderRadius: 12, padding: 12 },
  errorText: { color: "#6d2d2d", fontSize: 13, lineHeight: 19 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 12, borderTopWidth: 2, borderTopColor: "#34436a", backgroundColor: "#fff1c9" },
  composerInput: { flex: 1, maxHeight: 110, minHeight: 48, backgroundColor: "#fffdf3", borderWidth: 2, borderColor: "#34436a", borderRadius: 13, paddingHorizontal: 12, paddingVertical: 10, color: "#3d4f73", fontSize: 15, textAlignVertical: "top" },
  send: { backgroundColor: "#5f93b8", borderWidth: 2, borderColor: "#34436a", borderRadius: 13, paddingHorizontal: 14, paddingVertical: 14 },
  sendText: { color: "#fffdf3", fontWeight: "900", fontSize: 13 },
  disabled: { opacity: 0.45 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(35,42,75,0.48)", justifyContent: "flex-end" },
  modalCard: { maxHeight: "88%", backgroundColor: "#fffdf3", borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 2, borderBottomWidth: 0, borderColor: "#34436a", padding: 20 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 5 },
  modalTitle: { color: "#3d4f73", fontSize: 24, fontWeight: "900" },
  close: { color: "#8f3b3b", fontWeight: "900" },
  rouletteItem: { backgroundColor: "#f8e7a8", borderWidth: 2, borderColor: "#34436a", borderRadius: 12, padding: 12, marginTop: 9 },
  rouletteText: { color: "#3d4f73", fontSize: 14, lineHeight: 20, fontWeight: "700" },
});
