export class FakeClock {
  constructor(private time = Date.parse("2026-09-23T12:00:00Z")) {}
  now() {
    return this.time;
  }
  advance(ms: number) {
    this.time += ms;
  }
}
