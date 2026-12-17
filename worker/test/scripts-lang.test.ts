// Issue #1247: 言語ごとの脚本置き場所（scriptsDirs）・?lang= 選択・fallbackLang 代替。
// theo-hayami は ja=content/scripts/ja・en=content/scripts/en を宣言している。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { MAX_SCRIPT_FILES, scriptsCacheKey } from "../src/scripts";
import { PROJECTS } from "../src/projects";
import type { Env } from "../src/types";

const ENV: Env = {
  ALLOWED_ORIGIN: "https://name-name.llll-ll.com",
  DEFAULT_OWNER: "kako-jun",
  GITHUB_TOKEN: "test-pat",
  DEV_AUTH_TOKEN: "dev-token",
};
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
const ORIGINAL_FETCH = globalThis.fetch;
const BASE = "https://name-name-api.workers.dev/api/projects/theo-hayami/scripts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function entry(path: string, sha: string, size = 100, type = "file") {
  return { name: path.split("/").pop() ?? path, path, sha, size, type, download_url: null };
}

/** ディレクトリ path → entries の簡易リポ。無い path は 404。 */
function fakeRepo(tree: Record<string, unknown[]>) {
  const calls: string[] = [];
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const p = decodeURIComponent(new URL(url).pathname.replace("/repos/kako-jun/theo-hayami/contents", "")).replace(
      /^\//,
      "",
    );
    calls.push(p);
    return p in tree ? jsonResponse(tree[p]) : jsonResponse({ message: "Not Found" }, 404);
  });
  globalThis.fetch = mock as unknown as typeof fetch;
  return { calls, mock };
}

const JA_EN_TREE = () => ({
  "content/scripts/ja": [
    entry("content/scripts/ja/script.md", "ja-script"),
    entry("content/scripts/ja/main", "d", 0, "dir"),
  ],
  "content/scripts/ja/main": [
    entry("content/scripts/ja/main/01.md", "ja-01"),
    entry("content/scripts/ja/main/02.md", "ja-02"),
  ],
  "content/scripts/en": [
    entry("content/scripts/en/script.md", "en-script"),
    entry("content/scripts/en/main", "d", 0, "dir"),
  ],
  "content/scripts/en/main": [entry("content/scripts/en/main/01.md", "en-01")],
});

async function list(query = "") {
  const res = await worker.fetch(new Request(`${BASE}${query}`), ENV, ctx);
  const body = (await res.json()) as {
    scripts: Array<{ path: string; lang: string; relPath: string }>;
    error?: string;
  };
  return { res, body };
}

async function purge() {
  const cache = (caches as unknown as { default?: Cache }).default;
  if (!cache) return;
  for (const ref of [null, "main", "develop"]) {
    for (const lang of ["ja", "en", "fr"]) {
      await cache.delete(
        new Request(
          `https://name-name-cache.local/${encodeURIComponent(scriptsCacheKey("kako-jun", "theo-hayami", ref, lang))}`,
        ),
      );
    }
  }
}

beforeEach(purge);
afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  vi.restoreAllMocks();
});

describe("scripts listing: ?lang= と fallbackLang (#1247)", () => {
  it("lang 未指定は fallbackLang(ja) の置き場所だけを読む（en は読まない）", async () => {
    const { calls } = fakeRepo(JA_EN_TREE());
    const { res, body } = await list();
    expect(res.status).toBe(200);
    expect(body.scripts.map((s) => s.path)).toEqual([
      "content/scripts/ja/script.md",
      "content/scripts/ja/main/01.md",
      "content/scripts/ja/main/02.md",
    ]);
    expect(body.scripts.every((s) => s.lang === "ja")).toBe(true);
    expect(calls.some((c) => c.includes("/en"))).toBe(false);
  });

  it("?lang=en は en を優先し、訳が無い相対パスは ja で代替する（lang は実言語）", async () => {
    fakeRepo(JA_EN_TREE());
    const { body } = await list("?lang=en");
    expect(body.scripts.map((s) => [s.relPath, s.lang, s.path])).toEqual([
      ["script.md", "en", "content/scripts/en/script.md"],
      ["main/01.md", "en", "content/scripts/en/main/01.md"],
      ["main/02.md", "ja", "content/scripts/ja/main/02.md"],
    ]);
  });

  it("同じ相対パスは重複させない（シーン ID 二重定義を避ける）", async () => {
    fakeRepo(JA_EN_TREE());
    const { body } = await list("?lang=en");
    const rels = body.scripts.map((s) => s.relPath);
    expect(new Set(rels).size).toBe(rels.length);
  });

  it("宣言に無い言語は fallbackLang として扱う", async () => {
    fakeRepo(JA_EN_TREE());
    const { body } = await list("?lang=fr");
    expect(body.scripts.every((s) => s.lang === "ja")).toBe(true);
    expect(body.scripts).toHaveLength(3);
  });

  it("要求言語の置き場所がまだ無い(404)なら全て fallbackLang で返す", async () => {
    const tree = JA_EN_TREE() as Record<string, unknown[]>;
    delete tree["content/scripts/en"];
    delete tree["content/scripts/en/main"];
    fakeRepo(tree);
    const { res, body } = await list("?lang=en");
    expect(res.status).toBe(200);
    expect(body.scripts.every((s) => s.lang === "ja")).toBe(true);
    expect(body.scripts).toHaveLength(3);
  });

  it("fallbackLang の置き場所が取れなければエラーを伝播する", async () => {
    fakeRepo({});
    const { res } = await list("?lang=en");
    expect(res.status).toBe(404);
  });

  it("上限 500 は言語ごと（ja 500 + en 500 で最大 1000、各言語の超過分は切る）", async () => {
    const many = (lang: string, n: number) =>
      Array.from({ length: n }, (_, i) => entry(`content/scripts/${lang}/main/s${i}.md`, `${lang}-${i}`));
    fakeRepo({
      "content/scripts/ja": [entry("content/scripts/ja/main", "d", 0, "dir")],
      "content/scripts/ja/main": many("ja", 520),
      "content/scripts/en": [entry("content/scripts/en/main", "d", 0, "dir")],
      "content/scripts/en/main": many("en", 520),
    });
    const { body } = await list("?lang=en");
    expect(MAX_SCRIPT_FILES).toBe(500);
    // 同じ相対パス s0..s499 は en が勝つ。ja の s500 以降は上限で切られ、en 側も 500 まで
    expect(body.scripts).toHaveLength(500);
    expect(body.scripts.every((s) => s.lang === "en")).toBe(true);
  });

  it("キャッシュは言語ごとに分かれる（ja の結果を en に返さない）", async () => {
    const { mock } = fakeRepo(JA_EN_TREE());
    await list();
    const afterJa = mock.mock.calls.length;
    const { body } = await list("?lang=en");
    expect(mock.mock.calls.length).toBeGreaterThan(afterJa);
    expect(body.scripts.some((s) => s.lang === "en")).toBe(true);
    // 同じ言語の再取得は HIT で fetch しない
    const before = mock.mock.calls.length;
    await list("?lang=en");
    expect(mock.mock.calls.length).toBe(before);
  });

  it("scriptsCacheKey は言語を含む", () => {
    expect(scriptsCacheKey("o", "r", "main", "en")).not.toBe(scriptsCacheKey("o", "r", "main", "ja"));
    expect(scriptsCacheKey("o", "r", null, "ja")).toBe("scripts:o/r:default:ja");
  });

  it("PUT contents(.md) は宣言された全言語の listing キャッシュを無効化する", async () => {
    const { mock } = fakeRepo(JA_EN_TREE());
    await list("?lang=en");
    await list();
    const warm = mock.mock.calls.length;
    await list("?lang=en");
    await list();
    expect(mock.mock.calls.length).toBe(warm); // HIT

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "PUT") {
        return jsonResponse({ content: { path: "x", sha: "n" }, commit: { sha: "c" } });
      }
      return (mock as unknown as typeof fetch)(input, init);
    }) as typeof fetch;
    const put = await worker.fetch(
      new Request(
        "https://name-name-api.workers.dev/api/projects/theo-hayami/contents/content/scripts/en/main/01.md",
        {
          method: "PUT",
          headers: { authorization: "Bearer dev-token", "content-type": "application/json" },
          body: JSON.stringify({ content: "x", sha: "old" }),
        },
      ),
      ENV,
      ctx,
    );
    expect(put.status).toBe(200);
    await list("?lang=en");
    const afterEn = mock.mock.calls.length;
    expect(afterEn).toBeGreaterThan(warm);
    await list();
    expect(mock.mock.calls.length).toBeGreaterThan(afterEn); // ja も無効化されていた
  });
});

describe("未訳脚本の保存: 選択言語に新規作成 (#1247)", () => {
  it("en の新規ファイルを sha なしで PUT → 全言語の listing が更新され、en 一覧に新ファイルが出る（ja は書かれない）", async () => {
    const tree = JA_EN_TREE() as Record<string, unknown[]>;
    const puts: string[] = [];
    const repo = fakeRepo(tree);
    const inner = repo.mock as unknown as typeof fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "PUT") {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        puts.push(decodeURIComponent(new URL(url).pathname));
        // 新規作成として en/main に 02.md が増える
        tree["content/scripts/en/main"] = [
          ...(tree["content/scripts/en/main"] as unknown[]),
          entry("content/scripts/en/main/02.md", "en-02"),
        ];
        return jsonResponse({ content: { path: "content/scripts/en/main/02.md", sha: "en-02" }, commit: { sha: "c" } });
      }
      return inner(input, init);
    }) as typeof fetch;

    const before = await list("?lang=en");
    expect(before.body.scripts.find((s) => s.relPath === "main/02.md")?.lang).toBe("ja");
    await list(); // ja の listing もキャッシュしておく

    const put = await worker.fetch(
      new Request(
        "https://name-name-api.workers.dev/api/projects/theo-hayami/contents/content/scripts/en/main/02.md",
        {
          method: "PUT",
          headers: { authorization: "Bearer dev-token", "content-type": "application/json" },
          body: JSON.stringify({ content: "x" }), // sha なし = 新規作成
        },
      ),
      ENV,
      ctx,
    );
    expect(put.status).toBe(200);
    expect(puts).toEqual(["/repos/kako-jun/theo-hayami/contents/content/scripts/en/main/02.md"]);

    const after = await list("?lang=en");
    expect(after.body.scripts.find((s) => s.relPath === "main/02.md")).toMatchObject({
      lang: "en",
      path: "content/scripts/en/main/02.md",
    });
    // ja 側の listing は変わらない（ja のファイルは書かれていない）
    const ja = await list();
    expect(ja.body.scripts.every((s) => s.lang === "ja")).toBe(true);
  });
});

describe("PROJECTS の宣言 (#1247)", () => {
  const withScripts = PROJECTS.filter((p) => !p.external_url);

  it("脚本を持つ全プロジェクトが scriptsDirs と fallbackLang を宣言し、fallbackLang は scriptsDirs のキー", () => {
    expect(withScripts.length).toBeGreaterThan(0);
    for (const p of withScripts) {
      expect(p.scriptsDirs, p.name).toBeTruthy();
      expect(p.fallbackLang, p.name).toBeTruthy();
      expect(Object.keys(p.scriptsDirs ?? {}), p.name).toContain(p.fallbackLang);
    }
  });

  it("10 プロジェクトの置き場所の宣言値を固定する（各リポの移動先と一致させる）", () => {
    const declared = Object.fromEntries(
      withScripts.map((p) => [p.name, { dirs: p.scriptsDirs, fallback: p.fallbackLang }]),
    );
    expect(declared).toEqual({
      "sit-by-me": { dirs: { ja: "play/ja" }, fallback: "ja" },
      ogurasia: { dirs: { ja: "scripts/ja" }, fallback: "ja" },
      attama: { dirs: { ja: "scripts/ja" }, fallback: "ja" },
      "skirts-colour": { dirs: { ja: "content/scripts/ja" }, fallback: "ja" },
      "friday-1930": { dirs: { ja: "scripts/ja" }, fallback: "ja" },
      gymnasia: { dirs: { ja: "docs/scripts/drafts/ja" }, fallback: "ja" },
      "llll-ll-media": { dirs: { ja: "scripts/ja" }, fallback: "ja" },
      "theo-hayami": { dirs: { ja: "content/scripts/ja", en: "content/scripts/en" }, fallback: "ja" },
      dessama: { dirs: { ja: "content/scripts/ja" }, fallback: "ja" },
      treppenwitz: { dirs: { ja: "scripts/ja" }, fallback: "ja" },
    });
  });

  it("旧 scriptsDir は残っていない・external_url は脚本を宣言しない", () => {
    for (const p of PROJECTS) {
      expect("scriptsDir" in p, p.name).toBe(false);
      if (p.external_url) expect(p.scriptsDirs, p.name).toBeUndefined();
    }
  });
});
