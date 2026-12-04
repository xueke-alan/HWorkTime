export const stageWidth: number;
export const stageHeight: number;
export const PATTERNS: readonly { name: string }[];
export const DOG_PATTERNS: readonly { name: string }[];
export const DEFAULT_DOG_BREED: string;
export type PetSpecies = "cat" | "dog";
export type CatHome = { home: number; homeScope: "summary" | "footer" };
export type CatTrack = {
  footer: boolean;
  summaryLeft: number;
  summaryWidth: number;
};

export interface CatRenderer {
  start(): void;
  stop(): void;
  setTrack(track: CatTrack): void;
  pet(): void;
  beginDrag(clientX: number, clientY: number): boolean;
  moveDrag(clientX: number, clientY: number): void;
  endDrag(commit: boolean): CatHome | null;
  feed(clientX?: number): boolean;
  throwBall(): boolean;
  getTreatCursor(): string;
  setCoat(coat: number): void;
  setSound(enabled: boolean): void;
  setWeather(enabled: boolean): void;
  dispose(): void;
}

export function createCat(
  canvas: HTMLCanvasElement,
  options: {
    species: PetSpecies;
    coat: number;
    sound: boolean;
    weather?: boolean;
    home: number;
    homeScope: CatHome["homeScope"];
    track: CatTrack;
    onHearts(x: number, y: number, canvasWidth: number): void;
    onFeeding(feeding: boolean): void;
    onHitBounds(bounds: {
      left: number;
      top: number;
      width: number;
      height: number;
      canvasWidth: number;
    }): void;
  },
): CatRenderer | null;
