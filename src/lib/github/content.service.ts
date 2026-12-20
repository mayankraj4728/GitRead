import type { Octokit } from "@octokit/rest";
import { cached, cacheKeys, TTL } from "@/lib/cache";
import { withRetry } from "./client";

export class FileNotFoundError extends Error {
  constructor(path: string) {
    super(`File not found: ${path}`);
    this.name = "FileNotFoundError";
  }
}

/** Above this, a file isn't rendered (it would also bloat the cache). */
export const MAX_RENDER_BYTES = 10 * 1024 * 1024;

export class FileTooLargeError extends Error {
  constructor(path: string, size: number) {
    super(`File too large to preview (${size} bytes): ${path}`);
    this.name = "FileTooLargeError";
  }
}

/**
 * Fetch raw file text at a specific commit sha. Cached long-term because the
 * key is pinned to the sha — a new push produces a new sha, hence a fresh key.
 */
export async function getFileContent(
  owner: string,
  name: string,
  sha: string,
  path: string,
  octokit: Octokit,
): Promise<string> {
  const fullName = `${owner}/${name}`;
  return cached(cacheKeys.file(fullName, sha, path), TTL.content, async () => {
    const { data } = await withRetry(() =>
      octokit.repos.getContent({ owner, repo: name, path, ref: sha }),
    );
    if (Array.isArray(data) || data.type !== "file" || !("content" in data)) {
      throw new FileNotFoundError(path);
    }
    if (data.size > MAX_RENDER_BYTES) throw new FileTooLargeError(path, data.size);
    // Over 1 MiB the JSON response carries no content (`encoding: "none"`) —
    // decoding it gave an empty string, so large files opened blank. Those
    // must be fetched with the raw media type instead.
    if (data.encoding === "none" || (!data.content && data.size > 0)) {
      const res = await withRetry(() =>
        octokit.request("GET /repos/{owner}/{repo}/contents/{path}", {
          owner,
          repo: name,
          path,
          ref: sha,
          mediaType: { format: "raw" },
        }),
      );
      // Octokit types this as the JSON shape; with the raw format it's the
      // file body — text, or bytes depending on the response content type.
      const body = res.data as unknown;
      if (typeof body === "string") return body;
      if (body instanceof ArrayBuffer) return Buffer.from(body).toString("utf-8");
      if (ArrayBuffer.isView(body)) {
        return Buffer.from(body.buffer, body.byteOffset, body.byteLength).toString("utf-8");
      }
      throw new Error(`Unexpected raw response for ${path}`);
    }
    return Buffer.from(data.content, "base64").toString("utf-8");
  });
}

/**
 * Resolve a raw URL for a repo asset (used to rewrite relative image srcs so
 * they load from raw.githubusercontent.com).
 */
export function rawUrl(fullName: string, sha: string, path: string): string {
  return `https://raw.githubusercontent.com/${fullName}/${sha}/${path}`;
}
