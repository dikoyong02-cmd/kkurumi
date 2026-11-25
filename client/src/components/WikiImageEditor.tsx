import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clampPan,
  getCropGeometry,
  type WikiImageMode,
  type WikiImageRotation,
} from "../lib/wiki-image-crop";

type WikiImageEditorProps = {
  source: Blob;
  onCancel: () => void;
  onApply: (edited: Blob) => Promise<boolean>;
};

type Pan = { x: number; y: number };
type DragState = { pointerId: number; x: number; y: number };

const CANVAS_SIZE = 512;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_IMAGE_SIDE = 8000;
const MAX_IMAGE_PIXELS = 40_000_000;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ROTATIONS: WikiImageRotation[] = [0, 90, 180, 270];

function drawPreview(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  rotation: WikiImageRotation,
  mode: WikiImageMode,
  zoom: number,
  pan: Pan,
): boolean {
  const context = canvas.getContext("2d");
  if (!context) return false;

  const geometry = getCropGeometry(
    image.naturalWidth,
    image.naturalHeight,
    rotation,
    mode,
    zoom,
    CANVAS_SIZE,
  );
  const offsetX = mode === "crop" ? clampPan(pan.x) * geometry.maxOffsetX : 0;
  const offsetY = mode === "crop" ? clampPan(pan.y) * geometry.maxOffsetY : 0;

  context.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  context.save();
  context.translate(CANVAS_SIZE / 2 + offsetX, CANVAS_SIZE / 2 + offsetY);
  context.rotate((rotation * Math.PI) / 180);
  context.drawImage(
    image,
    (-image.naturalWidth * geometry.scale) / 2,
    (-image.naturalHeight * geometry.scale) / 2,
    image.naturalWidth * geometry.scale,
    image.naturalHeight * geometry.scale,
  );
  context.restore();
  return true;
}

export default function WikiImageEditor({ source, onCancel, onApply }: WikiImageEditorProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [rotation, setRotation] = useState<WikiImageRotation>(0);
  const [mode, setMode] = useState<WikiImageMode>("contain");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Pan>({ x: 0, y: 0 });
  const [error, setError] = useState("");
  const [isApplying, setIsApplying] = useState(false);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== "Tab") return;

      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(element => element.getAttribute("aria-hidden") !== "true");
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [onCancel]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setImage(null);
    setError("");
    setRotation(0);
    setMode("contain");
    setZoom(1);
    setPan({ x: 0, y: 0 });
    dragRef.current = null;

    if (!ACCEPTED_TYPES.has(source.type.toLowerCase())) {
      setError("JPG, PNG, WebP 형식의 이미지만 편집할 수 있습니다.");
      return () => {
        active = false;
      };
    }
    if (source.size > MAX_FILE_SIZE) {
      setError("이미지는 최대 10MB까지 사용할 수 있습니다.");
      return () => {
        active = false;
      };
    }

    try {
      objectUrl = URL.createObjectURL(source);
      const decodedImage = new Image();
      decodedImage.onload = () => {
        if (!active) return;
        const width = decodedImage.naturalWidth;
        const height = decodedImage.naturalHeight;
        if (
          width <= 0 ||
          height <= 0 ||
          width > MAX_IMAGE_SIDE ||
          height > MAX_IMAGE_SIDE ||
          width * height > MAX_IMAGE_PIXELS
        ) {
          setError("이미지 크기는 가로·세로 각각 8000px 이하, 전체 40MP 이하여야 합니다.");
          return;
        }
        setImage(decodedImage);
      };
      decodedImage.onerror = () => {
        if (active) setError("이미지를 해독하지 못했습니다. 파일이 손상되지 않았는지 확인해 주세요.");
      };
      decodedImage.src = objectUrl;
    } catch {
      setError("이미지를 불러오지 못했습니다. 브라우저에서 이미지 파일을 열 수 없습니다.");
    }

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source]);

  const geometry = useMemo(
    () =>
      image
        ? getCropGeometry(
            image.naturalWidth,
            image.naturalHeight,
            rotation,
            mode,
            zoom,
            CANVAS_SIZE,
          )
        : null,
    [image, rotation, mode, zoom],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    try {
      if (!drawPreview(canvas, image, rotation, mode, zoom, pan)) {
        setError("미리보기 캔버스를 만들 수 없습니다.");
      }
    } catch {
      setError("이미지 미리보기를 표시하지 못했습니다.");
    }
  }, [image, rotation, mode, zoom, pan]);

  const chooseRotation = useCallback((next: WikiImageRotation) => {
    setRotation(next);
    setPan({ x: 0, y: 0 });
  }, []);

  const chooseMode = useCallback((next: WikiImageMode) => {
    setMode(next);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== "crop" || !geometry || (!geometry.maxOffsetX && !geometry.maxOffsetY)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !canvas || !geometry) return;

    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const deltaX = ((event.clientX - drag.x) * CANVAS_SIZE) / rect.width;
    const deltaY = ((event.clientY - drag.y) * CANVAS_SIZE) / rect.height;
    dragRef.current = { ...drag, x: event.clientX, y: event.clientY };
    setPan(current => ({
      x: geometry.maxOffsetX ? clampPan(current.x + deltaX / geometry.maxOffsetX) : 0,
      y: geometry.maxOffsetY ? clampPan(current.y + deltaY / geometry.maxOffsetY) : 0,
    }));
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const applyEdit = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !image || isApplying) return;
    setError("");
    setIsApplying(true);
    try {
      // Render from the exact current state before export so the saved image
      // cannot lag one React paint behind the live preview.
      if (!drawPreview(canvas, image, rotation, mode, zoom, pan)) {
        throw new Error("canvas-context");
      }
      const edited = await new Promise<Blob>((resolve, reject) => {
        try {
          canvas.toBlob(blob => {
            if (blob) resolve(blob);
            else reject(new Error("canvas-export"));
          }, "image/png");
        } catch (exportError) {
          reject(exportError);
        }
      });
      const succeeded = await onApply(edited);
      if (!succeeded) setError("편집한 이미지를 저장하지 못했습니다. 다시 시도해 주세요.");
    } catch {
      setError("PNG 이미지를 내보내지 못했습니다. 브라우저의 이미지 처리 기능을 확인해 주세요.");
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="image-editor-backdrop">
      <div
        ref={dialogRef}
        className="image-editor-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wiki-image-editor-title"
        tabIndex={-1}
      >
        <header className="image-editor-titlebar">
          <h2 id="wiki-image-editor-title">사진 편집</h2>
          <p>미리보기와 저장 이미지는 512 × 512 PNG입니다.</p>
        </header>

        <main className="image-editor-body">
          <canvas
            ref={canvasRef}
            className="image-editor-canvas"
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            aria-label="편집 미리보기. 자르기 모드에서 드래그해 사진 위치를 조정할 수 있습니다."
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
          />

          <section className="image-editor-mode" aria-label="사진 표시 모드">
            <button
              type="button"
              onClick={() => chooseMode("contain")}
              disabled={!image || isApplying}
              aria-pressed={mode === "contain"}
            >
              전체 사진 보기
            </button>
            <button
              type="button"
              onClick={() => chooseMode(mode === "crop" ? "contain" : "crop")}
              disabled={!image || isApplying}
              aria-pressed={mode === "crop"}
            >
              정사각형 자르기
            </button>
          </section>

          <section className="image-editor-tools" aria-label="사진 조정 도구">
            <fieldset>
              <legend>회전</legend>
              {ROTATIONS.map(degrees => (
                <button
                  key={degrees}
                  type="button"
                  onClick={() => chooseRotation(degrees)}
                  disabled={!image || isApplying}
                  aria-pressed={rotation === degrees}
                  aria-label={`${degrees}도 회전`}
                >
                  {degrees}°
                </button>
              ))}
            </fieldset>
            <label>
              <span>사진 확대 비율</span>
              <span aria-hidden="true">{zoom.toFixed(1)}×</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                disabled={!image || mode !== "crop" || isApplying}
                onChange={event => setZoom(Number(event.currentTarget.value))}
                aria-label="사진 확대 비율"
              />
            </label>
            {mode === "contain" && <p>기본 설정은 사진 전체를 보존합니다. 가장자리를 자르려면 ‘정사각형 자르기’를 선택하세요.</p>}
          </section>

          {error && <p className="image-editor-error" role="alert">{error}</p>}
        </main>

        <footer className="image-editor-actions">
          <button type="button" onClick={onCancel} disabled={isApplying}>취소</button>
          <button type="button" onClick={applyEdit} disabled={!image || isApplying}>
            {isApplying ? "저장 중…" : "적용"}
          </button>
        </footer>
      </div>
    </div>
  );
}
