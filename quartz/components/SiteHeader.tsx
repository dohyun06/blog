import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"
// @ts-ignore
import pointerScript from "./scripts/pointer.inline"

// brand and nav; the Search component sits next to it in the same <header>
const SiteHeader: QuartzComponent = ({ fileData, cfg }: QuartzComponentProps) => {
  // absolute: relative links break on the 404 page and on folder URLs served without a trailing slash
  const root = new URL(`https://${cfg.baseUrl ?? "example.com"}`).pathname.replace(/\/$/, "")
  const onTags = fileData.slug?.startsWith("tags/")
  return (
    <div class="site-header">
      <a class="brand" href={`${root}/`}>
        <span class="ring" aria-hidden="true" />
        <strong>Blog</strong>
      </a>
      <nav>
        <a href={`${root}/`} aria-current={onTags ? undefined : "page"}>
          글
        </a>
        <a href={`${root}/tags`} aria-current={onTags ? "page" : undefined}>
          태그
        </a>
        {/* the portfolio is a separate app, so the SPA router must not swap it in */}
        <a href="https://dohyun06.com/" data-router-ignore>
          포트폴리오
        </a>
      </nav>
    </div>
  )
}

SiteHeader.afterDOMLoaded = pointerScript

export default (() => SiteHeader) satisfies QuartzComponentConstructor
