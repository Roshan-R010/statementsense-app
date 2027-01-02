export type IconName = 'document' | 'grid' | 'card' | 'settings' | 'upload' | 'close' | 'file' | 'chart' | 'enter' | 'mail' | 'lock' | 'download' | 'dots' | 'down' | 'tick' | 'pen' | 'bin' | 'help' | 'chat'

const paths: Record<IconName, React.ReactNode> = {
  document: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M12 11.5v5M9.5 14h5"/></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  card: <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
  upload: <><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></>,
  close: <path d="M5 5l14 14M19 5 5 19"/>,
  file: <><path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"/><path d="M14 2v6h5M8 13h8M8 17h6"/></>,
  chart: <><path d="M4 5v14h17M8.5 19v-9M13 19v-5.500M17.500 19v-3"/></>,
  enter: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M4 12h11m-4-4 4 4-4 4"/>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></>,
  download: <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>,
  dots: <path d="M5 12h.01M12 12h.01M19 12h.01"/>,
  down: <path d="m6 9 6 6 6-6"/>,
  tick: <path d="m5 12.5 4.5 4.5L19 7.5"/>,
  pen: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Zm9.5-13.5 4 4"/>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.500 9.300a2.600 2.600 0 1 1 3.700 2.400c-.8.4-1.200.9-1.200 1.800M12 16.600v.1"/></>,
  chat: <path d="M4 20l1.300-4A8 8 0 1 1 8.300 19ZM8.500 10.500h7M8.500 13.500h4.500"/>,
  bin: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/>,
}
export function Icon({ name, size = 17 }: { name: IconName, size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
