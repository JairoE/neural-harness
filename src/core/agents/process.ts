import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { AppError } from "../../shared/contracts";
export function agentEnvironment(source = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of [
    "HOME",
    "PATH",
    "TMPDIR",
    "LANG",
    "LC_ALL",
    "USER",
    "LOGNAME",
    "SHELL",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "HTTPS_PROXY",
    "HTTP_PROXY",
    "NO_PROXY",
    "CODEX_HOME",
  ])
    if (source[key]) env[key] = source[key];
  return env;
}
export function stopProcess(child: ChildProcessWithoutNullStreams) {
  if (!child.pid || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
  const escalation = setTimeout(() => {
    try {
      process.kill(-child.pid!, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }, 1000);
  escalation.unref();
  child.once("close", () => clearTimeout(escalation));
}
export function runProcess(
  executable: string,
  args: string[],
  options: {
    input?: string;
    cwd?: string;
    temporaryDirectory?: string;
    signal: AbortSignal;
    maxBytes?: number;
  },
): Promise<{
  stdout: string;
  stderr: string;
  code: number | null;
  cancelled: boolean;
}> {
  options.signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: options.cwd,
      env: {
        ...agentEnvironment(),
        ...(options.temporaryDirectory
          ? { TMPDIR: options.temporaryDirectory }
          : {}),
      },
      detached: true,
      shell: false,
      stdio: "pipe",
    });
    let stdout = "",
      stderr = "",
      size = 0;
    let overflow = false;
    const abort = () => stopProcess(child);
    options.signal.addEventListener("abort", abort, { once: true });
    const collect = (stream: "stdout" | "stderr", chunk: Buffer) => {
      size += chunk.length;
      if (size > (options.maxBytes ?? 8 * 1024 * 1024)) {
        overflow = true;
        stopProcess(child);
        return;
      }
      if (stream === "stdout") stdout += chunk.toString();
      else stderr += chunk.toString();
    };
    child.stdout.on("data", (b: Buffer) => collect("stdout", b));
    child.stderr.on("data", (b: Buffer) => collect("stderr", b));
    child.once("error", () =>
      reject(
        new AppError("not_found", "Agent executable could not be started"),
      ),
    );
    child.once("close", (code) => {
      options.signal.removeEventListener("abort", abort);
      if (overflow)
        reject(
          new AppError("unsupported", "Agent response exceeded the size limit"),
        );
      else resolve({ stdout, stderr, code, cancelled: options.signal.aborted });
    });
    child.stdin.on("error", () => {
      /* Process termination closes piped input. */
    });
    child.stdin.end(options.input ?? "");
  });
}
