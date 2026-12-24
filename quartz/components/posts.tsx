import { QuartzPluginData } from "../plugins/vfile"
import { FullSlug, getAllSegmentPrefixes, resolveRelative } from "../util/path"

// Seoul metro lines 1-9 and the numeral colour that stays readable on each (DESIGN.md)
const COLORS = [
  "var(--line-1)",
  "#00a84d",
  "#ef7c1c",
  "#00a5de",
  "#996cac",
  "#cd7c2f",
  "#747f00",
  "#e6186c",
  "#bdb092",
]
const INKS = [
  "var(--line-1-ink)",
  "#111827",
  "#111827",
  "#111827",
  "#000",
  "#111827",
  "#000",
  "#000",
  "#111827",
]
const FIXED: Record<string, number> = { Develop: 1, Web: 2, DevOps: 3, Infoteam: 4 }

export type Lines = Map<string, number>

// FIXED keeps its numbers and every other tag follows alphabetically, so no two tags share a number
export function lineNumbers(allFiles: QuartzPluginData[]): Lines {
  const names = sortedPosts(allFiles).flatMap((p) =>
    (p.frontmatter?.tags ?? []).flatMap((t) => t.split("/")),
  )
  const lines: Lines = new Map(Object.entries(FIXED))
  let next = Math.max(...lines.values()) + 1
  for (const name of [...new Set(names)].sort()) if (!lines.has(name)) lines.set(name, next++)
  return lines
}

function lineOf(name: string, lines: Lines) {
  const n = lines.get(name) ?? 0
  // past line 9 the colours repeat, but the number stays unique
  const i = (n + COLORS.length - 1) % COLORS.length
  return { n, color: COLORS[i], ink: INKS[i] }
}

// "Develop/Web" shows as two badges, Develop and Web, each linking to its own tag page
export function segments(tags: string[] = [], lines: Lines) {
  const seen = new Map<string, string>()
  for (const tag of tags) {
    const parts = tag.split("/")
    parts.forEach((name, i) => seen.has(name) || seen.set(name, parts.slice(0, i + 1).join("/")))
  }
  return [...seen].map(([name, tag]) => ({ name, tag, ...lineOf(name, lines) }))
}

export const created = (f: QuartzPluginData) => f.dates?.created?.getTime() ?? 0

// published posts, newest first
export const sortedPosts = (allFiles: QuartzPluginData[]) =>
  allFiles
    // folder and tag description pages are list pages, not posts
    .filter((f) => f.frontmatter && !/(^|\/)index$/.test(f.slug!) && !f.slug!.startsWith("tags/"))
    .sort((a, b) => created(b) - created(a))

// a post's categories with all their ancestors, each once
export const categoryPaths = (f: QuartzPluginData) => [
  ...new Set((f.frontmatter?.category ?? []).flatMap(getAllSegmentPrefixes)),
]

// categories one level below `parent` (top level without it) with post counts, biggest first
export function categoryTabs(posts: QuartzPluginData[], parent?: string) {
  const prefix = parent ? `${parent}/` : ""
  const counts = new Map<string, number>()
  for (const path of posts.flatMap(categoryPaths))
    if (path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
      counts.set(path, (counts.get(path) ?? 0) + 1)
  return [...counts]
    .map(([path, count]) => ({ path, name: path.slice(prefix.length), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

export const categoryTitle = (path: string) => path.replaceAll("/", " / ")

export const seriesOf = (f: QuartzPluginData) => {
  const series = f.frontmatter?.series
  return typeof series === "string" ? series.trim() : ""
}

// posts of a series, oldest first
export const seriesPosts = (allFiles: QuartzPluginData[], series: string) =>
  sortedPosts(allFiles)
    .filter((p) => seriesOf(p) === series)
    .reverse()

// "Quilleaf 개발 회고 1 - 속도와 AI native" -> "속도와 AI native"
export function seriesTitle(title: string, series: string) {
  const rest = title.slice(series.length)
  // a letter right after the name means a longer word, not the series name
  if (!title.startsWith(series) || /^\p{L}/u.test(rest)) return title
  return rest.replace(/^\s*(\d+(?![\p{L}\d]))?[\s\-–—:.·|]*/u, "") || title
}

export function Badge({ n, color, ink }: { n: number; color: string; ink: string }) {
  return (
    <span class="line-badge" style={`--line:${color};color:${ink}`}>
      {n}
    </span>
  )
}

// categories first, then tags
export function LineTags(props: { slug: FullSlug; file: QuartzPluginData; lines: Lines }) {
  const { slug, file, lines } = props
  const categories = file.frontmatter?.category ?? []
  const items = segments(file.frontmatter?.tags, lines)
  if (categories.length + items.length === 0) return null
  return (
    <ul class="line-tags">
      {categories.map((c) => (
        <li class="category">
          <a href={resolveRelative(slug, `categories/${c}` as FullSlug)}>{categoryTitle(c)}</a>
        </li>
      ))}
      {items.map((s) => (
        <li>
          <a class="tag-link" href={resolveRelative(slug, `tags/${s.tag}` as FullSlug)}>
            <Badge {...s} />#{s.name}
          </a>
        </li>
      ))}
    </ul>
  )
}
