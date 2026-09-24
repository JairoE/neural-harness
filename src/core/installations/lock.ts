const locks = new WeakMap<object, OperationLock>();

export class OperationLock {
  private tail: Promise<void> = Promise.resolve();

  async run<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  }
}

export function operationLock(owner: object) {
  let lock = locks.get(owner);
  if (!lock) {
    lock = new OperationLock();
    locks.set(owner, lock);
  }
  return lock;
}
