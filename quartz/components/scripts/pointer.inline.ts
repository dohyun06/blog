// Portfolio pointer touch, fine pointers only: a spotlight in the hovered post row.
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
  })
}
