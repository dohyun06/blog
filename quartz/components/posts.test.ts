import test from "node:test"
import assert from "node:assert"
import { QuartzPluginData } from "../plugins/vfile"
import { coerceCategories } from "../plugins/transformers/frontmatter"
import { categoryTabs, lineNumbers, segments, seriesPosts, seriesTitle } from "./posts"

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

test("a series lists its posts oldest first and shortens their titles", () => {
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

  assert.strictEqual(seriesTitle("회고 1 - 속도와 AI", "회고"), "속도와 AI")
  assert.strictEqual(seriesTitle("회고: 3D 프린터", "회고"), "3D 프린터")
  assert.strictEqual(seriesTitle("회고 1) .NET 이전", "회고"), ".NET 이전")
  for (const full of ["회고 2", "회고록 1", "회고 1.5 - 중간", "회고 2026-01-05 배포", "다른 제목"])
    assert.strictEqual(seriesTitle(full, "회고"), full)
})
