import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'
import './dropdown.css'

// The one dropdown of the site: a box drawn with black chalk, and the row you are on turns black.
type Row = { label: string, icon?: IconName, danger?: boolean, chosen?: boolean, pick: () => void }

/** The "..." button with actions. */
export function Menu({ label, rows }: { label: string, rows: Row[] }) {
  return <Dropdown kind="menu" rows={rows} label={label} className="dropdown-dots"><Icon name="dots"/></Dropdown>
}

/** Choose one from a list. */
export function Select<T extends string>({ label, value, options, disabled, onChange }: { label: string, value: T, options: { value: T, label: string }[], disabled?: boolean, onChange: (value: T) => void }) {
  const chosen = options.find(item => item.value === value)?.label ?? ''
  return <Dropdown kind="listbox" label={`${label}: ${chosen}`} className="dropdown-field" disabled={disabled} rows={options.map(item => ({ label: item.label, chosen: item.value === value, pick: () => onChange(item.value) }))}>
    <span>{label}:</span><b>{chosen}</b><Icon name="down"/>
  </Dropdown>
}

function Dropdown({ kind, rows, label, className, disabled = false, children }: { kind: 'menu' | 'listbox', rows: Row[], label: string, className: string, disabled?: boolean, children: React.ReactNode }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [wanted, setOpen] = useState(false)
  const [at, setAt] = useState(-1) // the row the mouse or the keyboard is on. -1: none
  const [up, setUp] = useState(false)
  const open = wanted && !disabled
  const first = Math.max(0, rows.findIndex(row => row.chosen))

  useLayoutEffect(() => {
    if (!open) return
    // Opens upwards when there is no room below. On phones the menu covers the bottom of the screen.
    const place = button.current!.getBoundingClientRect(), height = list.current!.getBoundingClientRect().height + 12
    setUp(place.bottom + height > window.innerHeight - (window.innerWidth <= 750 ? 80 : 0) && place.top > height)
    list.current!.querySelectorAll('button')[first]?.focus({ preventScroll: true })
    show(first)
  }, [open])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  function show(index: number) { // scrolls only the list, never the page
    const row = list.current?.querySelectorAll('button')[index], area = row?.parentElement
    if (row && area) area.scrollTop = Math.min(Math.max(area.scrollTop, row.offsetTop + row.offsetHeight - area.clientHeight), row.offsetTop)
  }
  function go(index: number) {
    setAt(index); show(index)
    list.current?.querySelectorAll('button')[index]?.focus({ preventScroll: true })
  }
  function start(byKeyboard: boolean) { setAt(byKeyboard ? first : -1); setOpen(true) }
  function close() { setOpen(false); button.current?.focus({ preventScroll: true }) }
  function onKey(event: React.KeyboardEvent) {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); start(true) }
      return
    }
    const now = at < 0 ? first : at
    const letter = event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey ? event.key.toLowerCase() : ''
    const next = event.key === 'ArrowDown' ? (at < 0 ? first : (now + 1) % rows.length)
      : event.key === 'ArrowUp' ? (at < 0 ? first : (now + rows.length - 1) % rows.length)
      : event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1
      : letter ? rows.map((_, i) => (now + 1 + i) % rows.length).find(i => rows[i].label.toLowerCase().startsWith(letter)) ?? -1 : -1
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
    else if (next >= 0) { event.preventDefault(); go(next) }
  }

  return <div ref={box} className="dropdown" onKeyDown={onKey} onBlur={event => { if (event.relatedTarget && !box.current?.contains(event.relatedTarget)) setOpen(false) }}>
    <button ref={button} type="button" className={className} disabled={disabled} aria-label={label} aria-haspopup={kind} aria-expanded={open} aria-controls={open ? id : undefined} onClick={event => open ? setOpen(false) : start(event.detail === 0)}>{children}</button>
    {open && <div ref={list} className={`dropdown-list ${up ? 'up' : ''}`}><div id={id} role={kind} aria-label={label} onPointerLeave={() => setAt(-1)}>
      {rows.map((row, index) => <button key={index} type="button" tabIndex={-1} role={kind === 'menu' ? 'menuitem' : 'option'} aria-selected={kind === 'menu' ? undefined : !!row.chosen} className={`${row.danger ? 'danger' : ''} ${at === index ? 'on' : ''}`} onPointerMove={() => { if (at !== index) setAt(index) }} onClick={() => { close(); row.pick() }}>
        {row.icon && <Icon name={row.icon}/>}<span title={row.label}>{row.label}</span>{row.chosen && <Icon name="tick"/>}
      </button>)}
    </div></div>}
  </div>
}
