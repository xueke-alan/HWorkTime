import type { PlaySample } from "./ranch-rules";

export type PlayPoint = Omit<PlaySample, "from" | "until">;
const writeInterval = 2_000;
const maxFrameGap = 250;

export class RanchActivity {
  private previous = new Set<string>();
  private lastFrame = 0;
  private lastWrite = 0;
  private samples: PlaySample[] = [];
  private tails = new Map<string, PlaySample>();

  constructor(private submit: (samples: PlaySample[]) => void) {}

  observe(now: number, points: PlayPoint[]) {
    const from = this.lastFrame;
    if (!this.lastWrite) this.lastWrite = now;
    if (from && now > from && now - from <= maxFrameGap) {
      for (const point of points) {
        if (!this.previous.has(point.id)) continue;
        const last = this.tails.get(point.id);
        // A drop can trigger anywhere within the batch. Keep the position of each interval.
        if (
          last?.until === from &&
          last.side === point.side &&
          last.position === point.position &&
          last.railOffsetY === point.railOffsetY
        ) {
          last.until = now;
        } else {
          const sample = { ...point, from, until: now };
          this.samples.push(sample);
          this.tails.set(point.id, sample);
        }
      }
    }
    this.previous = new Set(points.map(({ id }) => id));
    this.lastFrame = now;
    if (now - this.lastWrite >= writeInterval) {
      this.flush();
      this.lastWrite = now;
    }
  }

  pause() {
    this.flush();
    this.previous.clear();
    this.lastFrame = this.lastWrite = 0;
  }

  private flush() {
    if (this.samples.length) this.submit(this.samples);
    this.samples = [];
    this.tails.clear();
  }
}
