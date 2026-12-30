export type AtlasUI = {
  caption(phase: number): void;
  progress(t: number): void;
  depth(toScreen: (y: number) => number, height: number, layer: string): void;
  /** Paints the still tissue somewhere else and hands it over. Without it, it is painted on the spot. */
  paint?(k: number): Promise<CanvasImageSource>;
  /** Whether there is no graphics chip, so the drawing starts out lighter. */
  byHand?(): boolean;
};
export declare const SkinAtlas: ((
  canvas: HTMLCanvasElement,
  ui: AtlasUI,
) => { set(scene: string): void; play(on: boolean): void; see(on: boolean): void; seek(t: number): void; destroy(): void }) & {
  /** The still tissue at `k` pixels to a unit. In a worker it is an OffscreenCanvas. */
  tissue(k: number): HTMLCanvasElement | OffscreenCanvas;
};
