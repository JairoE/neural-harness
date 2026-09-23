import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { AppError } from "../../shared/contracts";
import { agentEnvironment, stopProcess } from "./process";
export interface RpcMessage {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { message?: string };
}
export class CodexProtocol {
  private child: ChildProcessWithoutNullStreams;
  private sequence = 0;
  private pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();
  private failure?: AppError;
  onMessage: (message: RpcMessage) => void = () => {};
  onFailure: (error: AppError) => void = () => {};
  readonly closed: Promise<void>;
  constructor(executable: string, args: string[], cwd: string) {
    this.child = spawn(executable, args, {
      cwd,
      env: agentEnvironment(),
      stdio: "pipe",
      detached: true,
      shell: false,
    });
    this.child.stderr.resume(); // Never retain agent diagnostics that may contain private configuration.
    this.child.stdin.on("error", () =>
      this.fail(new AppError("io_error", "Agent input closed")),
    );
    this.child.on("error", () =>
      this.fail(
        new AppError("not_found", "Agent executable could not be started"),
      ),
    );
    let bytes = 0;
    this.child.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 16 * 1024 * 1024)
        this.fail(
          new AppError("unsupported", "Agent protocol exceeded size limit"),
        );
    });
    createInterface({ input: this.child.stdout }).on("line", (line) => {
      let message: RpcMessage;
      try {
        const value: unknown = JSON.parse(line);
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new Error();
        message = value as RpcMessage;
      } catch {
        this.fail(new AppError("io_error", "Agent sent invalid protocol JSON"));
        return;
      }
      if (message.id !== undefined && !message.method) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error)
          pending.reject(
            new AppError(
              "unsupported",
              "Agent rejected the preview protocol request",
            ),
          );
        else pending.resolve(message.result);
      } else this.onMessage(message);
    });
    this.closed = new Promise((resolve) =>
      this.child.once("close", () => {
        this.fail(new AppError("io_error", "Agent process exited"));
        resolve();
      }),
    );
  }
  private fail(error: AppError) {
    if (this.failure) return;
    this.failure = error;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    this.onFailure(error);
    stopProcess(this.child);
  }
  call(method: string, params: unknown): Promise<unknown> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      const id = ++this.sequence;
      const timer = setTimeout(
        () =>
          this.fail(
            new AppError("timeout", "Agent protocol request timed out"),
          ),
        15000,
      );
      this.pending.set(id, { resolve, reject, timer });
      this.send({ id, method, params });
    });
  }
  send(message: unknown) {
    if (!this.failure) this.child.stdin.write(JSON.stringify(message) + "\n");
  }
  async close() {
    stopProcess(this.child);
    await this.closed;
  }
}
