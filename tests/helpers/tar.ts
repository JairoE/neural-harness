import { gzipSync } from "node:zlib";

export interface TarEntry {
  path: string;
  content?: string | Buffer;
  type?: "file" | "directory" | "symlink";
  link?: string;
}

function field(block: Buffer, offset: number, length: number, value: string) {
  block.write(
    value,
    offset,
    Math.min(length, Buffer.byteLength(value)),
    "utf8",
  );
}

function octal(value: number, length: number) {
  return `${value.toString(8).padStart(length - 1, "0")}\0`;
}

export function tarGzip(entries: TarEntry[]) {
  const chunks: Buffer[] = [];
  for (const entry of entries) {
    const body = Buffer.from(entry.content ?? "");
    const block = Buffer.alloc(512);
    field(block, 0, 100, entry.path);
    field(block, 100, 8, octal(entry.type === "directory" ? 0o755 : 0o644, 8));
    field(block, 108, 8, octal(0, 8));
    field(block, 116, 8, octal(0, 8));
    field(
      block,
      124,
      12,
      octal(entry.type === "file" || !entry.type ? body.length : 0, 12),
    );
    field(block, 136, 12, octal(0, 12));
    block.fill(0x20, 148, 156);
    field(
      block,
      156,
      1,
      entry.type === "directory" ? "5" : entry.type === "symlink" ? "2" : "0",
    );
    if (entry.link) field(block, 157, 100, entry.link);
    field(block, 257, 6, "ustar\0");
    field(block, 263, 2, "00");
    const checksum = [...block].reduce((sum, byte) => sum + byte, 0);
    field(block, 148, 8, `${checksum.toString(8).padStart(6, "0")}\0 `);
    chunks.push(block);
    if (body.length) {
      chunks.push(body);
      const padding = (512 - (body.length % 512)) % 512;
      if (padding) chunks.push(Buffer.alloc(padding));
    }
  }
  chunks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(chunks));
}
