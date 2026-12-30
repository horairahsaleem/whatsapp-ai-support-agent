export interface Clock {
  now(): Date;
  advance(ms: number): void;
  reset(): void;
  offsetMs(): number;
}

export class DemoClock implements Clock {
  private offset = 0;

  now(): Date {
    return new Date(Date.now() + this.offset);
  }

  advance(ms: number): void {
    this.offset += ms;
  }

  reset(): void {
    this.offset = 0;
  }

  offsetMs(): number {
    return this.offset;
  }
}

export class FixedClock implements Clock {
  constructor(private current: Date) {}

  now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }

  reset(): void {
    // Tests set the clock explicitly.
  }

  offsetMs(): number {
    return 0;
  }

  set(date: Date): void {
    this.current = new Date(date);
  }
}
