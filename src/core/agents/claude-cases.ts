import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { z } from "zod";
import { AppError } from "../../shared/contracts";
import { containedPath, isWithin } from "../filesystem/paths";
import type { ArmResult, InspectedPackage } from "../previews/types";

export interface ClaudeCase {
  root: string;
  manifestPath: string;
  promptPath: string;
  graderPaths: string[];
  skillPath: string | null;
}

interface ClaudeCaseOptions {
  allowedTools?: string[];
  includeActivationGrader?: boolean;
}

const excludedComponents = new Set([
  ".claude-plugin",
  ".mcp.json",
  "hooks",
  "agents",
  "commands",
  "evals",
  "monitors",
  "scripts",
]);

function writePrivate(path: string, content: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, content, { mode: 0o600 });
}

function removeClaudeTemp(root: string) {
  const makeRemovable = (path: string) => {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      chmodSync(path, 0o700);
      for (const name of readdirSync(path)) makeRemovable(join(path, name));
    } else chmodSync(path, 0o600);
  };
  makeRemovable(root);
  rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
}

export function createClaudeCase(
  root: string,
  pkg: InspectedPackage,
  taskText: string,
  arm: "baseline" | "treatment",
  options: ClaudeCaseOptions = {},
): ClaudeCase {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const manifestPath = join(root, ".claude-plugin/plugin.json");
  const manifest: Record<string, unknown> = {
    name: "skill-manager-preview",
    description: "Private Skill Manager preview package",
    version: "1.0.0",
    author: { name: "Skill Manager" },
  };

  let skillPath: string | null = null;
  if (arm === "treatment") {
    for (const relative of pkg.files) {
      if (relative.split("/").some((part) => excludedComponents.has(part)))
        continue;
      const source = containedPath(pkg.root, relative);
      const destination = containedPath(root, `source/${relative}`);
      writePrivate(destination, readFileSync(source));
    }
    manifest.skills = `./source/${pkg.skillPath}`;
    skillPath = containedPath(root, `source/${pkg.skillPath}/SKILL.md`);
  }
  writePrivate(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const caseRoot = join(root, "evals/preview");
  const promptPath = join(caseRoot, "prompt.md");
  writePrivate(
    promptPath,
    `---\nmax_turns: 10\ntimeout_seconds: 300\nallowed_tools: [${(options.allowedTools ?? ["Read", "Glob", "Grep", "Skill"]).join(", ")}]\n---\n\n${taskText}\n`,
  );

  const responseGrader = join(caseRoot, "graders/final-response.md");
  writePrivate(
    responseGrader,
    "---\ntype: regex\ntarget: last_message\npattern: '.+'\n---\n",
  );
  const graderPaths = [responseGrader];
  if (options.includeActivationGrader ?? true) {
    const activationGrader = join(caseRoot, "graders/skill-activation.md");
    const activation =
      arm === "treatment"
        ? `---\ntype: tool_used\ntool: Skill\ninput_match: '"skill"\\s*:\\s*"(?:[\\w-]+:)?${pkg.name.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}"'\n---\n`
        : "---\ntype: tool_used\ntool: Skill\nmin: 0\nmax: 0\n---\n";
    writePrivate(activationGrader, activation);
    graderPaths.push(activationGrader);
  }

  return {
    root,
    manifestPath,
    promptPath,
    graderPaths,
    skillPath,
  };
}

export function claudeEvalArgs(
  pluginRoot: string,
  resultPath: string,
  outputRoot: string,
  model: string,
) {
  return [
    "plugin",
    "eval",
    pluginRoot,
    "--ablation",
    "none",
    "--runs",
    "1",
    "--concurrency",
    "1",
    "--model",
    model,
    "--mocks",
    "record",
    "--no-publish",
    "--no-scaffold",
    "--keep-temp",
    "--trust-plugin",
    "--json",
    resultPath,
    "--output-dir",
    outputRoot,
  ];
}

const grader = z
  .object({
    name: z.string(),
    passed: z.boolean(),
  })
  .passthrough();
const run = z
  .object({
    passed: z.boolean(),
    tracePath: z.string().nullish(),
    graders: z.array(grader).default([]),
    error: z.string().nullish(),
  })
  .passthrough();
const aggregate = z
  .object({
    claudeVersion: z.string(),
    partial: z.boolean().default(false),
    partialReason: z.string().nullish(),
    suite: z.object({ modelOverride: z.string() }).passthrough(),
    cases: z
      .array(
        z.object({
          arms: z.object({ with: z.array(run).min(1) }).passthrough(),
        }),
      )
      .min(1),
  })
  .passthrough();

interface TraceSummary {
  model: string | null;
  output: string;
  activated: boolean;
  referenceReads: string[];
}

function summarizeTrace(text: string): TraceSummary {
  let model: string | null = null;
  let output = "";
  let activated = false;
  const referenceReads = new Set<string>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const item = value as Record<string, unknown>;
    if (
      item.type === "assistant" &&
      item.message &&
      typeof item.message === "object"
    ) {
      const message = item.message as Record<string, unknown>;
      if (typeof message.model === "string") model = message.model;
      if (Array.isArray(message.content)) {
        const textParts = message.content
          .filter(
            (part): part is Record<string, unknown> =>
              Boolean(part) && typeof part === "object",
          )
          .filter(
            (part) => part.type === "text" && typeof part.text === "string",
          )
          .map((part) => String(part.text));
        if (textParts.length) output = textParts.join("");
      }
    }
    if (item.type === "result" && typeof item.result === "string")
      output = item.result;
    if (item.type === "tool_use" && item.name === "Skill") activated = true;
    if (
      item.type === "tool_use" &&
      item.name === "Read" &&
      item.input &&
      typeof item.input === "object"
    ) {
      const path = (item.input as Record<string, unknown>).file_path;
      if (typeof path === "string" && path.includes("/source/"))
        referenceReads.add(path.slice(path.indexOf("/source/") + 8));
    }
    Object.values(item).forEach(visit);
  };
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      visit(JSON.parse(line) as unknown);
    } catch {
      // Claude traces can include non-JSON diagnostic lines.
    }
  }
  return { model, output, activated, referenceReads: [...referenceReads] };
}

export function parseClaudeEval(
  value: unknown,
  traceText = "",
  expectActivation = false,
): ArmResult {
  const parsed = aggregate.parse(value);
  const first = parsed.cases[0]!.arms.with[0]!;
  const trace = summarizeTrace(traceText);
  const activationPassed = first.graders.some(
    (item) => item.name === "skill-activation" && item.passed,
  );
  const activated = trace.activated || (expectActivation && activationPassed);
  return {
    status: first.passed && !parsed.partial ? "complete" : "failed",
    output: trace.output,
    actualModel: trace.model,
    agentVersion: parsed.claudeVersion,
    activationEvidence: activated
      ? [trace.activated ? "native-skill-tool" : "native-skill-grader"]
      : [],
    referenceReads: trace.referenceReads,
    reason: first.error ?? parsed.partialReason ?? undefined,
  };
}

export function readClaudeResult(
  path: string,
  ownedRoot: string,
  expectActivation: boolean,
): ArmResult {
  let externalRunRoot: string | undefined;
  try {
    const value = JSON.parse(readFileSync(path, "utf8")) as unknown;
    const parsed = aggregate.parse(value);
    const tracePath = parsed.cases[0]!.arms.with[0]!.tracePath;
    let trace = "";
    if (tracePath && existsSync(tracePath)) {
      const realRoot = realpathSync(ownedRoot);
      const realTrace = realpathSync(tracePath);
      if (!isWithin(realRoot, realTrace)) {
        const tempRoots = [...new Set([tmpdir(), "/tmp"])]
          .filter(existsSync)
          .map((path) => realpathSync(path));
        const tempRoot = tempRoots.find((candidate) =>
          isWithin(candidate, realTrace),
        );
        const parts = tempRoot ? relative(tempRoot, realTrace).split(sep) : [];
        if (
          !tempRoot ||
          parts.length !== 3 ||
          !/^e-[A-Za-z0-9_-]+$/.test(parts[0]!) ||
          parts[1] !== "out" ||
          parts[2] !== "trace.jsonl"
        )
          throw new AppError(
            "unsupported",
            "Claude trace escaped preview storage",
          );
        const candidateRoot = join(tempRoot, parts[0]!);
        const owner = statSync(candidateRoot);
        if (
          lstatSync(candidateRoot).isSymbolicLink() ||
          !owner.isDirectory() ||
          (process.getuid && owner.uid !== process.getuid())
        )
          throw new AppError(
            "unsupported",
            "Claude trace ownership could not be verified",
          );
        externalRunRoot = candidateRoot;
      }
      if (statSync(realTrace).size > 8 * 1024 * 1024)
        throw new AppError(
          "unsupported",
          "Claude trace exceeded the size limit",
        );
      trace = readFileSync(realTrace, "utf8");
    }
    return parseClaudeEval(value, trace, expectActivation);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      "io_error",
      "Claude evaluation result was incomplete or invalid",
    );
  } finally {
    if (externalRunRoot) removeClaudeTemp(externalRunRoot);
  }
}
