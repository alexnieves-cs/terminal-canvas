// M1407. This page is a tour of the canvas, which the One zoom window covers.
// /try/ is that window's own page.
void window.canvas.settings.set('labs.oneZoom', false)

// So its View menu does not offer the rooms: they are empty here, and the tour stays drawn on top of them.
const style = document.createElement('style')
style.textContent = '[data-view-rooms] { display: none !important }'
document.head.append(style)

export {}
