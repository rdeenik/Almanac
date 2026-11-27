// Node-only FileSource reading frozen files from the repo. Not exported from index.ts (Workers have no fs).
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { FileSource } from "./files.js";

export function fsFileSource(root: string): FileSource {
  const read = async (p: string) => { if (p.includes("..")) return null; try { return await readFile(resolve(root, p)); } catch { return null; } };
  return {
    async text(p) { const b = await read(p); return b ? b.toString("utf8") : null; },
    async bytes(p) { const b = await read(p); return b ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer : null; },
  };
}
