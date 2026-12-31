/** Черга пісень: шляхи та поточне місце. */
export class Queue {
  private paths: string[] = [];
  private at = 0;

  /** Повертає пісню, з якої починати. */
  set(paths: string[], current = paths[0]): string | undefined {
    this.paths = paths;
    this.at = Math.max(0, paths.indexOf(current));
    return this.paths[this.at];
  }

  get info() { return { names: this.paths, at: this.at }; }

  jump(index: number): string | undefined {
    if (!(index in this.paths)) return undefined;
    this.at = index;
    return this.paths[index];
  }

  get length(): number { return this.paths.length; }

  /** Рукою чергу гортають по колу; сама собою вона закінчується. */
  step(delta: 1 | -1, auto: boolean): string | undefined {
    const n = this.paths.length;
    if (!n || (auto && this.at + delta >= n)) return undefined;
    this.at = (this.at + delta + n) % n;
    return this.paths[this.at];
  }
}
