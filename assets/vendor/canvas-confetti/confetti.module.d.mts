interface Shape {
  type: "path";
  path: string;
  matrix: number[];
}
interface Options {
  particleCount: number;
  angle: number;
  spread: number;
  startVelocity: number;
  decay: number;
  gravity: number;
  ticks: number;
  origin: { x: number; y: number };
  colors: string[];
  shapes: Shape[];
  scalar: number;
}
interface Cannon {
  (options: Options): Promise<void> | null;
  reset(): void;
}
declare const confetti: {
  create(
    canvas: HTMLCanvasElement,
    options: { resize: boolean; useWorker: boolean },
  ): Cannon;
  shapeFromPath(options: { path: string; matrix: number[] }): Shape;
};
export default confetti;
