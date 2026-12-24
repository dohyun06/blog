import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"
import { QuartzPluginData } from "../plugins/vfile"
import { resolveRelative } from "../util/path"
import { neighbours, seriesOf } from "./posts"

const PrevNext: QuartzComponent = ({ fileData, allFiles }: QuartzComponentProps) => {
  const near = neighbours(allFiles, fileData)
  if (!near) return null
  const series = seriesOf(fileData)
  const unit = (p?: QuartzPluginData) => (p && series && seriesOf(p) === series ? "편" : "글")
  const cell = (label: string, p: QuartzPluginData | undefined, empty: string) =>
    p ? (
      <a class="internal" href={resolveRelative(fileData.slug!, p.slug!)}>
        <span>{label}</span>
        <strong>{p.frontmatter?.title}</strong>
      </a>
    ) : (
      <div>
        <span>{label}</span>
        <em>{empty}</em>
      </div>
    )
  return (
    <nav class="prev-next" aria-label="이전 글과 다음 글">
      {cell(`← 이전 ${unit(near.prev)}`, near.prev, "첫 글입니다")}
      {cell(`다음 ${unit(near.next)} →`, near.next, "최신 글입니다")}
    </nav>
  )
}

export default (() => PrevNext) satisfies QuartzComponentConstructor
