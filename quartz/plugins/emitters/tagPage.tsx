import { QuartzEmitterPlugin } from "../types"
import { QuartzComponentProps } from "../../components/types"
import HeaderConstructor from "../../components/Header"
import BodyConstructor from "../../components/Body"
import { pageResources, renderPage } from "../../components/renderPage"
import { ProcessedContent, QuartzPluginData, defaultProcessedContent } from "../vfile"
import { FullPageLayout } from "../../cfg"
import { FullSlug, getAllSegmentPrefixes, pathToRoot } from "../../util/path"
import { defaultListPageLayout, sharedPageComponents } from "../../../quartz.layout"
import { TagContent } from "../../components"
import { categoryPaths, categoryTitle } from "../../components/posts"
import { write } from "./helpers"
import { i18n, TRANSLATIONS } from "../../i18n"
import { BuildCtx } from "../../util/ctx"
import { StaticResources } from "../../util/resources"

interface TagPageOptions extends FullPageLayout {
  sort?: (f1: QuartzPluginData, f2: QuartzPluginData) => number
}

// tag and category pages a file is listed on
const listSlugs = (data: QuartzPluginData) =>
  [
    ...(data.frontmatter?.tags ?? []).flatMap(getAllSegmentPrefixes).map((t) => `tags/${t}`),
    ...categoryPaths(data).map((c) => `categories/${c}`),
  ] as FullSlug[]

function computeTagInfo(
  allFiles: QuartzPluginData[],
  content: ProcessedContent[],
  locale: keyof typeof TRANSLATIONS,
): Record<FullSlug, ProcessedContent> {
  const slugs = new Set([...allFiles.flatMap(listSlugs), "tags/index" as FullSlug])

  const descriptions: Record<FullSlug, ProcessedContent> = Object.fromEntries(
    [...slugs].map((slug) => {
      const name = slug.slice(slug.indexOf("/") + 1)
      const title = slug.startsWith("categories/")
        ? categoryTitle(name)
        : slug === "tags/index"
          ? i18n(locale).pages.tagContent.tagIndex
          : `${i18n(locale).pages.tagContent.tag}: ${name}`
      return [slug, defaultProcessedContent({ slug, frontmatter: { title, tags: [] } })]
    }),
  )

  // Update with actual content if available
  for (const [tree, file] of content) {
    const slug = file.data.slug!
    if (slug.startsWith("tags/") && slugs.has(slug)) {
      const tag = slug.slice("tags/".length)
      descriptions[slug] = [tree, file]
      if (file.data.frontmatter?.title === tag) {
        file.data.frontmatter.title = `${i18n(locale).pages.tagContent.tag}: ${tag}`
      }
    }
  }

  return descriptions
}

async function processTagPage(
  ctx: BuildCtx,
  slug: FullSlug,
  tagContent: ProcessedContent,
  allFiles: QuartzPluginData[],
  opts: FullPageLayout,
  resources: StaticResources,
) {
  const [tree, file] = tagContent
  const cfg = ctx.cfg.configuration
  const externalResources = pageResources(pathToRoot(slug), resources)
  const componentData: QuartzComponentProps = {
    ctx,
    fileData: file.data,
    externalResources,
    cfg,
    children: [],
    tree,
    allFiles,
  }

  const content = renderPage(cfg, slug, componentData, opts, externalResources)
  return write({
    ctx,
    content,
    slug: file.data.slug!,
    ext: ".html",
  })
}

export const TagPage: QuartzEmitterPlugin<Partial<TagPageOptions>> = (userOpts) => {
  const opts: FullPageLayout = {
    ...sharedPageComponents,
    ...defaultListPageLayout,
    pageBody: TagContent(),
    ...userOpts,
  }

  const { head: Head, header, beforeBody, pageBody, afterBody, left, right, footer: Footer } = opts
  const Header = HeaderConstructor()
  const Body = BodyConstructor()

  return {
    name: "TagPage",
    getQuartzComponents() {
      return [
        Head,
        Header,
        Body,
        ...header,
        ...beforeBody,
        pageBody,
        ...afterBody,
        ...left,
        ...right,
        Footer,
      ]
    },
    async *emit(ctx, content, resources) {
      const allFiles = content.map((c) => c[1].data)
      const cfg = ctx.cfg.configuration
      const descriptions = computeTagInfo(allFiles, content, cfg.locale)

      for (const slug of Object.keys(descriptions) as FullSlug[]) {
        yield processTagPage(ctx, slug, descriptions[slug], allFiles, opts, resources)
      }
    },
    async *partialEmit(ctx, content, resources, changeEvents) {
      const allFiles = content.map((c) => c[1].data)
      const cfg = ctx.cfg.configuration

      // Find all tag and category pages that need to be updated based on changed files
      const affectedSlugs: Set<FullSlug> = new Set()
      for (const changeEvent of changeEvents) {
        if (!changeEvent.file) continue
        const slug = changeEvent.file.data.slug!

        // If it's a tag page itself that changed
        if (slug.startsWith("tags/")) {
          affectedSlugs.add(slug)
        }

        // If a file with tags or categories changed, we need to update those pages
        listSlugs(changeEvent.file.data).forEach((s) => affectedSlugs.add(s))

        // Always update the index tag page if any file changes
        affectedSlugs.add("tags/index" as FullSlug)
      }

      // If there are affected pages, rebuild their pages
      if (affectedSlugs.size > 0) {
        // We still need to compute all tags because tag pages show all tags
        const descriptions = computeTagInfo(allFiles, content, cfg.locale)

        for (const slug of affectedSlugs) {
          if (descriptions[slug]) {
            yield processTagPage(ctx, slug, descriptions[slug], allFiles, opts, resources)
          }
        }
      }
    },
  }
}
