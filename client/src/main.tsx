import { trpc } from "@/lib/trpc";
import { COOKIE_NAME } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { recoverWorldbuildingBackupIfNeeded } from "./lib/worldbuilding-backup-restore";
import "./index.css";
import "./theme-pop.css";

const queryClient = new QueryClient();

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      headers() {
        // Preview auto-login fallback: when the browser blocks iframe cookies
        // (Safari ITP / private browsing / WebView), the runtime mirrors the
        // session into sessionStorage so we can forward it as a Bearer token.
        // The regular OAuth cookie flow keeps working and takes priority server-side.
        try {
          const raw = sessionStorage.getItem("manus-cookie");
          if (raw) {
            const prefix = `${COOKIE_NAME}=`;
            const pair = raw.split(";").find(s => s.trim().startsWith(prefix));
            const token = pair?.trim().slice(prefix.length);
            if (token) {
              return { Authorization: `Bearer ${token}` };
            }
          }
        } catch {
          // sessionStorage unavailable
        }
        return {};
      },
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

const root = createRoot(document.getElementById("root")!);

if ("serviceWorker" in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener("load", () => {
      void navigator.serviceWorker.register("/sw.js").catch(error => {
        console.warn("[PWA] 서비스 워커를 등록하지 못했어요.", error);
      });
    });
  } else {
    // Preview/dev에서는 HMR 파일이 서비스 워커 캐시에 갇히지 않도록
    // 같은 출처에 남아 있는 이전 등록을 정리합니다.
    void navigator.serviceWorker.getRegistrations().then(registrations => {
      registrations
        .filter(registration => new URL(registration.scope).origin === window.location.origin)
        .forEach(registration => void registration.unregister());
    });
  }
}

function renderApp() {
  root.render(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </trpc.Provider>,
  );
}

void recoverWorldbuildingBackupIfNeeded().then(renderApp).catch(error => {
  const message = error instanceof Error ? error.message : "복구 기록을 읽을 수 없습니다.";
  console.error("[ZIP Restore Recovery Error]", error);
  root.render(
    <main className="restore-recovery-screen" role="alert">
      <section className="restore-recovery-card">
        <h1>로컬 자료 복구가 필요해요</h1>
        <p>{message}</p>
        <p>복원 중이던 파일을 마저 확인하기 위해 자료를 지우지 않고 앱 실행을 잠시 멈췄어요.</p>
        <button type="button" onClick={() => window.location.reload()}>복구 다시 확인</button>
      </section>
    </main>,
  );
});
