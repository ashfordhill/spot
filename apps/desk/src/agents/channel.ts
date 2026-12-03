/*
 * A queue that is read as an async iterable: one side pushes values and ends it, the other reads
 * them in order with `for await`. The adapters use it for the events of a session.
 */
export class Channel<T> implements AsyncIterable<T> {
  private readonly values: T[] = [];
  private waiting: ((result: IteratorResult<T>) => void) | null = null;
  private ended = false;

  push(value: T): void {
    if (this.ended) return;
    if (this.waiting) {
      const wake = this.waiting;
      this.waiting = null;
      wake({ value, done: false });
    } else {
      this.values.push(value);
    }
  }

  /** No more values; those already pushed are still read. */
  end(): void {
    if (this.ended) return;
    this.ended = true;
    if (this.waiting) {
      const wake = this.waiting;
      this.waiting = null;
      wake({ value: undefined, done: true });
    }
  }

  get done(): boolean {
    return this.ended;
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        const value = this.values.shift();
        if (value !== undefined) return Promise.resolve({ value, done: false });
        if (this.ended) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => {
          this.waiting = resolve;
        });
      },
      return: () => {
        this.end();
        this.values.length = 0;
        return Promise.resolve({ value: undefined, done: true });
      },
    };
  }
}
