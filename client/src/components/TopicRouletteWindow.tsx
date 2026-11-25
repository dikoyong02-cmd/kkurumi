import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Dices, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createRouletteTopic,
  MAX_ROULETTE_TOPIC_LENGTH,
  MAX_ROULETTE_TOPICS,
  readWorldRouletteTopics,
  saveWorldRouletteTopics,
  type RouletteTopic,
} from "@/lib/worldbuilding-roulette";
import "./TopicRouletteWindow.css";

type Props = {
  worldId: string;
  worldTitle: string;
  onBack: () => void;
  onUseTopic: (topic: string) => void;
};

const sliceColors = ["#f7c85c", "#7bc8d4", "#b2d69a", "#f29c83", "#a9a1dc", "#f0b5d3", "#80b8ea", "#d8cb82"];

export default function TopicRouletteWindow({ worldId, worldTitle, onBack, onUseTopic }: Props) {
  const initial = useMemo(() => readWorldRouletteTopics(worldId), [worldId]);
  const [topics, setTopics] = useState<RouletteTopic[]>(initial.topics);
  const [writable, setWritable] = useState(initial.writable);
  const [newTopic, setNewTopic] = useState("");
  const [selected, setSelected] = useState<RouletteTopic | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    setTopics(initial.topics);
    setWritable(initial.writable);
    setSelected(null);
  }, [initial, worldId]);

  const persist = (next: RouletteTopic[]) => {
    if (!saveWorldRouletteTopics(worldId, next)) {
      setWritable(false);
      toast.error("주제 목록을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
      return false;
    }
    setTopics(next);
    setWritable(true);
    return true;
  };

  const addTopic = () => {
    const text = newTopic.trim();
    if (!text) return;
    if (text.length > MAX_ROULETTE_TOPIC_LENGTH) {
      toast.error(`주제는 ${MAX_ROULETTE_TOPIC_LENGTH}자 이내로 입력해 주세요.`);
      return;
    }
    if (topics.length >= MAX_ROULETTE_TOPICS) {
      toast.error(`세계관마다 주제는 최대 ${MAX_ROULETTE_TOPICS}개까지 저장할 수 있어요.`);
      return;
    }
    if (persist([...topics, createRouletteTopic(text)])) setNewTopic("");
  };

  const updateTopic = (id: string, text: string) => {
    if (text.length > MAX_ROULETTE_TOPIC_LENGTH) return;
    persist(topics.map(topic => topic.id === id ? { ...topic, text } : topic));
    if (selected?.id === id) setSelected(current => current ? { ...current, text } : current);
  };

  const removeTopic = (id: string) => {
    if (!persist(topics.filter(topic => topic.id !== id))) return;
    if (selected?.id === id) setSelected(null);
  };

  const spin = () => {
    if (!topics.length || spinning) return;
    const choice = topics[Math.floor(Math.random() * topics.length)];
    if (!choice) return;
    setSelected(null);
    setSpinning(true);
    setTurn(value => value + 1);
    window.setTimeout(() => {
      setSelected(choice);
      setSpinning(false);
    }, 1150);
  };

  const wheelStyle = useMemo(() => {
    const slices = Math.max(topics.length, 1);
    const stops = Array.from({ length: slices }, (_, index) => {
      const start = (index / slices) * 360;
      const end = ((index + 1) / slices) * 360;
      return `${sliceColors[index % sliceColors.length]} ${start}deg ${end}deg`;
    }).join(", ");
    return { background: `conic-gradient(${stops})`, transform: `rotate(${turn * 1080}deg)` };
  }, [topics.length, turn]);

  return (
    <section className="roulette-workspace" aria-labelledby="roulette-title">
      <header className="roulette-heading">
        <button className="roulette-back" type="button" onClick={onBack}><ArrowLeft size={15} /> 대화로</button>
        <div><span className="roulette-eyebrow">WORLD TOPIC RANDOMIZER</span><h1 id="roulette-title">주제 돌림판</h1><p>{worldTitle}의 소재를 직접 모으고 하나를 뽑아보세요.</p></div>
      </header>
      <div className="roulette-layout">
        <section className="roulette-machine" aria-label="주제 무작위 선택">
          <div className="roulette-pointer" aria-hidden="true">▼</div>
          <div className={`roulette-wheel ${spinning ? "is-spinning" : ""}`} style={wheelStyle} aria-hidden="true"><div className="roulette-wheel-center"><Dices size={25} /><span>{topics.length ? `${topics.length}개` : "주제"}</span></div></div>
          <button className="roulette-spin-button" type="button" onClick={spin} disabled={!writable || topics.length === 0 || spinning}><Dices size={17} />{spinning ? "돌리는 중…" : "주제 뽑기"}</button>
          {!topics.length && <p className="roulette-empty-hint">먼저 오른쪽에서 주제를 추가해 주세요.</p>}
          <div className="roulette-result" aria-live="polite" aria-atomic="true">
            {selected ? <><span>이번에 뽑힌 주제</span><strong>{selected.text}</strong><button type="button" className="roulette-use-button" onClick={() => onUseTopic(selected.text)}>채팅 입력 칸에 넣기</button></> : <span>{spinning ? "주제를 고르고 있어요…" : "결과가 이곳에 표시됩니다."}</span>}
          </div>
        </section>
        <section className="roulette-topic-panel" aria-labelledby="roulette-topics-title">
          <div className="roulette-panel-heading"><div><h2 id="roulette-topics-title">내 주제 목록</h2><p>이 세계관에만 저장돼요 · {topics.length}/{MAX_ROULETTE_TOPICS}</p></div></div>
          {!writable && <div className="roulette-storage-error" role="alert">저장 자료를 읽거나 쓸 수 없어 편집을 잠갔어요. 기존 데이터는 덮어쓰지 않았습니다.</div>}
          <form className="roulette-add-form" onSubmit={event => { event.preventDefault(); addTopic(); }}>
            <label className="sr-only" htmlFor="roulette-new-topic">새 주제</label>
            <input id="roulette-new-topic" value={newTopic} maxLength={MAX_ROULETTE_TOPIC_LENGTH} onChange={event => setNewTopic(event.target.value)} placeholder="예: 비밀을 가진 안내자" disabled={!writable || topics.length >= MAX_ROULETTE_TOPICS} />
            <button type="submit" disabled={!writable || !newTopic.trim() || topics.length >= MAX_ROULETTE_TOPICS}><Plus size={15} /> 추가</button>
          </form>
          <ul className="roulette-topic-list">
            {topics.map((topic, index) => <li key={topic.id}>
              <span className="roulette-topic-number" style={{ background: sliceColors[index % sliceColors.length] }} aria-hidden="true">{index + 1}</span>
              <label className="sr-only" htmlFor={`roulette-topic-${topic.id}`}>주제 {index + 1} 수정</label>
              <input id={`roulette-topic-${topic.id}`} value={topic.text} maxLength={MAX_ROULETTE_TOPIC_LENGTH} disabled={!writable} onChange={event => updateTopic(topic.id, event.target.value)} />
              <button type="button" className="roulette-remove-button" aria-label={`주제 삭제: ${topic.text || `주제 ${index + 1}`}`} disabled={!writable} onClick={() => removeTopic(topic.id)}><Trash2 size={15} /></button>
            </li>)}
          </ul>
          {!topics.length && <div className="roulette-list-empty">아직 등록된 주제가 없어요.<br />인물, 사건, 장소, 분위기 등 떠오르는 소재를 적어보세요.</div>}
          <p className="roulette-list-note">주제는 직접 고치거나 지울 수 있어요. 뽑기는 AI를 부르거나 메시지를 보내지 않습니다.</p>
        </section>
      </div>
    </section>
  );
}
