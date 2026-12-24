import test from "node:test"
import assert from "node:assert"
import { QuartzPluginData } from "../plugins/vfile"
import { coerceCategories } from "../plugins/transformers/frontmatter"
import { categoryTabs, lineNumbers, neighbours, segments, seriesPosts } from "./posts"

const post = (slug: string, tags: string[], category?: string[]) =>
  ({ slug, frontmatter: { title: slug, tags, category } }) as unknown as QuartzPluginData

test("every tag gets its own line number", () => {
  const lines = lineNumbers([
    post("a", ["Develop/Web", "Infoteam"]),
    post("b", ["Life", "Guitar"]),
    post("c", ["Develop/DevOps"]),
  ])
  assert.deepStrictEqual(Object.fromEntries(lines), {
    Develop: 1,
    Web: 2,
    DevOps: 3,
    Infoteam: 4,
    Guitar: 5,
    Life: 6,
  })
  const ns = [...lines.values()]
  assert.strictEqual(new Set(ns).size, ns.length)
})

test("colours repeat past line 9 while numbers stay unique", () => {
  const tags = Array.from({ length: 7 }, (_, i) => `T${i}`)
  const lines = lineNumbers([post("a", tags)])
  const [ten] = segments(["T5"], lines)
  const [one] = segments(["Develop"], lines)
  assert.strictEqual(ten.n, 10)
  assert.strictEqual(ten.color, one.color)
})

test("category tabs count a post once per category, biggest first then by name", () => {
  const posts = [
    post("a", [], ["Develop/Backend", "Develop/Frontend"]),
    post("b", [], ["Develop/Backend/Search"]),
    post("c", [], ["Develop"]),
    post("d", [], ["Guitar"]),
    post("e", [], ["Art"]),
    post("f", ["Develop"]),
  ]
  const counts = (parent?: string) => categoryTabs(posts, parent).map((t) => [t.name, t.count])
  assert.deepStrictEqual(counts(), [
    ["Develop", 3],
    ["Art", 1],
    ["Guitar", 1],
  ])
  assert.deepStrictEqual(counts("Develop"), [
    ["Backend", 2],
    ["Frontend", 1],
  ])
  assert.strictEqual(categoryTabs(posts, "Develop")[0].path, "Develop/Backend")
  assert.deepStrictEqual(counts("Guitar"), [])
})

test("loosely typed categories end up on the same path", () => {
  assert.deepStrictEqual(
    coerceCategories(["Develop/Backend", "Develop / Backend", "/Develop//Backend/ ", " / "]),
    ["Develop/Backend"],
  )
  assert.deepStrictEqual(coerceCategories("Develop/, Guitar"), ["Develop", "Guitar"])
})

test("a series lists its posts oldest first", () => {
  const inSeries = (slug: string, day: number, series: unknown) =>
    ({
      slug,
      frontmatter: { title: slug, series },
      dates: { created: new Date(2026, 0, day) },
    }) as unknown as QuartzPluginData
  const posts = [
    inSeries("b", 2, " S "),
    inSeries("c", 3, "S"),
    inSeries("d", 3, "S"),
    inSeries("a", 1, "S"),
    inSeries("other", 1, "T"),
    inSeries("list", 1, ["S"]),
  ]
  assert.deepStrictEqual(
    seriesPosts(posts, "S").map((p) => p.slug),
    ["a", "b", "c", "d"],
  )
})

test("previous and next stay inside a series and fall back to dates at its ends", () => {
  const dated = (slug: string, day: number, series?: string) =>
    ({
      slug,
      frontmatter: { title: slug, series },
      dates: { created: new Date(2026, 0, day) },
    }) as unknown as QuartzPluginData
  const posts = [
    dated("old", 1),
    dated("s1", 2, "S"),
    dated("between", 3),
    dated("s2", 4, "S"),
    dated("s3", 4, "S"),
    dated("new", 5),
  ]
  const around = (slug: string) => {
    const near = neighbours(posts, posts.find((p) => p.slug === slug)!)!
    return [near.prev?.slug, near.next?.slug]
  }
  assert.deepStrictEqual(around("s1"), ["old", "s2"])
  assert.deepStrictEqual(around("s2"), ["s1", "s3"])
  assert.deepStrictEqual(around("s3"), ["s2", "new"])
  assert.deepStrictEqual(around("between"), ["s1", "s3"])
  assert.deepStrictEqual(around("old"), [undefined, "s1"])
})
