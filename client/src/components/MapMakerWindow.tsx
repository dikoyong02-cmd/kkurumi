import { useMemo, useState } from "react";
import { Map as MapIcon, MapPin, Minus, Plus, RotateCcw, Route, X } from "lucide-react";
import type { WorldChat } from "@/lib/worldbuilding-storage";

type Landmark = { id: string; x: number; y: number; label: string };
type SavedMap = { title: string; landmarks: Landmark[]; roads: Array<{ id: string; from: string; to: string }> };
type Props = { chat: WorldChat; onClose: () => void };
const keyFor = (id: string) => `worldseed.map.${id}.v1`;
function readMap(id: string): SavedMap {
  try { const value = JSON.parse(localStorage.getItem(keyFor(id)) || "null"); if (value && Array.isArray(value.landmarks) && Array.isArray(value.roads)) return value; } catch { /* use an empty map */ }
  return { title: "새 지도", landmarks: [], roads: [] };
}
export default function MapMakerWindow({ chat, onClose }: Props) {
  const [mapData, setMapData] = useState<SavedMap>(() => readMap(chat.id));
  const [tool, setTool] = useState<"pin" | "road">("pin");
  const [label, setLabel] = useState("");
  const [firstRoadPoint, setFirstRoadPoint] = useState<string | null>(null);
  const save = (next: SavedMap) => { setMapData(next); try { localStorage.setItem(keyFor(chat.id), JSON.stringify(next)); } catch { window.alert("브라우저 저장 공간에 지도를 저장하지 못했어요."); } };
  const points = useMemo(() => new Map(mapData.landmarks.map(point => [point.id, point])), [mapData.landmarks]);
  const addPoint = (event: React.MouseEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.max(3, Math.min(97, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.max(4, Math.min(96, ((event.clientY - bounds.top) / bounds.height) * 100));
    if (tool === "pin") {
      const value = label.trim() || `장소 ${mapData.landmarks.length + 1}`;
      save({ ...mapData, landmarks: [...mapData.landmarks, { id: crypto.randomUUID(), x, y, label: value }] }); setLabel(""); return;
    }
    const closest = mapData.landmarks.filter(p => Math.hypot(p.x-x, p.y-y) < 8).sort((a,b) => Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
    if (!closest) { window.alert("길을 연결하려면 먼저 장소 두 곳을 표시해 주세요."); return; }
    if (!firstRoadPoint) { setFirstRoadPoint(closest.id); return; }
    if (firstRoadPoint !== closest.id) save({ ...mapData, roads: [...mapData.roads, { id: crypto.randomUUID(), from: firstRoadPoint, to: closest.id }] });
    setFirstRoadPoint(null);
  };
  return <div className="mapmaker-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="mapmaker-window" role="dialog" aria-modal="true" aria-labelledby="mapmaker-title">
      <header className="mapmaker-titlebar"><span><MapIcon size={15}/></span><div><strong id="mapmaker-title">세계 지도 제작</strong><small>{chat.title} · 이 브라우저에 자동 저장</small></div><button type="button" aria-label="지도 닫기" onClick={onClose}><X size={16}/></button></header>
      <div className="mapmaker-toolbar"><label>지도 이름 <input value={mapData.title} maxLength={80} onChange={e => save({ ...mapData, title: e.target.value })}/></label><label>장소 이름 <input value={label} maxLength={80} placeholder="예: 달빛 항구" onChange={e => setLabel(e.target.value)}/></label><button type="button" className={tool === "pin" ? "selected" : ""} onClick={() => {setTool("pin");setFirstRoadPoint(null)}}><MapPin size={14}/> 장소 표시</button><button type="button" className={tool === "road" ? "selected" : ""} onClick={() => {setTool("road");setFirstRoadPoint(null)}}><Route size={14}/> 길 연결</button><button type="button" onClick={() => { if (window.confirm("이 지도의 장소와 길을 모두 지울까요?")) save({ ...mapData, landmarks: [], roads: [] }); }}><RotateCcw size={14}/> 비우기</button></div>
      <p className="mapmaker-help">{tool === "pin" ? "지도판을 눌러 장소를 표시하세요. 장소 이름을 비우면 자동으로 이름을 붙입니다." : "길 연결을 선택한 뒤 지도에서 출발 장소와 도착 장소 근처를 차례로 눌러 연결하세요."}</p>
      <div className="mapmaker-canvas-wrap"><svg className="mapmaker-canvas" viewBox="0 0 100 100" preserveAspectRatio="none" onClick={addPoint} role="img" aria-label={`${mapData.title} 지도판`}>
        <defs><pattern id="map-grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M 5 0 L 0 0 0 5" fill="none" stroke="#567b6870" strokeWidth=".12"/></pattern></defs><rect width="100" height="100" fill="#dce9d6"/><path d="M0 67 Q18 58 34 70 T68 67 T100 74 V100 H0Z" fill="#a7cfda"/><path d="M0 67 Q18 58 34 70 T68 67 T100 74" fill="none" stroke="#74aebd" strokeWidth=".7"/><path d="M8 19 Q20 8 34 20 T62 20 T92 18 M12 42 Q25 31 38 44 T72 41 T96 47 M5 56 Q19 47 30 57" fill="none" stroke="#a3bd91" strokeWidth="1.5"/><rect width="100" height="100" fill="url(#map-grid)"/>
        {mapData.roads.map(road => { const a=points.get(road.from), b=points.get(road.to); return a&&b ? <g key={road.id}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#fff5d7" strokeWidth="1.6"/><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#9a744e" strokeWidth=".55" strokeDasharray="1.5 1"/></g> : null; })}
        {mapData.landmarks.map(point => <g key={point.id} className={`mapmaker-point ${firstRoadPoint===point.id?"active":""}`} transform={`translate(${point.x} ${point.y})`}><circle r="2.1" fill="#fff" stroke="#345c50" strokeWidth=".65"/><circle r=".9" fill="#dc6857"/><text x="2.8" y="1.1">{point.label.slice(0,22)}</text></g>)}
        <text x="96" y="8" textAnchor="end" className="mapmaker-north">N ↑</text>
      </svg></div>
      <footer className="mapmaker-footer"><span>{mapData.landmarks.length}곳 · {mapData.roads.length}개 길{firstRoadPoint ? " · 도착 장소를 선택하세요" : ""}</span><button type="button" onClick={onClose}>닫기</button></footer>
    </section>
  </div>;
}
