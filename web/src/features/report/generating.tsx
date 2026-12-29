import { useEffect, useRef, useState } from 'react'
import type { Report, ReportStatus } from '../../../../contracts/v2/types'
import { notStarted } from './waiting'
import './generating.css'

// The backend tells the step, not a percentage. The number is an estimate from the step and the time since the upload:
// it slows down near the end of each step, never goes back, and reaches 100 only when the report is there.
const steps: Partial<Record<ReportStatus, { label: string, from: number, to: number, seconds: number }>> = {
  queued: { label: 'Waiting to start', from: 1, to: 8, seconds: 20 },
  reading: { label: 'Reading transactions', from: 8, to: 72, seconds: 25 },
  learning_format: { label: 'Learning this layout', from: 30, to: 78, seconds: 150 },
  building_report: { label: 'Building summary', from: 78, to: 97, seconds: 12 },
}

export default function Generating({ report, onBack, onList }: { report: Report, onBack: () => void, onList: () => void }) {
  const step = steps[report.status]
  const began = useRef({ status: report.status, at: Date.now() })
  const shown = useRef(0)
  const [, tick] = useState(0)
  useEffect(() => { const timer = setInterval(() => tick(count => count + 1), 400); return () => clearInterval(timer) }, [])
  if (began.current.status !== report.status) began.current = { status: report.status, at: Date.now() }
  if (step) {
    const seconds = (Date.now() - began.current.at) / 1000
    shown.current = Math.max(shown.current, Math.round(step.from + (step.to - step.from) * (1 - Math.exp(-seconds / step.seconds))))
  } else shown.current = 100
  const percent = shown.current
  const label = step?.label ?? 'Opening your report'

  return <section className="generating" aria-labelledby="generating-title">
    <div className="page-crumbs"><button onClick={onList}>Workspaces</button><span> / </span><button className="current" onClick={onBack}>{report.workspaceName}</button></div>
    {notStarted(report) ? <div className="generating-card report-note" role="status"><h1 id="generating-title">Your report has not started yet</h1><p>This is taking longer than usual. It will start by itself.</p></div>
    : <div className="generating-card">
      <div className="generating-head"><h1 id="generating-title">Generating your report</h1><span role="status">{label}</span></div>
      <Dots/>
      <div className="generating-progress"><div className="generating-bar" role="progressbar" aria-labelledby="generating-title" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={{ width: `${percent}%` }}/></div><strong>{percent}%</strong></div>
    </div>}
    <p>You can leave this page.</p>
  </section>
}

const COLUMNS = 22, ROWS = 12
function Dots() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current!
    const pen = element.getContext('2d')
    if (!pen) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const colour = getComputedStyle(element).color
    let frame = 0
    const draw = (time: number) => {
      const scale = window.devicePixelRatio || 1
      const width = element.clientWidth, height = element.clientHeight
      if (element.width !== Math.round(width * scale) || element.height !== Math.round(height * scale)) { element.width = Math.round(width * scale); element.height = Math.round(height * scale) }
      pen.setTransform(scale, 0, 0, scale, 0, 0)
      pen.clearRect(0, 0, width, height)
      pen.fillStyle = colour
      const gapX = width / COLUMNS, gapY = height / ROWS, biggest = Math.min(gapX, gapY) * .21
      const t = still ? 2 : time / 1100
      for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
        const wave = Math.sin(column * .42 + t) + Math.sin(row * .55 - t * .7) + Math.sin((column + row) * .33 + t * .5) + Math.sin(Math.hypot(column - 11, row - 6) * .55 - t * 1.1)
        const strength = Math.min(1, Math.max(0, (wave + .4) / 2.8)) ** 1.4
        pen.globalAlpha = .28 + strength * .62
        pen.beginPath()
        pen.arc((column + .5) * gapX, (row + .5) * gapY, biggest * (.2 + strength * .8), 0, Math.PI * 2)
        pen.fill()
      }
      if (!still) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <canvas ref={canvas} className="generating-dots" aria-hidden="true"/>
}
