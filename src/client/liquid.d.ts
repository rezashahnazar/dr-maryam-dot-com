export type LiquidSpec = { discs?: number[][]; k?: number; drops?: number[][] };
export declare function Liquid(
  img: HTMLImageElement,
  options: { host?: HTMLElement; flow?: number; spec: (src: string) => LiquidSpec },
): { see(on: boolean): void; play(on: boolean): void; destroy(): void } | null;
