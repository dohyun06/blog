import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"
import { resolveRelative } from "../util/path"
import { seriesOf, seriesPosts, seriesTitle } from "./posts"

const Series: QuartzComponent = ({ fileData, allFiles }: QuartzComponentProps) => {
  const series = seriesOf(fileData)
  if (!series) return null
  const posts = seriesPosts(allFiles, series)
  const i = posts.findIndex((p) => p.slug === fileData.slug)
  if (i < 0 || posts.length < 2) return null
  return (
    <nav class="series" aria-label={`시리즈: ${series}`}>
      <p>
        <strong>{series}</strong>
        <span>
          {i + 1} / {posts.length}
        </span>
      </p>
      <ol>
        {posts.map((p, n) => {
          const title = seriesTitle(p.frontmatter!.title, series)
          return (
            <li>
              {n === i ? (
                <span aria-current="page">{title}</span>
              ) : (
                <a href={resolveRelative(fileData.slug!, p.slug!)}>{title}</a>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export default (() => Series) satisfies QuartzComponentConstructor
