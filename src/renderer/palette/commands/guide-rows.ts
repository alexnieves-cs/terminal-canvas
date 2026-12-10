import { GUIDE_PAGES, guideUrl, helpFor } from '@shared/guide-help'
import type { Command } from '../palette-model'

/**
 * M837 (FR6). "Help for this view", and one row per guide page found by its
 * title. All hidden at rest: they are reached by typing (help, guide, or a
 * page's own words), never offered in the list a person scrolls. `view` is
 * the centre view on screen when the palette opened; `open` is the link door
 * (http(s) only, main's own browser hand-off).
 */
export function guideRows(view: string | undefined, open: (url: string) => void): Command[] {
  const here = helpFor(view)
  const out: Command[] = [{
    id: 'help.here',
    title: 'Help for this view',
    subtitle: `opens the guide: ${here.title}`,
    searchText: 'help guide docs documentation manual how do i what is this question',
    group: 'manage',
    hiddenAtRest: true,
    run: () => open(here.url)
  }]
  for (const p of GUIDE_PAGES) {
    out.push({
      id: `guide.${p.file}`,
      title: `Guide: ${p.title}`,
      subtitle: 'opens the page in your browser',
      searchText: 'guide help docs documentation',
      group: 'manage',
      hiddenAtRest: true,
      wordsOnly: true,
      run: () => open(guideUrl(p.file))
    })
  }
  return out
}
