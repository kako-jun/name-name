// Issue #237 / #234 / #1247: scripts listing endpoint の基本テスト（単一言語プロジェクト）。
// 脚本は `scriptsDirs` の置き場所（ogurasia は scripts/ja）だけから列挙する。
// リポ直下の .md を列挙する旧経路・本文 peek (frontmatter) は #1247 で削除済み。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/types";

const ENV: Env = {
  ALLOWED_ORIGIN: "https://name-name.llll-ll.com",
  DEFAULT_OWNER: "kako-jun",
  GITHUB_TOKEN: "test-pat",
  DEV_AUTH_TOKEN: "dev-token",
};

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;

const ORIGINAL_FETCH = globalThis.fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-ratelimit-remaining": "4999",
      "x-ratelimit-limit": "5000",
    },
  });
}

function entry(path: string, sha: string, size = 100, type = "file") {
  return {
    name: path.split("/").pop() ?? path,
    path,
    sha,
    size,
    type,
    download_url: null,
  };
}

function urlOf(input: RequestInfo | URL): string {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

function contentsPath(url: string): string {
  const pathname = new URL(url).pathname;
  const prefix = "/repos/kako-jun/ogurasia/contents";
  return decodeURIComponent(pathname.slice(prefix.length)).replace(/^\//, "");
}

beforeEach(async () => {
  const cache = (caches as unknown as { default?: Cache }).default;
  if (cache) {
    for (const ref of ["default", "develop", "main"]) {
      await cache.delete(
        new Request(
          `https://name-name-cache.local/${encodeURIComponent(`scripts:kako-jun/ogurasia:${ref}:ja`)}`,
        ),
      );
    }
  }
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  vi.restoreAllMocks();
});

const REQ = "https://name-name-api.workers.dev/api/projects/ogurasia/scripts";

describe("GET /api/projects/:name/scripts", () => {
  it("scriptsDirs の置き場所の .md だけを列挙する（script.md 先頭・README 除外・リポ直下は見ない）", async () => {
    const seen: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const p = contentsPath(urlOf(input));
      seen.push(p);
      if (p === "scripts/ja") {
        return jsonResponse([
          entry("scripts/ja/data.md", "sha-data", 567),
          entry("scripts/ja/script.md", "sha-script", 1234),
          entry("scripts/ja/README.md", "sha-readme", 100),
        ]);
      }
      throw new Error(`unexpected fetch: ${p}`);
    }) as typeof fetch;

    const res = await worker.fetch(new Request(REQ), ENV, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      scripts: Array<{ path: string; lang: string; relPath: string; title: unknown; hidden: boolean }>;
    };
    expect(body.scripts.map((s) => s.path)).toEqual(["scripts/ja/script.md", "scripts/ja/data.md"]);
    expect(body.scripts[0]).toMatchObject({ lang: "ja", relPath: "script.md", title: null, hidden: false });
    // リポ直下 ("") の listing は行わない（旧経路の削除）
    expect(seen).toEqual(["scripts/ja"]);
  });

  it("ファイル名が data.md の脚本だけ hidden（名前規則）。frontmatter は読まない", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse([
        entry("scripts/ja/script.md", "a"),
        entry("scripts/ja/data.md", "b"),
        entry("scripts/ja/Data.MD", "c"),
        entry("scripts/ja/metadata.md", "d"),
      ]),
    ) as typeof fetch;
    const res = await worker.fetch(new Request(REQ), ENV, ctx);
    const body = (await res.json()) as { scripts: Array<{ relPath: string; hidden: boolean }> };
    const hidden = Object.fromEntries(body.scripts.map((s) => [s.relPath, s.hidden]));
    expect(hidden).toEqual({
      "script.md": false,
      "data.md": true,
      "Data.MD": true,
      "metadata.md": false,
    });
  });

  it("returns 404 for an unknown project", async () => {
    const res = await worker.fetch(
      new Request("https://name-name-api.workers.dev/api/projects/no-such-project/scripts"),
      ENV,
      ctx,
    );
    expect(res.status).toBe(404);
  });

  it("returns 404 for an external_url project (no scripts declared)", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const res = await worker.fetch(
      new Request("https://name-name-api.workers.dev/api/projects/amanuma/scripts"),
      ENV,
      ctx,
    );
    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 405 for non-GET methods", async () => {
    const res = await worker.fetch(new Request(REQ, { method: "POST" }), ENV, ctx);
    expect(res.status).toBe(405);
  });

  it("returns an empty array when the scripts dir has no .md files", async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse([])) as typeof fetch;
    const res = await worker.fetch(new Request(REQ), ENV, ctx);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { scripts: unknown[] }).scripts).toEqual([]);
  });

  it("filters out .md files larger than 64KB; accepts exactly 64KB (review S3)", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse([
        entry("scripts/ja/ok.md", "a", 64 * 1024),
        entry("scripts/ja/ng.md", "b", 64 * 1024 + 1),
      ]),
    ) as typeof fetch;
    const res = await worker.fetch(new Request(REQ), ENV, ctx);
    const body = (await res.json()) as { scripts: Array<{ path: string }> };
    expect(body.scripts.map((s) => s.path)).toEqual(["scripts/ja/ok.md"]);
  });

  it("invalidates scripts listing cache when PUT contents touches a .md (review M2)", async () => {
    let listingCalls = 0;
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "PUT") {
        return jsonResponse({ content: { path: "foo.md", sha: "new" }, commit: { sha: "c" } });
      }
      listingCalls++;
      return jsonResponse([entry("scripts/ja/script.md", "s", 50)]);
    }) as typeof fetch;

    await worker.fetch(new Request(REQ), ENV, ctx);
    const first = listingCalls;
    expect(first).toBeGreaterThanOrEqual(1);
    // キャッシュ HIT なら増えない
    await worker.fetch(new Request(REQ), ENV, ctx);
    expect(listingCalls).toBe(first);

    const put = await worker.fetch(
      new Request("https://name-name-api.workers.dev/api/projects/ogurasia/contents/scripts/ja/foo.md", {
        method: "PUT",
        headers: { authorization: "Bearer dev-token", "content-type": "application/json" },
        body: JSON.stringify({ content: "x", branch: "develop" }),
      }),
      ENV,
      ctx,
    );
    expect(put.status).toBe(200);

    await worker.fetch(new Request(REQ), ENV, ctx);
    expect(listingCalls).toBeGreaterThan(first);
  });

  it("propagates GitHub error status on listing failure", async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse({ message: "not found" }, 404)) as typeof fetch;
    const res = await worker.fetch(new Request(REQ), ENV, ctx);
    expect(res.status).toBe(404);
  });
});
