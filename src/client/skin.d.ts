export type AtlasUI = {
  caption(phase: number): void;
  progress(t: number): void;
  depth(toScreen: (y: number) => number, height: number, layer: string): void;
};
export declare const SkinAtlas: (
  canvas: HTMLCanvasElement,
  ui: AtlasUI,
) => { set(scene: string): void; play(on: boolean): void; see(on: boolean): void; seek(t: number): void; destroy(): void };
