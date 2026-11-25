import { Check, FileText, HelpCircle, Network, Sparkles, Sprout, X } from "lucide-react";
import type { MouseEvent } from "react";
import { buildWorldMindMap } from "@/lib/worldbuilding-mindmap";
import type { WorldChat } from "@/lib/worldbuilding-storage";

type MindmapWindowProps = {
  chat: WorldChat;
  onClose: () => void;
  onToggleAuto: () => void;
};

const branchIcons = {
  source: FileText,
  context: Sparkles,
  confirmed: Check,
  pending: HelpCircle,
  unresolved: Network,
};

export default function MindmapWindow({ chat, onClose, onToggleAuto }: MindmapWindowProps) {
  const branches = buildWorldMindMap(chat);

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <div className="mindmap-backdrop" onMouseDown={closeFromBackdrop}>
      <section className="mindmap-window" role="dialog" aria-modal="true" aria-labelledby="mindmap-title">
        <header className="mindmap-titlebar">
          <span className="mindmap-app-icon"><Network size={15} /></span>
          <div className="mindmap-title-copy">
            <strong id="mindmap-title">세계관 마인드맵</strong>
            <span>채팅 설정 자동 연결</span>
          </div>
          <button className="retro-window-close" type="button" aria-label="마인드맵 닫기" onClick={onClose}><X size={15} /></button>
        </header>

        <div className="mindmap-toolbar">
          <div className="mindmap-toolbar-copy">
            <span className="retro-status-led" />
            <span><strong>자동 마인드맵</strong><small>현재 채팅의 설정과 기억장에서 구성</small></span>
          </div>
          <button
            type="button"
            className={`mindmap-auto-toggle ${chat.autoMindmap ? "is-on" : ""}`}
            role="switch"
            aria-checked={chat.autoMindmap}
            aria-label="이 채팅 자동 마인드맵"
            onClick={onToggleAuto}
          >
            <span className="toggle-track"><span className="toggle-thumb" /></span>
            <span>{chat.autoMindmap ? "켜짐" : "꺼짐"}</span>
          </button>
        </div>

        <div className="mindmap-window-body">
          {chat.autoMindmap ? (
            <>
              <div className="mindmap-root-node">
                <span className="mindmap-root-sprout"><Sprout size={20} /></span>
                <span><small>WORLD ROOT</small><strong>{chat.title || "새 세계관"}</strong></span>
              </div>
              <div className="mindmap-connector" aria-hidden="true" />
              <div className="mindmap-branches">
                {branches.map(branch => {
                  const Icon = branchIcons[branch.id];
                  return (
                    <article className={`mindmap-branch mindmap-branch--${branch.className}`} key={branch.id}>
                      <div className="mindmap-branch-heading">
                        <span className="mindmap-branch-icon"><Icon size={13} /></span>
                        <strong>{branch.title}</strong>
                        <small>{branch.items.length}</small>
                      </div>
                      <ul>
                        {branch.items.length > 0
                          ? branch.items.map((item, index) => <li key={`${branch.id}-${index}`}>{item}</li>)
                          : <li className="mindmap-empty-item">아직 기록된 내용이 없어요.</li>}
                      </ul>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="mindmap-paused-state">
              <div className="mindmap-paused-icon"><Network size={24} /></div>
              <strong>자동 갱신이 꺼져 있어요</strong>
              <p>이 채팅의 마인드맵 연결이 일시 중지됐어요. 다시 켜면 현재 설정과 기억장에서 자동으로 구성됩니다.</p>
              <button className="classic-button" type="button" onClick={onToggleAuto}>자동 마인드맵 켜기</button>
            </div>
          )}
        </div>

        <footer className="mindmap-window-footer">
          <span><span className="retro-status-led" /> 채팅별 로컬 설정</span>
          <button className="classic-button" type="button" onClick={onClose}>닫기</button>
        </footer>
      </section>
    </div>
  );
}
