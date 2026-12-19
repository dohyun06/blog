import { QuartzConfig } from "./quartz/cfg"
import * as Plugin from "./quartz/plugins"

/**
 * Quartz 4 Configuration
 *
 * See https://quartz.jzhao.xyz/configuration for more information.
 */
const config: QuartzConfig = {
  configuration: {
    pageTitle: "Dohyun Kim — Blog",
    pageTitleSuffix: "",
    enableSPA: true,
    enablePopovers: true,
    analytics: {
      provider: "umami",
      websiteId: "64116074-1b71-47fb-9c4b-cf991da11e14",
      host: "https://stats.dohyun06.com",
    },
    locale: "ko-KR",
    baseUrl: "blog.dohyun06.com",
    ignorePatterns: ["private", "templates", ".obsidian"],
    defaultDateType: "created",
    theme: {
      fontOrigin: "local",
      cdnCaching: true,
      typography: {
        // Pretendard is loaded in Head.tsx, same as the portfolio
        header: "Pretendard Variable",
        body: "Pretendard Variable",
        code: "JetBrains Mono",
      },
      // the portfolio's tokens (Portfolio .impeccable/mocks/clean/c.html): bg, border, subtle, muted, text, accent
      colors: {
        lightMode: {
          light: "#ffffff",
          lightgray: "#e7e5e4",
          gray: "#737379",
          darkgray: "#63636b",
          dark: "#18181b",
          secondary: "#2f45ff",
          tertiary: "#2839e0",
          highlight: "rgba(47, 69, 255, 0.06)",
          textHighlight: "#fff23688",
        },
        darkMode: {
          light: "#09090b",
          lightgray: "#1f1f23",
          gray: "#7c7c86",
          darkgray: "#8b8b94",
          dark: "#ededef",
          secondary: "#8ea6ff",
          tertiary: "#b4c3ff",
          highlight: "rgba(142, 166, 255, 0.08)",
          textHighlight: "#b3aa0288",
        },
      },
    },
  },
  plugins: {
    transformers: [
      Plugin.FrontMatter(),
      Plugin.CreatedModifiedDate({
        priority: ["frontmatter", "filesystem"],
      }),
      Plugin.SyntaxHighlighting({
        theme: {
          // high contrast: github-light's orange and red tokens fall under 4.5:1 on the code surface
          light: "github-light-high-contrast",
          dark: "github-dark",
        },
        keepBackground: false,
      }),
      Plugin.ObsidianFlavoredMarkdown({ enableInHtmlEmbed: false }),
      Plugin.GitHubFlavoredMarkdown(),
      // Obsidian renders a single newline as a line break; match it so posts look as written.
      Plugin.HardLineBreaks(),
      Plugin.TableOfContents(),
      Plugin.CrawlLinks({ markdownLinkResolution: "shortest" }),
      Plugin.Description(),
      Plugin.Latex({ renderEngine: "katex" }),
    ],
    filters: [Plugin.RemoveDrafts()],
    emitters: [
      Plugin.AliasRedirects(),
      Plugin.ComponentResources(),
      Plugin.ContentPage(),
      Plugin.FolderPage(),
      Plugin.TagPage(),
      Plugin.ContentIndex({
        enableSiteMap: true,
        enableRSS: true,
      }),
      Plugin.Assets(),
      Plugin.Static(),
      Plugin.Favicon(),
      Plugin.NotFoundPage(),
    ],
  },
}

export default config
