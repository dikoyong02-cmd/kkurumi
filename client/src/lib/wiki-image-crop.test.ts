import { describe, expect, it } from "vitest";
import { clampPan, getCropGeometry } from "./wiki-image-crop";

describe("getCropGeometry", () => {
  it("keeps the entire image inside the square in contain mode", () => {
    const landscape = getCropGeometry(1200, 600, 0, "contain", 1, 512);
    expect(landscape.drawWidth).toBe(512);
    expect(landscape.drawHeight).toBe(256);
    expect(landscape.maxOffsetX).toBe(0);
    expect(landscape.maxOffsetY).toBe(0);

    const portrait = getCropGeometry(600, 1200, 0, "contain", 1, 512);
    expect(portrait.drawWidth).toBe(256);
    expect(portrait.drawHeight).toBe(512);
  });

  it("keeps contain mode uncropped even when a larger zoom value is supplied", () => {
    const geometry = getCropGeometry(1200, 600, 0, "contain", 3, 512);
    expect(geometry.drawWidth).toBe(512);
    expect(geometry.drawHeight).toBe(256);
    expect(geometry.maxOffsetX).toBe(0);
    expect(geometry.maxOffsetY).toBe(0);
  });

  it.each([
    [1200, 600],
    [600, 1200],
  ])("covers the square for a %i-by-%i image in crop mode", (width, height) => {
    const geometry = getCropGeometry(width, height, 0, "crop", 1, 512);
    expect(geometry.drawWidth).toBeGreaterThanOrEqual(512);
    expect(geometry.drawHeight).toBeGreaterThanOrEqual(512);
    expect(Math.min(geometry.drawWidth, geometry.drawHeight)).toBeCloseTo(512);
  });

  it("swaps drawing dimensions for quarter-turn rotations", () => {
    const original = getCropGeometry(1200, 600, 0, "contain", 1, 512);
    const clockwise = getCropGeometry(1200, 600, 90, "contain", 1, 512);
    const counterClockwise = getCropGeometry(1200, 600, 270, "contain", 1, 512);
    expect(clockwise.drawWidth).toBe(original.drawHeight);
    expect(clockwise.drawHeight).toBe(original.drawWidth);
    expect(counterClockwise.drawWidth).toBe(original.drawHeight);
    expect(counterClockwise.drawHeight).toBe(original.drawWidth);

    const halfTurn = getCropGeometry(1200, 600, 180, "contain", 1, 512);
    expect(halfTurn.drawWidth).toBe(original.drawWidth);
    expect(halfTurn.drawHeight).toBe(original.drawHeight);
  });

  it("scales crop geometry with zoom and reports the resulting pan limits", () => {
    const base = getCropGeometry(1200, 600, 0, "crop", 1, 512);
    const zoomed = getCropGeometry(1200, 600, 0, "crop", 2, 512);
    expect(zoomed.scale).toBe(base.scale * 2);
    expect(zoomed.drawWidth).toBe(base.drawWidth * 2);
    expect(zoomed.drawHeight).toBe(base.drawHeight * 2);
    expect(zoomed.maxOffsetX).toBe((zoomed.drawWidth - 512) / 2);
    expect(zoomed.maxOffsetY).toBe((zoomed.drawHeight - 512) / 2);
  });

  it("clamps normalized pan to [-1, 1] and maps non-finite values to zero", () => {
    expect(clampPan(-2)).toBe(-1);
    expect(clampPan(-0.25)).toBe(-0.25);
    expect(clampPan(0)).toBe(0);
    expect(clampPan(2)).toBe(1);
    expect(clampPan(Number.NaN)).toBe(0);
    expect(clampPan(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
