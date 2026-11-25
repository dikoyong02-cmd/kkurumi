export type WikiImageRotation = 0 | 90 | 180 | 270;
export type WikiImageMode = "contain" | "crop";

export type CropGeometry = {
  scale: number;
  drawWidth: number;
  drawHeight: number;
  maxOffsetX: number;
  maxOffsetY: number;
};

/** Keep pointer-based pan values normalized to the inclusive interval [-1, 1]. */
export function clampPan(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

/**
 * Return the rotated image's drawing geometry in a square canvas. Contain mode
 * always fits the complete rotated image; zoom only enlarges an explicitly
 * selected crop, whose overflow determines the available pan distance.
 */
export function getCropGeometry(
  imageWidth: number,
  imageHeight: number,
  rotation: WikiImageRotation,
  mode: WikiImageMode,
  zoom: number,
  size: number,
): CropGeometry {
  if (
    !Number.isFinite(imageWidth) ||
    !Number.isFinite(imageHeight) ||
    !Number.isFinite(zoom) ||
    !Number.isFinite(size) ||
    imageWidth <= 0 ||
    imageHeight <= 0 ||
    zoom <= 0 ||
    size <= 0
  ) {
    throw new RangeError("이미지 크기, 확대율, 캔버스 크기는 양의 유한한 값이어야 합니다.");
  }
  if (![0, 90, 180, 270].includes(rotation) || (mode !== "contain" && mode !== "crop")) {
    throw new RangeError("회전 각도 또는 이미지 표시 모드가 올바르지 않습니다.");
  }

  const swapsDimensions = rotation === 90 || rotation === 270;
  const rotatedWidth = swapsDimensions ? imageHeight : imageWidth;
  const rotatedHeight = swapsDimensions ? imageWidth : imageHeight;
  const fitScale =
    mode === "contain"
      ? Math.min(size / rotatedWidth, size / rotatedHeight)
      : Math.max(size / rotatedWidth, size / rotatedHeight);
  const scale = fitScale * (mode === "crop" ? zoom : 1);
  const drawWidth = rotatedWidth * scale;
  const drawHeight = rotatedHeight * scale;

  return {
    scale,
    drawWidth,
    drawHeight,
    maxOffsetX: mode === "crop" ? Math.max(0, (drawWidth - size) / 2) : 0,
    maxOffsetY: mode === "crop" ? Math.max(0, (drawHeight - size) / 2) : 0,
  };
}
