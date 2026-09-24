export interface LifecycleDependencies {
  window: { hide(): void; show(): void };
  updates: {
    startup(): Promise<unknown>;
    wake(): Promise<unknown>;
    checkNow(): Promise<unknown>;
    stop(): void;
  };
  previews: { cancelPending(): void };
  app: { quit(): void };
}

export class LifecycleService {
  private quitting = false;

  constructor(private dependencies: LifecycleDependencies) {}

  start() {
    return this.dependencies.updates.startup();
  }

  closeWindow() {
    if (!this.quitting) this.dependencies.window.hide();
  }

  open() {
    this.dependencies.window.show();
  }

  wake() {
    return this.dependencies.updates.wake();
  }

  checkNow() {
    return this.dependencies.updates.checkNow();
  }

  quit() {
    this.quitting = true;
    this.dependencies.updates.stop();
    this.dependencies.previews.cancelPending();
    this.dependencies.app.quit();
  }

  isQuitting() {
    return this.quitting;
  }
}
