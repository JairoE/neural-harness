import { createHash } from "node:crypto";
export function cacheKey(inputs: Record<string, string | number>): string {
  return createHash("sha256")
    .update(
      JSON.stringify(
        Object.keys(inputs)
          .sort()
          .map((key) => [key, inputs[key]]),
      ),
    )
    .digest("hex");
}
