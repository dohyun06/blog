import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"
import { FullSlug, getAllSegmentPrefixes, pathToRoot, resolveRelative } from "../util/path"
import { LineTags, categoryPaths, categoryTabs, lineNumbers, sortedPosts } from "./posts"

type TabProps = { href: string; name: string; count: number; active: boolean; current: boolean }
const Tab = ({ href, name, count, active, current }: TabProps) => (
  <a class={active ? "active" : undefined} aria-current={current ? "page" : undefined} href={href}>
    {name}
    <span class="count">{count}</span>
  </a>
)

// home, category and single-tag pages: category tabs, then posts grouped by year on a route line
const PostList: QuartzComponent = ({ fileData, allFiles }: QuartzComponentProps) => {
  const slug = fileData.slug!
  const tag = slug.startsWith("tags/") ? slug.slice("tags/".length) : undefined
  const category = slug.startsWith("categories/") ? slug.slice("categories/".length) : undefined
  const top = category?.split("/")[0]
  const posts = sortedPosts(allFiles)
  const lines = lineNumbers(allFiles)
  const inCategory = (path: string) => posts.filter((p) => categoryPaths(p).includes(path))
  const shown = category
    ? inCategory(category)
    : tag
      ? posts.filter((p) =>
          (p.frontmatter?.tags ?? []).flatMap(getAllSegmentPrefixes).includes(tag),
        )
      : posts

  const tabs = categoryTabs(posts)
  const subTabs = top ? categoryTabs(posts, top) : []
  const categoryTab = ({ path, name, count }: (typeof tabs)[number]) => (
    <Tab
      href={resolveRelative(slug, `categories/${path}` as FullSlug)}
      name={name}
      count={count}
      active={`${category}/`.startsWith(`${path}/`)}
      current={category === path}
    />
  )

  const years = new Map<number, typeof posts>()
  for (const p of shown) {
    const y = p.dates?.created?.getFullYear() ?? 0
    years.set(y, [...(years.get(y) ?? []), p])
  }

  return (
    <div class="post-list">
      {tabs.length > 0 && (
        <nav class="category-tabs" aria-label="카테고리">
          <Tab
            href={`${pathToRoot(slug)}/`}
            name="전체"
            count={posts.length}
            active={!category && !tag}
            current={!category && !tag}
          />
          {tabs.map(categoryTab)}
        </nav>
      )}
      {top && subTabs.length > 0 && (
        <nav class="category-tabs sub" aria-label={`${top} 하위 카테고리`}>
          <Tab
            href={resolveRelative(slug, `categories/${top}` as FullSlug)}
            name="전체"
            count={inCategory(top).length}
            active={category === top}
            current={category === top}
          />
          {subTabs.map(categoryTab)}
        </nav>
      )}
      {[...years].map(([year, list]) => (
        <section class="year">
          <h2>{year}</h2>
          <ol>
            {list.map((p) => {
              const d = p.dates?.created
              return (
                <li>
                  {d && (
                    <time datetime={d.toISOString()}>
                      {d.getMonth() + 1}월 {d.getDate()}일
                    </time>
                  )}
                  <h3>
                    <a class="internal" href={resolveRelative(slug, p.slug!)}>
                      {p.frontmatter?.title}
                    </a>
                  </h3>
                  {p.description && <p>{p.description}</p>}
                  <LineTags slug={slug} file={p} lines={lines} />
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </div>
  )
}

export default (() => PostList) satisfies QuartzComponentConstructor
