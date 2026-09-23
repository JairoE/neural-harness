import { z } from "zod";
export const agentSchema = z.enum(["codex", "claude-code"]);
export const idSchema = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (v) => ![...v].some((c) => c.charCodeAt(0) < 32),
    "Invalid identifier",
  );
export const repositoryUrlSchema = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "github.com" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^\/[\w.-]+\/[\w.-]+\/?$/.test(url.pathname) &&
      !url.pathname.split("/").some((p) => p === "." || p === "..")
    );
  } catch {
    return false;
  }
}, "Enter an HTTPS GitHub repository URL without credentials or query parameters");
export const previewRequestSchema = z.strictObject({
  skillKey: idSchema,
  revisionId: idSchema,
  agentId: agentSchema,
  model: z.string().trim().min(1).max(200),
  taskText: z
    .string()
    .min(1)
    .max(50000)
    .refine((v) => v.trim().length > 0, "Enter a task"),
  forceRerun: z.boolean(),
});
export const destinationsSchema = z
  .array(agentSchema)
  .min(1)
  .max(2)
  .refine((v) => new Set(v).size === v.length);
