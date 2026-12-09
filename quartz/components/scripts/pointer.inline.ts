// Portfolio pointer touches, fine pointers only: a spotlight in the hovered post row and a <=4px pull on prev/next links.
// Listeners sit on document, so they survive SPA navigation without re-binding.
if (
  !matchMedia("(prefers-reduced-motion: reduce)").matches &&
  matchMedia("(pointer: fine)").matches
) {
  document.documentElement.classList.add("spot")
  document.addEventListener("pointermove", (e) => {
    const target = e.target as Element
    const row = target.closest?.<HTMLElement>(".post-list .year ol > li")
    if (row) {
      const r = row.getBoundingClientRect()
      row.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(0)}px`)
      row.style.setProperty("--my", `${(e.clientY - r.top).toFixed(0)}px`)
    }
    const link = target.closest?.<HTMLElement>(".prev-next a")
    if (link) {
      const r = link.getBoundingClientRect()
      const dx = (e.clientX - r.left) / r.width - 0.5
      const dy = (e.clientY - r.top) / r.height - 0.5
      link.style.translate = `${(dx * 8).toFixed(1)}px ${(dy * 8).toFixed(1)}px`
    }
  })
  document.addEventListener("pointerout", (e) => {
    const link = (e.target as Element).closest?.<HTMLElement>(".prev-next a")
    if (link && !link.contains(e.relatedTarget as Node)) link.style.translate = ""
  })
}
