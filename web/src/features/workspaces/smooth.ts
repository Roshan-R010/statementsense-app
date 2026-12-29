import { flushSync } from 'react-dom'

let named: HTMLElement[] = []
let latest = 0
function name(item: Element | null, value: string, kind = '') {
  if (!(item instanceof HTMLElement)) return
  item.style.setProperty('view-transition-name', value)
  item.style.setProperty('view-transition-class', kind)
  named.push(item)
}
function clear() {
  for (const item of named) { item.style.removeProperty('view-transition-name'); item.style.removeProperty('view-transition-class') }
  named = []
}

/** Changes between Simple and Detailed smoothly: each box grows or shrinks, its parts move with it, and what is new fades in.
    The browser does the drawing. Older browsers, and people who asked for less motion, get the change at once. */
export function smoothly(list: HTMLElement | null, change: () => void) {
  if (!list || !document.startViewTransition || !CSS.supports('view-transition-class', 'a') || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  const mine = ++latest
  // Only what is on the screen or close to it
  const boxes = [...list.children].map((box, index) => ({ box, index })).filter(({ box }) => { const { top, bottom } = box.getBoundingClientRect(); return bottom > -innerHeight / 2 && top < innerHeight * 1.5 })
  // The names are there only while it moves: they would put an open menu behind the next box
  function mark() {
    clear()
    name(document.querySelector('.sidebar'), 'side-menu') // on phones it lies over the boxes
    name(document.querySelector('.inside-switch'), 'inside-switch')
    for (const { box, index } of boxes) {
      name(box, `box-${index}`, 'report-box')
      // Every line and button on its own, so that a line that stays never fades into another one
      for (const part of box.querySelectorAll('[data-part]')) name(part, `box-${index}-${(part as HTMLElement).dataset.part}`, 'report-part')
    }
  }
  mark()
  const move = document.startViewTransition(() => { flushSync(change); if (mine === latest) mark() })
  move.ready.catch(() => {}) // for example a hidden tab: the change itself is still made
  void move.finished.catch(() => {}).then(() => { if (mine === latest) clear() })
}
