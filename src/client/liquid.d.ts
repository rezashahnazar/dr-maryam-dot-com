export type LiquidSpec = { discs?: number[][]; k?: number; drops?: number[][] };
export declare function Liquid(
  img: HTMLImageElement,
  options: { host?: HTMLElement; /** The page shows the photo flipped, as when it reads from left to right. */ mirrored?: boolean; over?: (img: HTMLImageElement) => number; flow?: number; spec: (src: string) => LiquidSpec },
): { see(on: boolean): void; play(on: boolean): void; destroy(): void } | null;
