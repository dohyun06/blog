import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import matter from "gray-matter"
import yaml from "js-yaml"
import remarkParse from "remark-parse"
import { unified } from "unified"
import { EXIT, visit } from "unist-util-visit"

const EXCLUDED_DIRS = new Set(["Templates", "Excalidraw"])
const ATTACHMENT_DIR = "Assets"
// rewriting only: fenced blocks and inline code spans. Publishing decisions use the Markdown parser instead.
const CODE =
  /^[ \t]*(`{3,}|~{3,}).*\n[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|$(?![\s\S]))|(`+)[^\n]*?[^`\n]\2(?!`)/gm
const DATAVIEW = /^[ \t]*(`{3,}|~{3,})[ \t]*dataview(js)?\b/i
const WIKILINK = /(!?)\[\[([^\]|#]*)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/g
const MD_LINK = /!?\[[^\]]*\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g
const TAG_CHAR = "[\\p{L}\\p{N}_\\-/]"
const INLINE_BLOG_TAG = new RegExp(`(^|\\s)#blog(?:/${TAG_CHAR}*)?(?!${TAG_CHAR})`, "giu")
const HAS_INLINE_BLOG_TAG = new RegExp(INLINE_BLOG_TAG.source, "iu")

const markdown = unified().use(remarkParse)

const isBlogTag = (t) =>
  /^#?blog(\/|$)/i.test(
    String(t)
      .trim()
      .replace(/^["']|["']$/g, ""),
  )
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n?/g, "\n")
const noteKey = (f) => (f.endsWith(".md") ? f.slice(0, -3) : f)

function mapCode(text, onText, onCode) {
  let out = ""
  let last = 0
  for (const m of text.matchAll(CODE)) {
    out += onText(text.slice(last, m.index)) + onCode(m[0])
    last = m.index + m[0].length
  }
  return out + onText(text.slice(last))
}

function splitFrontmatter(text) {
  const fm = text.match(/^---\n[\s\S]*?\n---(?:\n|$)/)?.[0] ?? ""
  return [fm, text.slice(fm.length)]
}

// Quartz reads frontmatter with JSON_SCHEMA (transformers/frontmatter.ts), so dates and octal-looking values stay strings
function frontmatterData(fm, schema = yaml.JSON_SCHEMA) {
  try {
    return matter(fm, { engines: { yaml: (s) => yaml.load(s, { schema }) ?? {} } }).data
  } catch {
    return {}
  }
}

// mirrors slugifyFilePath in quartz/util/path.ts for an extensionless path
const quartzSlug = (p) =>
  p
    .split("/")
    .map((s) =>
      s
        .replace(/\s/g, "-")
        .replace(/&/g, "-and-")
        .replace(/%/g, "-percent")
        .replace(/\?/g, "")
        .replace(/#/g, ""),
    )
    .join("/")
    .replace(/\/$/, "")
    .replace(/(^|\/)_index$/, "$1index")

export function isBlog(text) {
  const [fm, body] = splitFrontmatter(text)
  const data = frontmatterData(fm)
  if (blogOn(data)) return true
  if ([data.tags ?? []].flat().some(isBlogTag)) return true
  // text nodes only, so tags inside any code (fenced, indented, inline, nested in quotes or lists) never count
  let found = false
  visit(markdown.parse(body), "text", (node) => {
    if (HAS_INLINE_BLOG_TAG.test(node.value)) return ((found = true), EXIT)
  })
  return found
}

// removes blog entries from the tags property only, leaving other YAML untouched
function stripFrontmatterTags(fm) {
  return fm
    .replace(
      /^(tags?:[ \t]*\n)((?:[ \t]*-.*\n)*)/m,
      (_, head, items) =>
        head +
        items
          .split("\n")
          .filter((l) => !isBlogTag(l.replace(/^[ \t]*-/, "")))
          .join("\n"),
    )
    .replace(
      /^(tags?:[ \t]*\[)(.*)\]/m,
      (_, head, items) =>
        head +
        items
          .split(",")
          .filter((t) => !isBlogTag(t))
          .join(",")
          .trim() +
        "]",
    )
    .replace(/^(tags?:)[ \t]+\S.*$/m, (line, head) =>
      isBlogTag(line.slice(head.length)) ? head : line,
    )
}

export function listFiles(root, dir = "") {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.posix.join(dir, e.name)
    if (e.name.startsWith(".")) return []
    if (e.isDirectory()) return dir === "" && EXCLUDED_DIRS.has(e.name) ? [] : listFiles(root, rel)
    return [rel]
  })
}

// Obsidian-style lookup: relative or exact path first, then path suffix or basename (attachments folder wins ties).
export function makeResolver(files) {
  return (target, noteDir = "") => {
    let t = target.trim().replace(/\.md$/, "")
    if (t.startsWith("./") || t.startsWith("../")) t = path.posix.join(noteDir, t)
    const exact = files.find((f) => noteKey(f) === t)
    if (exact) return exact
    const hits = files.filter((f) => noteKey(f).endsWith("/" + t))
    return (
      hits.find((f) => f.startsWith(ATTACHMENT_DIR + "/")) ??
      hits.sort((a, b) => a.length - b.length)[0]
    )
  }
}

function safeDecode(s) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export function transform(text, { resolve, published, exists, noteDir, flat = (f) => f }) {
  const assets = new Set()
  const [fm, body] = splitFrontmatter(text)

  const rewrite = (part) =>
    part
      .replace(WIKILINK, (all, bang, target, heading = "", alias) => {
        if (!target) return all
        const file = resolve(target, noteDir)
        const isAsset = file && !file.endsWith(".md")
        if (isAsset) assets.add(file)
        if (!isAsset && !(file && published.has(file)))
          return bang ? "" : (alias ?? path.posix.basename(target.trim()))
        // full output path, because Quartz cannot resolve Obsidian's partial paths
        const label = alias ?? (bang ? undefined : path.posix.basename(target.trim()))
        return `${bang}[[${noteKey(isAsset ? file : flat(file))}${heading}${label === undefined ? "" : "|" + label}]]`
      })
      .replace(MD_LINK, (all, src) => {
        if (/^[a-z]+:/i.test(src)) return all
        const decoded = safeDecode(src)
        const file = [path.posix.join(noteDir, decoded), decoded].find((f) => exists.has(f))
        if (!file || (file.endsWith(".md") && !published.has(file))) return all
        if (!file.endsWith(".md")) assets.add(file)
        // posts move to the root, so relative links are rewritten from there
        const to = file.endsWith(".md") ? flat(file) : file
        return all.replace(src, to.split("/").map(encodeURIComponent).join("/"))
      })
      .replace(INLINE_BLOG_TAG, "$1")

  const out = mapCode(body, rewrite, (c) => (DATAVIEW.test(c) ? "" : c))
  return { text: stripFrontmatterTags(fm) + out, assets }
}

const dropKey = (fm, key) =>
  fm.replace(new RegExp(`^${key}:.*\n(?:[ \t]*- .*\n|[ \t]+.*\n|\n(?=[ \t]))*`, "m"), "")
const TAG = String.raw`#[\p{L}\p{N}_/-]+`
// a closing "# Tags" section whose lines hold nothing but tags, the vault's convention for a note's own tags
const TAGS_SECTION = new RegExp(
  String.raw`\n\s*?(?:^(?:\*{3,}|-{3,}|_{3,})[ \t]*\n\s*?)?^#{1,6}[ \t]+tags[ \t]*(?:\n[ \t]*(?:${TAG}(?:[ \t]+${TAG})*)?[ \t]*)*\s*(?![\s\S])`,
  "imu",
)

const blogOn = (data) => "blog" in data && data.blog !== false

// The `blog` property is the post's blog tags; the note's own tags (property, "# Tags" section, inline) stay in the vault.
// Notes without the property keep their tags as before.
export function applyBlogTags(text) {
  const [fm, body] = splitFrontmatter(text)
  const data = frontmatterData(fm)
  if (!fm || !blogOn(data)) return text
  const tags = [data.blog ?? []]
    .flat()
    .filter((t) => typeof t === "string" || typeof t === "number")
    .map((t) => String(t).trim().replace(/^#/, ""))
    .filter(Boolean)
  // `blog` stays in the output: Quartz's tag parser skips inline tags in posts that have it (ofm.ts)
  const kept = ["tags", "tag"].reduce(dropKey, fm)
  return (
    kept.replace(/^---\n/, `---\ntags: ${JSON.stringify(tags)}\n`) +
    body.replace(TAGS_SECTION, "\n")
  )
}

// file creation time is lost in a git clone, so fall back to the first and last commit touching the note
function gitDates(vault, rel) {
  try {
    const log = execFileSync("git", ["-C", vault, "log", "--follow", "--format=%aI", "--", rel], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
    const dates = log.trim().split("\n").filter(Boolean)
    return { created: dates.at(-1), modified: dates[0] }
  } catch {
    return {}
  }
}

export function addDates(text, { created, modified }) {
  const [fm, body] = splitFrontmatter(text)
  const data = frontmatterData(fm)
  const has = (keys) => keys.some((k) => k in data)
  const lines = [
    created && !has(["created", "date"]) && `created: ${created}`,
    modified &&
      !has(["modified", "lastmod", "updated", "last-modified"]) &&
      `modified: ${modified}`,
  ].filter(Boolean)
  if (lines.length === 0) return text
  return fm
    ? fm.replace(/^---\n/, `---\n${lines.join("\n")}\n`) + body
    : `---\n${lines.join("\n")}\n---\n${body}`
}

// JSON values are valid YAML, so any string survives Quartz's parser
function setKey(text, key, value) {
  const [fm, body] = splitFrontmatter(text)
  const line = `${key}: ${JSON.stringify(value)}`
  const kept = dropKey(fm, key)
  return kept ? kept.replace(/^---\n/, `---\n${line}\n`) + body : `---\n${line}\n---\n${body}`
}

// keeps old URLs working as redirects; a note's own aliases win unless `merge` keeps both
export function addAlias(text, aliases, merge = false) {
  const [fm, body] = splitFrontmatter(text)
  const data = frontmatterData(fm)
  if (!merge && ("aliases" in data || "alias" in data)) return text
  // same coercion as Quartz's coerceToArray: a plain string is a comma-separated list
  const raw = data.aliases ?? data.alias ?? []
  const own = (
    Array.isArray(raw)
      ? raw
      : String(raw)
          .split(",")
          .map((a) => a.trim())
  )
    .filter((a) => typeof a === "string" || typeof a === "number")
    .map(String)
  return setKey(dropKey(fm, "alias") + body, "aliases", [...new Set([...own, ...aliases])])
}

// Quartz titles a page by its file name, so a slugged post keeps the note's name as its title
function addTitle(text, title) {
  const t = frontmatterData(splitFrontmatter(text)[0]).title
  return t != null && String(t) !== "" ? text : setKey(text, "title", title)
}

function slugOf(text, note) {
  // FAILSAFE keeps the slug exactly as typed: 0123, 1e3 and 2024-12-19 stay strings
  const data = frontmatterData(splitFrontmatter(text)[0], yaml.FAILSAFE_SCHEMA)
  if (!("slug" in data)) return undefined
  const slug = typeof data.slug === "string" ? data.slug : ""
  if (!/^[a-z0-9-]+$/.test(slug))
    throw new Error(`invalid slug in ${note}: use lowercase letters, digits and hyphens`)
  return slug
}

// the home page lists posts itself (quartz/components/PostList.tsx), so the index only carries its title and description
const INDEX_PAGE = "---\ntitle: Dohyun Kim — Blog\ndescription: Dohyun Kim's blog.\n---\n"

export function collect(vault, out, { dryRun = false } = {}) {
  const files = listFiles(vault)
  const resolve = makeResolver(files)
  const notes = files.filter((f) => f.endsWith(".md") && isBlog(read(path.join(vault, f))))
  // an empty vault means a broken clone; zero tagged notes is a valid state that must unpublish everything
  if (!files.some((f) => f.endsWith(".md"))) throw new Error(`no notes found in ${vault}`)

  // posts are published at the root, so their URLs never show the vault's folders
  const slugs = new Map(notes.map((n) => [n, slugOf(read(path.join(vault, n)), n)]))
  if (slugs.get("index.md")) throw new Error("index.md is the home page and cannot take a slug")
  const flatNames = new Map(
    notes.map((n) => [n, slugs.get(n) ? `${slugs.get(n)}.md` : path.posix.basename(n)]),
  )
  const owner = new Map([["index", "the home page"]])
  for (const [note, name] of flatNames) {
    if (note === "index.md") continue
    const url = quartzSlug(noteKey(name))
    if (owner.has(url))
      throw new Error(`two blog posts would publish at /${url}: ${owner.get(url)}, ${note}`)
    owner.set(url, note)
  }
  const flat = (f) => flatNames.get(f) ?? f

  // generated redirects to the old URLs, skipped where a post or another note's redirect would land on the same URL
  const generated = new Map(
    notes.map((n) => {
      const keys = slugs.get(n) ? [noteKey(n), noteKey(path.posix.basename(n))] : [noteKey(n)]
      return [n, flat(n) === n ? [] : [...new Set(keys)]]
    }),
  )
  const claims = new Map()
  for (const a of [...generated.values()].flat().map(quartzSlug))
    claims.set(a, (claims.get(a) ?? 0) + 1)
  const redirects = (note) =>
    generated.get(note).filter((a) => {
      const url = quartzSlug(a)
      if (!owner.has(url) && claims.get(url) === 1) return true
      if (owner.get(url) !== note)
        console.warn(`skipping redirect /${url} for ${note}: another post or redirect uses it`)
      return false
    })

  const published = new Set(notes)
  const exists = new Set(files)
  const assets = new Set()
  const outputs = notes.map((note) => {
    const src = read(path.join(vault, note))
    const r = transform(src, {
      resolve,
      published,
      exists,
      noteDir: path.posix.dirname(note),
      flat,
    })
    r.assets.forEach((a) => assets.add(a))
    const text = addDates(applyBlogTags(r.text), gitDates(vault, note))
    if (slugs.get(note))
      return [
        note,
        addAlias(addTitle(text, noteKey(path.posix.basename(note))), redirects(note), true),
      ]
    return [note, flat(note) === note ? text : addAlias(text, redirects(note))]
  })

  if (dryRun) {
    console.log(`notes (${notes.length}):\n  ${notes.map((n) => `${n} → ${flat(n)}`).join("\n  ")}`)
    console.log(`assets (${assets.size}):\n  ${[...assets].join("\n  ")}`)
    return
  }

  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  const write = (rel, data) => {
    const dest = path.join(out, data === undefined ? rel : flat(rel))
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    data === undefined ? fs.copyFileSync(path.join(vault, rel), dest) : fs.writeFileSync(dest, data)
    const st = fs.statSync(path.join(vault, rel))
    fs.utimesSync(dest, st.atime, st.mtime)
  }
  outputs.forEach(([rel, text]) => write(rel, text))
  assets.forEach((rel) => write(rel))
  if (!published.has("index.md")) fs.writeFileSync(path.join(out, "index.md"), INDEX_PAGE)
  console.log(`collected ${notes.length} notes, ${assets.size} assets → ${out}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const vault = args.find((a) => !a.startsWith("--"))
  if (!vault) {
    console.error("usage: node scripts/collect.mjs <vault> [--dry-run]")
    process.exit(2)
  }
  collect(vault, path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "content"), {
    dryRun: args.includes("--dry-run"),
  })
}
