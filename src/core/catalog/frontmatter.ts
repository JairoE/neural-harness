// Matches agent loaders: ignore a leading byte-order mark and trailing
// horizontal whitespace on either fence.
export function frontmatterBlock(content: string): string | undefined {
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  return /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)?.[1];
}
