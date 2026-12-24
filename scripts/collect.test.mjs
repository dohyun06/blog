import { test } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { isBlog, collect, addDates, applyBlogTags } from "./collect.mjs"

test("isBlog reads frontmatter and inline tags, ignoring code", () => {
  assert.ok(isBlog("---\ntags:\n  - blog\n---\nhi"))
  assert.ok(isBlog("---\ntags: [x, blog/dev]\n---\nhi"))
  assert.ok(isBlog("---\ntags: BLOG\n---\nhi"))
  assert.ok(isBlog("text #blog more"))
  assert.ok(isBlog("text #blog, more"))
  assert.ok(isBlog("#Blog/dev"))
  assert.ok(!isBlog("`#blog` and ``a #blog b`` and\n```\n#blog\n```"))
  assert.ok(!isBlog("~~~~\n#blog\n~~~~"))
  assert.ok(!isBlog("```\nunclosed fence\n#blog"))
  assert.ok(!isBlog("#blogger #notblog"))
  assert.ok(!isBlog("a `x\n#blog` b"))
  assert.ok(!isBlog("> ```\n> #blog\n> ```"))
  assert.ok(!isBlog("para\n\n    #blog in indented code"))
  assert.ok(isBlog("- item\n\t- nested #blog"))
  assert.ok(!isBlog("---\ndescription: |\n  #blog\n---\nhi"))
})

function vault(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vault-"))
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  return root
}

test("collect publishes only blog notes at the root with their assets, unlinking private notes", () => {
  const root = vault({
    "A/Post.md": [
      "---\ntags: [blog]\naliases:\n  - blog\n---",
      "#blog see [[Other]] and [[Deep/Other#H|o]] and [[Private#H|secret]] and [[Private]]",
      "![[Private]]![[pic.png|300]]![](../Assets/md%20x.png)![](Private.md)[deck](100%.pdf)",
      "~~~dataviewjs\nx\n~~~",
      "```` dataview\ny\n````",
      "`[[Private]]`",
    ].join("\r\n"),
    "B/Deep/Other.md": "#blog other",
    "B/Private.md": "private",
    "A/100%.pdf": "pdf",
    "Assets/pic.png": "p",
    "Assets/md x.png": "m",
    "Assets/unused.png": "u",
    "Templates/T.md": "#blog template",
  })
  const out = path.join(root, "out")
  collect(root, out)

  const post = fs.readFileSync(path.join(out, "Post.md"), "utf8")
  assert.match(post, /tags: \[\]\naliases:\n  - blog\n/)
  assert.match(post, /see \[\[Other\|Other\]\] and \[\[Other#H\|o\]\] and secret and Private\n/)
  assert.match(
    post,
    /^!\[\[Assets\/pic\.png\|300\]\]!\[\]\(Assets\/md%20x\.png\)!\[\]\(Private\.md\)/m,
  )
  assert.ok(!/dataview|#blog|\r/.test(post))
  assert.match(post, /`\[\[Private\]\]`/)

  assert.match(
    fs.readFileSync(path.join(out, "Other.md"), "utf8"),
    /^---\naliases: \["B\/Deep\/Other"\]\n/,
  )
  assert.ok(!fs.existsSync(path.join(out, "A/Post.md")) && !fs.existsSync(path.join(out, "B")))
  assert.ok(!fs.existsSync(path.join(out, "Private.md")))
  assert.ok(!fs.existsSync(path.join(out, "Templates")))
  for (const f of ["Assets/pic.png", "Assets/md x.png", "A/100%.pdf"])
    assert.ok(fs.existsSync(path.join(out, f)), f)
  assert.ok(!fs.existsSync(path.join(out, "Assets/unused.png")))
  assert.match(
    fs.readFileSync(path.join(out, "index.md"), "utf8"),
    /^---\ntitle: Dohyun Kim — Blog\ndescription: \S/,
  )
})

test("posts that would publish under the same name are refused", () => {
  const root = vault({ "A/Post.md": "#blog a", "B/Post.md": "#blog b" })
  assert.throws(
    () => collect(root, path.join(root, "out")),
    /two blog posts would publish at \/Post: A\/Post\.md, B\/Post\.md/,
  )
  assert.throws(() => collect(vault({ "A/index.md": "#blog a" }), "/nonexistent"), /index\.md/)
})

test("a slug publishes the post under a short URL, keeping its title and old URLs", () => {
  const root = vault({
    "Infra/개인 서버 구축기.md": "---\nslug: home-server\naliases:\n  - mine\n---\n#blog body",
    "Titled.md": '---\nslug: titled\ntitle: "Own: title"\n---\n#blog x',
    "Other.md": "#blog see [[개인 서버 구축기#H|it]] and [md](Infra/개인%20서버%20구축기.md)",
  })
  const out = path.join(root, "out")
  collect(root, out)

  assert.ok(!fs.existsSync(path.join(out, "개인 서버 구축기.md")))
  const post = fs.readFileSync(path.join(out, "home-server.md"), "utf8")
  assert.match(
    post,
    /^---\naliases: \["mine","Infra\/개인 서버 구축기","개인 서버 구축기"\]\ntitle: "개인 서버 구축기"\nslug: home-server\n---\n/,
  )
  const titled = fs.readFileSync(path.join(out, "titled.md"), "utf8")
  assert.match(titled, /^title: "Own: title"$/m)
  assert.equal(titled.match(/^title:/gm).length, 1)
  // Linux serves /Titled and /titled separately, so the old URL still redirects
  assert.match(titled, /^aliases: \["Titled"\]$/m)
  assert.match(
    fs.readFileSync(path.join(out, "Other.md"), "utf8"),
    /see \[\[home-server#H\|it\]\] and \[md\]\(home-server\.md\)/,
  )
})

test("slug and aliases are read as Quartz reads them", () => {
  const s = (slug, extra = "") => `---\nslug: ${slug}\n${extra}---\n#blog`
  const root = vault({
    "a.md": s("0123", "aliases: foo, bar\n"),
    "b.md": s("2024-12-19", "aliases: [2024-01-01]\n"),
    "c.md": s("1e3"),
  })
  const out = path.join(root, "out")
  collect(root, out)
  const read = (f) => fs.readFileSync(path.join(out, f), "utf8")
  assert.match(read("0123.md"), /^aliases: \["foo","bar","a"\]$/m)
  assert.match(read("2024-12-19.md"), /^aliases: \["2024-01-01","b"\]$/m)
  assert.ok(fs.existsSync(path.join(out, "1e3.md")))
})

test("old URLs never redirect over another post", () => {
  const root = vault({
    "A.md": "---\nslug: my-post\n---\n#blog",
    "B/my post.md": "---\nslug: other\n---\n#blog",
  })
  const out = path.join(root, "out")
  collect(root, out)
  // "my post" would be /my-post, which is A's page
  assert.match(fs.readFileSync(path.join(out, "other.md"), "utf8"), /^aliases: \["B\/my post"\]$/m)
})

test("invalid or clashing slugs are refused", () => {
  for (const slug of ["My-Post", "a/b", "a.b", '""', "", "[a]"])
    assert.throws(
      () => collect(vault({ "Post.md": `---\nslug: ${slug}\n---\n#blog` }), "/nonexistent"),
      /invalid slug in Post\.md/,
      slug,
    )
  const clash = (files) => () => collect(vault(files), "/nonexistent")
  const s = (slug) => `---\nslug: ${slug}\n---\n#blog`
  assert.throws(clash({ "A.md": s("x"), "B.md": s("x") }), /would publish at \/x: A\.md, B\.md/)
  assert.throws(clash({ "A.md": s("b"), "B/b.md": "#blog" }), /would publish at \/b:/)
  // Quartz turns spaces into hyphens, so these share /my-post
  assert.throws(clash({ "A.md": s("my-post"), "my post.md": "#blog" }), /at \/my-post:/)
  assert.throws(clash({ "A.md": s("index") }), /would publish at \/index: the home page/)
  assert.throws(clash({ "index.md": s("home") }), /index\.md is the home page/)
})

test("exact paths win over the attachments folder", () => {
  const root = vault({
    "Post.md": "#blog ![[Public/figure.png]]",
    "Public/figure.png": "public",
    "Assets/Public/figure.png": "private",
  })
  const out = path.join(root, "out")
  collect(root, out)
  assert.ok(fs.existsSync(path.join(out, "Public/figure.png")))
  assert.ok(!fs.existsSync(path.join(out, "Assets")))
})

test("zero tagged notes unpublishes everything, but an empty vault is refused", () => {
  const root = vault({ "x.md": "nothing" })
  const out = path.join(root, "out")
  fs.mkdirSync(path.join(out, "old"), { recursive: true })
  fs.writeFileSync(path.join(out, "old/Post.md"), "stale")
  collect(root, out)
  assert.deepEqual(fs.readdirSync(out), ["index.md"])
  assert.throws(() => collect(vault({ "a.png": "" }), "/nonexistent"), /no notes found/)
})

test("addDates fills only missing date keys", () => {
  const d = { created: "2026-01-01", modified: "2026-02-02" }
  assert.equal(addDates("body", d), "---\ncreated: 2026-01-01\nmodified: 2026-02-02\n---\nbody")
  assert.equal(
    addDates("---\ncreated: 2025-05-05\nupdated: x\n---\nb", d),
    "---\ncreated: 2025-05-05\nupdated: x\n---\nb",
  )
  assert.equal(addDates("---\ntags: [a]\n---\nb", {}), "---\ntags: [a]\n---\nb")
  assert.ok(!addDates('---\n"created": 2020-01-01\n---\nb', d).includes("created: 2026"))
})

test("collect takes dates from the first and last commit", () => {
  const root = vault({ "Post.md": "#blog v1" })
  const git = (args, date) =>
    execFileSync("git", ["-C", root, ...args], {
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@t",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@t",
      },
    })
  git(["init", "-q"])
  git(["add", "."])
  git(["commit", "-qm", "a"], "2026-01-01T00:00:00+09:00")
  fs.writeFileSync(path.join(root, "Post.md"), "#blog v2")
  git(["commit", "-qam", "b"], "2026-03-03T00:00:00+09:00")
  const out = path.join(root, "out")
  collect(root, out)
  const post = fs.readFileSync(path.join(out, "Post.md"), "utf8")
  assert.match(
    post,
    /^---\ncreated: 2026-01-01T00:00:00\+09:00\nmodified: 2026-03-03T00:00:00\+09:00\n---\n/,
  )
})

test("the blog property replaces a post's tags but does not publish on its own", () => {
  const note = [
    "---",
    "created: 2026-10-01T13:51",
    "tags:",
    "  - vault-only",
    "blog:",
    "  - Develop/Web",
    '  - "#Infoteam"',
    "---",
    "body #inline",
    "",
    "***",
    "# Tags",
    "#Develop/Web #Infoteam #공부",
    "",
  ].join("\n")
  const out = (text) => applyBlogTags(text).replace(/\n---\n[\s\S]*$/, "")
  // only the blog tag publishes; the property alone does not
  assert.ok(!isBlog(note))
  assert.ok(!isBlog("---\nblog:\n---\nno tags yet"))
  assert.ok(isBlog("---\ntags: [blog]\nblog: [a]\n---\nhi"))
  // `blog` is kept so Quartz skips inline tags in the body
  assert.equal(
    applyBlogTags(note),
    '---\ntags: ["Develop/Web","Infoteam"]\ncreated: 2026-10-01T13:51\nblog:\n  - Develop/Web\n  - "#Infoteam"\n---\nbody #inline\n',
  )
  // a "# Tags" heading followed by prose, more sections, or indented code is real content and stays
  for (const body of [
    "# Tags\nwhy I tag notes\n",
    "intro\n\n## Tags\n태그를 정리하는 방법\n\n## Next\n나머지 본문 내용\n",
    "intro\n\n    # tags\n    run_all\n",
  ]) {
    const text = `---\nblog: [a]\n---\n${body}`
    assert.equal(applyBlogTags(text), `---\ntags: ["a"]\nblog: [a]\n---\n${body}`)
  }
  // false leaves the note's own tags; a blank line inside the property does not break the frontmatter
  assert.equal(applyBlogTags("---\nblog: false\n---\nhi\n"), "---\nblog: false\n---\nhi\n")
  assert.equal(
    out("---\ntitle: x\ntags:\n\n  - n\nblog: [a]\n---\nhi\n"),
    '---\ntags: ["a"]\ntitle: x\nblog: [a]',
  )
  // the category is separate from both and passes through untouched
  assert.equal(
    out("---\ntags: [blog]\ncategory:\n  - Develop/Backend\n  - Guitar\nblog: [a]\n---\nhi\n"),
    '---\ntags: ["a"]\ncategory:\n  - Develop/Backend\n  - Guitar\nblog: [a]',
  )
  // notes without the property are left alone
  const legacy = "---\ntags: [x]\n---\nhi\n# Tags\n#x\n"
  assert.equal(applyBlogTags(legacy), legacy)
})
