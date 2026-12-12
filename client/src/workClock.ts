// Daylight tracks workload. Hold the last shift briefly so a short reply or a queue
// handoff doesn't make the sun jump, then ease into a quiet blue evening.
export class WorkClock {
  private busyUntil = 0;
  private target = 19.5;
  update(hour: number, count: number, now: number, dt: number) {
    if (count > 0) {
      this.busyUntil = now + 15;
      this.target = Math.max(12, 16 - Math.log2(count) * 2);
    } else if (now >= this.busyUntil) this.target = 19.5;
    return hour + (this.target - hour) * (1 - Math.exp(-Math.min(dt, .25) / 5));
  }
}
