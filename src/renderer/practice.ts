/**
 * M1292. The practice room's page inside the app (main/practice-window.ts opens it).
 *
 * `./main` reads `window.canvas` as it loads, so it is imported AFTER the bridge
 * is there. A static import cannot promise that here: the app's page and this
 * one are built together, main becomes a chunk of its own, and a chunk runs
 * before the page that imports it. The window then stays empty with no error a
 * person sees (`practice-window.2`).
 */
import '../web/try/install'
import '../web/first-visit'

void import('./main')
