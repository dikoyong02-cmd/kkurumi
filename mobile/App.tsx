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
const STORAGE_KEY = "worldseed.mobile.chat.v1";
const MASCOT = require("./assets/icon.png");

const TOPICS = [
  "이 세계의 밤에는 무엇이 달라질까?",
  "가장 오래된 금지된 장소를 정해보자",
  "누군가 숨기고 있는 작은 진실은 무엇일까?",
  "이 세계에서만 가능한 축제를 만들어보자",
  "주인공이 처음 마주칠 낯선 생명체는?",
  "서로 다른 두 세력이 잠시 손잡아야 하는 이유는?",
  "지도에 표시되지 않은 길의 끝에는 무엇이 있을까?",
  "평범한 물건 하나에 특별한 역사를 붙여보자",
];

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

async function requestWorldseedReply(chat: Chat, messages: Message[]) {
  const input = {
    genre: chat.genre,
    lore: chat.lore,
    toneContrast: chat.toneContrast,
    involvement: chat.involvement,
    replyLanguage: "ko",
    memory: chat.memory,
    messages: messages.map(({ role, content }) => ({ role, content })),
  };
  const response = await fetch(`${API_BASE_URL}/api/trpc/worldbuilding.reply?batch=1`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ 0: { json: input } }),
  });
  if (!response.ok) throw new Error("AI 응답을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
  const payload = await response.json();
  const result = payload?.[0]?.result?.data?.json;
  if (!result?.response) throw new Error("AI 응답 형식을 읽지 못했어요.");
  return result as { response: string; memory: Memory };
}

export default function App() {
  const [chat, setChat] = useState<Chat | null>(null);
  const [genre, setGenre] = useState("판타지");
  const [lore, setLore] = useState("");
  const [draft, setDraft] = useState("");
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => {
        if (raw) setChat(JSON.parse(raw) as Chat);
      })
      .catch(() => setError("이전에 저장한 작업실을 읽지 못했어요."))
      .finally(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (chat) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(chat)).catch(() => setError("작업실 저장에 실패했어요."));
  }, [chat, hydrated]);

  const recentMessages = useMemo(() => chat?.messages.slice(-12) ?? [], [chat]);

  const createChat = () => {
    const next: Chat = {
      title: lore.trim() ? lore.trim().slice(0, 22) : "새 세계관",
      genre: genre.split(",").map(item => item.trim()).filter(Boolean),
      lore: lore.trim(),
      toneContrast: "따뜻함과 낯섦이 함께 있는 분위기",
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
      const result = await requestWorldseedReply(chat, nextMessages);
      setChat(current => current ? {
        ...current,
        memory: result.memory,
        messages: [...nextMessages, { id: makeId(), role: "assistant", content: result.response }],
      } : current);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "응답에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  if (!hydrated) {
    return <SafeAreaView style={styles.loading}><ActivityIndicator color="#8f3b3b" /><Text style={styles.muted}>작업실을 여는 중이에요…</Text></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Image source={MASCOT} style={styles.brandIcon} />
            <View><Text style={styles.brand}>worldseed</Text><Text style={styles.brandSub}>창작의 작은 씨앗</Text></View>
          </View>
          {chat && <Pressable style={styles.headerButton} onPress={() => setRouletteOpen(true)}><Text style={styles.headerButtonText}>주제 돌림판</Text></Pressable>}
        </View>

        {!chat ? (
          <ScrollView contentContainerStyle={styles.setupContent} keyboardShouldPersistTaps="handled">
            <Image source={MASCOT} style={styles.heroIcon} />
            <Text style={styles.eyebrow}>WORLDSEED MOBILE</Text>
            <Text style={styles.title}>작은 씨앗에서{`\n`}새로운 세계로</Text>
            <Text style={styles.lede}>로그인 없이 이 기기에 작업을 저장하고, 주제 하나로 세계관을 키워보세요.</Text>
            <View style={styles.card}>
              <Text style={styles.label}>세계관의 장르</Text>
              <TextInput value={genre} onChangeText={setGenre} placeholder="판타지, 미스터리" placeholderTextColor="#8d8ba0" style={styles.input} />
              <Text style={styles.label}>처음 심을 설정</Text>
              <TextInput value={lore} onChangeText={setLore} placeholder="비워두어도 괜찮아요" placeholderTextColor="#8d8ba0" multiline style={[styles.input, styles.multiline]} />
              <Pressable style={styles.primary} onPress={createChat}><Text style={styles.primaryText}>작업실 열기</Text></Pressable>
            </View>
            <Text style={styles.privacy}>이 앱은 채팅을 이 기기에만 저장해요.</Text>
          </ScrollView>
        ) : (
          <View style={styles.flex}>
            <View style={styles.workspaceTitle}><Text style={styles.eyebrow}>작업실</Text><Text style={styles.chatTitle}>{chat.title}</Text></View>
            <ScrollView contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled">
              {chat.messages.length === 0 && <View style={styles.emptyCard}><Text style={styles.emptyTitle}>첫 씨앗을 심어보세요</Text><Text style={styles.muted}>아래 질문을 고르거나, 떠오르는 장면을 자유롭게 적어보세요.</Text><Pressable style={styles.topicChip} onPress={() => setRouletteOpen(true)}><Text style={styles.topicChipText}>주제 돌림판 열기</Text></Pressable></View>}
              {chat.messages.map(message => <View key={message.id} style={[styles.message, message.role === "user" ? styles.userMessage : styles.aiMessage]}><Text style={styles.messageRole}>{message.role === "user" ? "나" : "worldseed AI"}</Text><Text style={styles.messageText}>{message.content}</Text></View>)}
              {busy && <View style={[styles.message, styles.aiMessage]}><ActivityIndicator color="#8f3b3b" /><Text style={styles.muted}>씨앗을 살펴보는 중이에요…</Text></View>}
              {!!error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View>}
            </ScrollView>
            <View style={styles.composer}><TextInput value={draft} onChangeText={setDraft} placeholder="세계관의 씨앗을 적어보세요" placeholderTextColor="#8d8ba0" multiline style={styles.composerInput} /><Pressable style={[styles.send, (!draft.trim() || busy) && styles.disabled]} disabled={!draft.trim() || busy} onPress={() => void sendMessage()}><Text style={styles.sendText}>보내기</Text></Pressable></View>
          </View>
        )}

        <Modal visible={rouletteOpen} transparent animationType="slide" onRequestClose={() => setRouletteOpen(false)}>
          <View style={styles.modalBackdrop}><View style={styles.modalCard}><View style={styles.modalHeader}><Text style={styles.modalTitle}>주제 돌림판</Text><Pressable onPress={() => setRouletteOpen(false)}><Text style={styles.close}>닫기</Text></Pressable></View><Text style={styles.muted}>하나를 골라 입력 칸에 넣어보세요.</Text>{TOPICS.map(topic => <Pressable key={topic} style={styles.rouletteItem} onPress={() => { setDraft(topic); setRouletteOpen(false); }}><Text style={styles.rouletteText}>{topic}</Text></Pressable>)}<Pressable style={styles.primary} onPress={() => { setDraft(TOPICS[Math.floor(Math.random() * TOPICS.length)]); setRouletteOpen(false); }}><Text style={styles.primaryText}>무작위로 뽑기</Text></Pressable></View></View>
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
