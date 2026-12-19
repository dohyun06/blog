import test from "node:test"
import assert from "node:assert"
import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkRehype from "remark-rehype"
import { toHtml } from "hast-util-to-html"
import { BuildCtx } from "../../util/ctx"
import { GitHubFlavoredMarkdown } from "./gfm"

const render = (md: string) => {
  const plugins = GitHubFlavoredMarkdown({ enableSmartyPants: false }).markdownPlugins!(
    {} as BuildCtx,
  )
  const processor = unified().use(remarkParse).use(plugins).use(remarkRehype)
  return toHtml(processor.runSync(processor.parse(md)))
}

for (const [md, html] of [
  [
    '이때 서버들은 **"이 요청을 진짜 우리 서버가 보냈는지"**를 확인해야 합니다.',
    '<strong>"이 요청을 진짜 우리 서버가 보냈는지"</strong>를',
  ],
  ["**강조**를", "<strong>강조</strong>를"],
  ["*기울임*은", "<em>기울임</em>은"],
  ["~~취소~~는", "<del>취소</del>는"],
  ["plain **bold** and *it* ~~gone~~", "<strong>bold</strong> and <em>it</em> <del>gone</del>"],
]) {
  test(`emphasis renders like Obsidian: ${md}`, () => {
    const out = render(md)
    assert.ok(out.includes(html), out)
    assert.ok(!/[*~]{2}/.test(out), out)
  })
}

for (const md of ["3~5일, 7~10일", "(월)~(금)", "~한 번~은"]) {
  test(`a single tilde is not strikethrough: ${md}`, () => {
    assert.ok(!render(md).includes("<del>"), render(md))
  })
}
