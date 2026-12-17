// /api/projects/:name/scripts ハンドラ (#237 / #284 / #314 / #1247)
//
// プロジェクトリポの脚本 `.md` を列挙して返す。エディタの「ファイルタブ」UI と
// `/play` の再生対象一覧の元データ。
//
// 列挙対象（#1247 多言語化）:
//   - プロジェクトは `scriptsDirs: { <lang>: <リポ相対パス> }` と `fallbackLang` を必須で宣言する。
//     全言語が対等で、日本語だけ特別な置き場所は無い。リポ直下 .md の列挙経路は無い。
//   - 各言語の置き場所について「その直下 + その直下のサブディレクトリ 1 段」の .md を列挙する
//     （例 content/scripts/ja/main/*.md）。上限 MAX_SCRIPT_FILES は言語ごとに数える。
//   - `?lang=<lang>` で言語を選ぶ。未指定・宣言に無い言語は `fallbackLang` として扱う。
//   - 選んだ言語に無い相対パス（置き場所からの相対）のファイルは、fallbackLang の同じ相対パスで
//     代替する。シーン ID は言語間で同一なので、同じ相対パスは 1 本にマージする（選んだ言語が勝つ）。
//     各 ScriptInfo の `lang` が実際に読む言語、`relPath` が置き場所からの相対パス。
//
// 戦略:
//   - Contents API の directory listing だけを使い、本文 peek はしない。Git Trees API の
//     recursive tree はリポ全体が大きいと GitHub が 503 HTML を返すことがあるため使わない。
//     theo-hayami のような 300 本級でも listing だけで済ませる（`title=null`。`hidden` はファイル名 `data.md` の名前規則）。
//   - 選んだ言語の置き場所がまだ無い（404）ときは、その言語は空として fallbackLang だけ返す。
//   - listing は worker の Cache API で 10s キャッシュする（既存方針 #118）。キーに言語を含める。
//     保存時の無効化は contents.ts が全宣言言語分を消す。

import type { Endpoints } from "@octokit/types";
import { cacheGet, cachePut } from "./cache";
import { logRateLimit, normalizeError } from "./github";
import { findProject, splitRepo } from "./projects";
import type { Env, Project } from "./types";

type ContentsGetResponseData =
  Endpoints["GET /repos/{owner}/{repo}/contents/{path}"]["response"]["data"];
export interface ScriptInfo {
  path: string;
  sha: string;
  size: number;
  /** 脚本の題（現状 listing のみで本文を読まないため常に null。クライアントは path を流用する） */
  title: string | null;
  /** 再生対象に混ぜない脚本（マスター定義置き場）。ファイル名が `data.md` のものを true にする（名前規則。#1247） */
  hidden: boolean;
  /** この脚本の実際の言語（要求言語に訳が無く fallbackLang で代替したものは fallbackLang） */
  lang: string;
  /** 言語ごとの置き場所からの相対パス（言語間で同じ脚本は同じ値。例 `main/01-a.md`） */
  relPath: string;
}

// theo-hayami は 260 本超の短いセルを脚本置き場所に持つ。50 件で切ると
// メニューのジャンプ先 scene が jumpSceneIndex に入らず、選択後に空表示になる。
// 暴走防止は残すが、実運用の全セルを列挙できる余裕を持たせる。
// 言語ごとに数える（#1247）。
export const MAX_SCRIPT_FILES = 500;

interface ScriptsListResponse {
  scripts: ScriptInfo[];
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

/** scripts listing 用の Cache API キー（contents/assets と衝突しない prefix）。
 *  PUT contents で `.md` を書いた直後に scripts listing が古いまま残らないよう、
 *  contents.ts から `cacheDelete(scriptsCacheKey(...))` で呼ばれる（#237 review M2）。 */
export function scriptsCacheKey(
  owner: string,
  repo: string,
  ref: string | null,
  lang: string,
): string {
  return `scripts:${owner}/${repo}:${ref ?? "default"}:${lang}`;
}

/** `?lang=` の値を、プロジェクトが宣言した言語に解決する。未指定・未宣言は fallbackLang。 */
export function resolveScriptLang(
  project: Project,
  requested: string | null,
): string | null {
  const dirs = project.scriptsDirs;
  const fallback = project.fallbackLang;
  if (!dirs || !fallback || !(fallback in dirs)) return null;
  if (requested && Object.prototype.hasOwnProperty.call(dirs, requested)) {
    return requested;
  }
  return fallback;
}

/** ディレクトリ listing 1 件分の最小型（必要フィールドだけ） */
interface DirEntry {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: string;
}

/**
 * 指定ディレクトリ（リポ相対 path。`""` はリポ直下）を Contents API で listing する。
 * directory でないファイル単体 path だった場合・listing 失敗時は null を返す
 * （呼び出し側でスキップ）。
 */
async function listDirectory(
  env: Env,
  owner: string,
  repo: string,
  path: string,
  ref: string | null,
  logLabel: string,
): Promise<DirEntry[] | null> {
  try {
    const baseUrl = env.GITHUB_API_BASE ?? "https://api.github.com";
    const encodedPath = path
      .split("/")
      .filter((part) => part.length > 0)
      .map(encodeURIComponent)
      .join("/");
    const res = await fetch(
      `${baseUrl.replace(/\/$/, "")}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`,
      {
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": "name-name-api/0.1.0",
          ...(env.GITHUB_TOKEN
            ? { authorization: `Bearer ${env.GITHUB_TOKEN}` }
            : {}),
        },
      },
    );
    const responseHeaders = Object.fromEntries(res.headers.entries());
    logRateLimit(logLabel, responseHeaders);
    const data = (await res.json()) as
      | ContentsGetResponseData
      | { message?: string };
    if (!res.ok) {
      throw {
        status: res.status,
        message:
          "message" in data && data.message ? data.message : "GitHub API error",
        response: { headers: responseHeaders },
      };
    }
    if (!Array.isArray(data)) return null;
    return data as unknown as DirEntry[];
  } catch (err) {
    const ne = normalizeError(err);
    logRateLimit(`${logLabel}.err`, ne.responseHeaders);
    // 正規化したエラーを throw する。起点ディレクトリ listing の失敗は致命として
    // 呼び出し側へ伝播し、scriptsDir 配下のサブディレクトリ listing の失敗は
    // 呼び出し側が try/catch で握り潰してスキップする。
    throw ne;
  }
}

/**
 * 旧実装は frontmatter の `hidden: true` を本文 peek で読んでいたが、peek 経路ごと削除した（#1247）。
 * 代わりの名前規則: ファイル名が `data.md` の脚本は hidden（マスター定義置き場。`## data:` ブロックを持ち、
 * 再生順・遅延ロード候補に混ぜない）。フィールド作品の設定読み込み（`loadAllDocs`）と RPG のマスター統合は
 * hidden も含む全 .md を読むので影響しない。
 */
function isDataScript(fileName: string): boolean {
  return fileName.toLowerCase() === "data.md";
}

/**
 * 1 言語分の置き場所（直下 + サブディレクトリ 1 段）を列挙する。
 * 返す path はリポ相対、relPath は置き場所からの相対。上限は言語ごと。
 */
async function listLangScripts(
  env: Env,
  owner: string,
  repo: string,
  baseDirRaw: string,
  lang: string,
  ref: string | null,
): Promise<ScriptInfo[]> {
  const baseDir = baseDirRaw.replace(/^\/+|\/+$/g, "");
  const baseListing = await listDirectory(
    env,
    owner,
    repo,
    baseDir,
    ref,
    "scripts.list.root",
  );
  if (baseListing === null) return [];

  const pickMdFiles = (entries: DirEntry[]): DirEntry[] =>
    entries.filter(
      (entry) =>
        entry.type === "file" &&
        entry.name.toLowerCase().endsWith(".md") &&
        entry.name.toLowerCase() !== "readme.md" &&
        // 64KB 上限: ノベルゲーム原稿として現実的な上限。
        entry.size <= 64 * 1024,
    );

  let candidates = pickMdFiles(baseListing);
  const subDirs = baseListing
    .filter((entry) => entry.type === "dir")
    // サブディレクトリ数上限（暴走防止）
    .slice(0, 50);

  for (const dir of subDirs) {
    try {
      const subListing = await listDirectory(
        env,
        owner,
        repo,
        dir.path,
        ref,
        "scripts.list.sub",
      );
      if (subListing) candidates = candidates.concat(pickMdFiles(subListing));
    } catch {
      // サブディレクトリ listing の失敗は listing 全体を落とさずスキップ
      continue;
    }
  }

  // ファイル数上限: 落としたファイルの scene へ選択ジャンプすると再生不能になるため、
  // 実運用の全セルを収めつつ暴走だけ止める値にする。言語ごとに数える。
  const prefix = baseDir.length > 0 ? `${baseDir}/` : "";
  return candidates.slice(0, MAX_SCRIPT_FILES).map((entry) => ({
    path: entry.path,
    sha: entry.sha,
    size: entry.size,
    title: null,
    hidden: isDataScript(entry.name),
    lang,
    relPath: entry.path.startsWith(prefix)
      ? entry.path.slice(prefix.length)
      : entry.path,
  }));
}

function compareScriptInfo(a: ScriptInfo, b: ScriptInfo): number {
  const isScript = (p: string) => p === "script.md" || p.endsWith("/script.md");
  if (isScript(a.relPath) && !isScript(b.relPath)) return -1;
  if (isScript(b.relPath) && !isScript(a.relPath)) return 1;
  return a.relPath.localeCompare(b.relPath);
}

export async function handleListScripts(
  request: Request,
  env: Env,
  projectName: string,
): Promise<Response> {
  const project = findProject(projectName);
  if (!project)
    return jsonResponse({ error: `unknown project: ${projectName}` }, 404);

  const lang = resolveScriptLang(
    project,
    new URL(request.url).searchParams.get("lang"),
  );
  if (lang === null || !project.scriptsDirs || !project.fallbackLang) {
    // 脚本置き場所を宣言していない（external_url の外部アプリ等）
    return jsonResponse({ error: `project has no scripts: ${projectName}` }, 404);
  }

  const url = new URL(request.url);
  const ref = url.searchParams.get("ref");
  const { owner, repo } = splitRepo(project);

  const cacheKey = scriptsCacheKey(owner, repo, ref, lang);
  const hit = await cacheGet(cacheKey);
  if (hit) {
    const cloned = new Response(hit.body, hit);
    cloned.headers.set("x-cache", "HIT");
    return cloned;
  }

  try {
    // 代替先（fallbackLang）の列挙は必須。失敗はそのまま致命として返す。
    const fallbackScripts = await listLangScripts(
      env,
      owner,
      repo,
      project.scriptsDirs[project.fallbackLang],
      project.fallbackLang,
      ref,
    );

    let preferred: ScriptInfo[] = [];
    if (lang !== project.fallbackLang) {
      try {
        preferred = await listLangScripts(
          env,
          owner,
          repo,
          project.scriptsDirs[lang],
          lang,
          ref,
        );
      } catch (err) {
        // その言語の置き場所がまだ無い（404）なら訳ゼロとして扱う。それ以外は致命。
        if (normalizeError(err).status !== 404) throw err;
      }
    }

    // 同じ相対パスは選んだ言語が勝ち、無いものは fallbackLang で埋める。
    const byRel = new Map<string, ScriptInfo>();
    for (const s of fallbackScripts) byRel.set(s.relPath, s);
    for (const s of preferred) byRel.set(s.relPath, s);
    const scripts = [...byRel.values()].sort(compareScriptInfo);

    const body: ScriptsListResponse = { scripts };
    const response = jsonResponse(body, 200, { "x-cache": "MISS" });
    await cachePut(cacheKey, response);
    return response;
  } catch (err) {
    const ne = normalizeError(err);
    return jsonResponse({ error: ne.message }, ne.status);
  }
}
