import { useCallback, useEffect, useRef, useState } from 'react'
import { fmtNum, rectToPolygon } from '../core/geometry.ts'
import type {
  AlgorithmId,
  Point,
  PolygonClipResult,
  Rect,
  SegmentClipResult,
} from '../core/types.ts'

interface ClippingCanvasProps {
  algorithm: AlgorithmId
  rect: Rect
  clipPolygon: Point[]
  useRectClipper: boolean
  segmentResults: SegmentClipResult[]
  polygonResult: PolygonClipResult | null
  selectedSegmentId: number | null
  fitTrigger: number
}

interface ViewState {
  centerX: number
  centerY: number
  scale: number
}

function niceStep(rawStep: number): number {
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const norm = rawStep / pow
  if (norm <= 1.5) return 1 * pow
  if (norm <= 3.5) return 2 * pow
  if (norm <= 7.5) return 5 * pow
  return 10 * pow
}

export function ClippingCanvas({
  algorithm,
  rect,
  clipPolygon,
  useRectClipper,
  segmentResults,
  polygonResult,
  selectedSegmentId,
  fitTrigger,
}: ClippingCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [size, setSize] = useState({ width: 760, height: 500 })
  const [view, setView] = useState<ViewState>({ centerX: 5, centerY: 5, scale: 36 })
  const [cursorWorld, setCursorWorld] = useState<Point | null>(null)
  const hasFittedRef = useRef(false)
  const dragRef = useRef<{
    active: boolean
    startX: number
    startY: number
    origCX: number
    origCY: number
  }>({ active: false, startX: 0, startY: 0, origCX: 0, origCY: 0 })

  const isPolygonMode = algorithm === 'sutherland-hodgman'
  const isConvexClipper =
    algorithm === 'cyrus-beck' || (isPolygonMode && !useRectClipper)

  const computeAutoFit = useCallback(
    (w: number, h: number): ViewState => {
      const pts: Point[] = []
      if (isConvexClipper) {
        pts.push(...clipPolygon)
      } else {
        pts.push(...rectToPolygon(rect))
      }

      if (isPolygonMode && polygonResult) {
        pts.push(...polygonResult.original)
      } else {
        for (const r of segmentResults) {
          pts.push(r.original.p1, r.original.p2)
        }
      }

      if (pts.length === 0) {
        return { centerX: 5, centerY: 5, scale: 36 }
      }

      let minX = Infinity
      let maxX = -Infinity
      let minY = Infinity
      let maxY = -Infinity
      for (const p of pts) {
        if (p.x < minX) minX = p.x
        if (p.x > maxX) maxX = p.x
        if (p.y < minY) minY = p.y
        if (p.y > maxY) maxY = p.y
      }
      minX = Math.min(minX, 0)
      minY = Math.min(minY, 0)
      maxX = Math.max(maxX, 0)
      maxY = Math.max(maxY, 0)

      const spanX = Math.max(maxX - minX, 2)
      const spanY = Math.max(maxY - minY, 2)
      const pad = 0.78
      const scale = Math.min((w * pad) / spanX, (h * pad) / spanY)

      return {
        centerX: (minX + maxX) / 2,
        centerY: (minY + maxY) / 2,
        scale: Math.max(0.2, Math.min(scale, 160)),
      }
    },
    [clipPolygon, isConvexClipper, isPolygonMode, polygonResult, rect, segmentResults]
  )

  const autoFitRef = useRef(computeAutoFit)
  autoFitRef.current = computeAutoFit

  const resetView = useCallback(() => {
    setView(autoFitRef.current(size.width, size.height))
  }, [size.width, size.height])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width))
        const h = Math.max(340, Math.floor(entry.contentRect.height))
        setSize({ width: w, height: h })
        if (!hasFittedRef.current) {
          hasFittedRef.current = true
          setView(autoFitRef.current(w, h))
        }
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!hasFittedRef.current) return
    setView(autoFitRef.current(size.width, size.height))
  }, [fitTrigger, size.width, size.height])

  const toScreen = useCallback(
    (p: Point): Point => ({
      x: size.width / 2 + (p.x - view.centerX) * view.scale,
      y: size.height / 2 - (p.y - view.centerY) * view.scale,
    }),
    [size.width, size.height, view]
  )

  const toWorld = useCallback(
    (sx: number, sy: number): Point => ({
      x: view.centerX + (sx - size.width / 2) / view.scale,
      y: view.centerY - (sy - size.height / 2) / view.scale,
    }),
    [size.width, size.height, view]
  )

  // Non-passive wheel zoom so page scroll does not interfere
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = canvas.getBoundingClientRect()
      const mx = e.clientX - box.left
      const my = e.clientY - box.top
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
      setView((prev) => {
        const worldX = prev.centerX + (mx - size.width / 2) / prev.scale
        const worldY = prev.centerY - (my - size.height / 2) / prev.scale
        const nextScale = Math.max(0.2, Math.min(prev.scale * factor, 300))
        return {
          centerX: worldX - (mx - size.width / 2) / nextScale,
          centerY: worldY + (my - size.height / 2) / nextScale,
          scale: nextScale,
        }
      })
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [size.width, size.height])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.floor(size.width * dpr)
    canvas.height = Math.floor(size.height * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.width, size.height)

    // White canvas background
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size.width, size.height)

    const topLeft = toWorld(0, 0)
    const bottomRight = toWorld(size.width, size.height)
    const minWX = Math.min(topLeft.x, bottomRight.x)
    const maxWX = Math.max(topLeft.x, bottomRight.x)
    const minWY = Math.min(topLeft.y, bottomRight.y)
    const maxWY = Math.max(topLeft.y, bottomRight.y)

    const step = niceStep(65 / view.scale)

    // Grid
    ctx.lineWidth = 1
    ctx.strokeStyle = '#f1f5f9'
    const startX = Math.floor(minWX / step) * step
    for (let x = startX; x <= maxWX + step * 0.5; x += step) {
      const sx = Math.round(toScreen({ x, y: 0 }).x) + 0.5
      ctx.beginPath()
      ctx.moveTo(sx, 0)
      ctx.lineTo(sx, size.height)
      ctx.stroke()
    }
    const startY = Math.floor(minWY / step) * step
    for (let y = startY; y <= maxWY + step * 0.5; y += step) {
      const sy = Math.round(toScreen({ x: 0, y }).y) + 0.5
      ctx.beginPath()
      ctx.moveTo(0, sy)
      ctx.lineTo(size.width, sy)
      ctx.stroke()
    }

    // Axes
    const origin = toScreen({ x: 0, y: 0 })
    ctx.strokeStyle = '#64748b'
    ctx.lineWidth = 1.25

    if (origin.y >= -20 && origin.y <= size.height + 20) {
      ctx.beginPath()
      ctx.moveTo(0, origin.y)
      ctx.lineTo(size.width, origin.y)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(size.width - 9, origin.y - 4)
      ctx.lineTo(size.width - 2, origin.y)
      ctx.lineTo(size.width - 9, origin.y + 4)
      ctx.stroke()
      ctx.font = '600 12px "Inter Variable", sans-serif'
      ctx.fillStyle = '#334155'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'bottom'
      ctx.fillText('X', size.width - 8, Math.max(18, origin.y - 6))
    }

    if (origin.x >= -20 && origin.x <= size.width + 20) {
      ctx.beginPath()
      ctx.moveTo(origin.x, size.height)
      ctx.lineTo(origin.x, 0)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(origin.x - 4, 9)
      ctx.lineTo(origin.x, 2)
      ctx.lineTo(origin.x + 4, 9)
      ctx.stroke()
      ctx.font = '600 12px "Inter Variable", sans-serif'
      ctx.fillStyle = '#334155'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillText('Y', Math.min(size.width - 16, origin.x + 7), 6)
    }

    // Axis ticks
    ctx.font = '11px "JetBrains Mono Variable", monospace'
    ctx.fillStyle = '#64748b'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    const clampedAxisY = Math.max(8, Math.min(size.height - 18, origin.y + 5))
    for (let x = startX; x <= maxWX + step * 0.5; x += step) {
      if (Math.abs(x) < step * 1e-4) continue
      const sx = toScreen({ x, y: 0 }).x
      if (sx < 24 || sx > size.width - 24) continue
      ctx.fillText(fmtNum(x, 2), sx, clampedAxisY)
    }

    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    const clampedAxisX = Math.max(36, Math.min(size.width - 8, origin.x - 6))
    for (let y = startY; y <= maxWY + step * 0.5; y += step) {
      if (Math.abs(y) < step * 1e-4) continue
      const sy = toScreen({ x: 0, y }).y
      if (sy < 18 || sy > size.height - 18) continue
      ctx.fillText(fmtNum(y, 2), clampedAxisX, sy)
    }

    // 1. Clipper window / polygon (blue)
    const clipVerts = isConvexClipper ? clipPolygon : rectToPolygon(rect)
    if (clipVerts.length >= 3) {
      ctx.save()
      ctx.beginPath()
      clipVerts.forEach((p, i) => {
        const sp = toScreen(p)
        if (i === 0) ctx.moveTo(sp.x, sp.y)
        else ctx.lineTo(sp.x, sp.y)
      })
      ctx.closePath()
      ctx.fillStyle = 'rgba(37, 99, 235, 0.08)'
      ctx.fill()
      ctx.strokeStyle = '#2563eb'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.restore()
    }

    // 2. Original & visible clipped shapes
    if (isPolygonMode && polygonResult) {
      if (polygonResult.original.length >= 3) {
        ctx.save()
        ctx.beginPath()
        polygonResult.original.forEach((p, i) => {
          const sp = toScreen(p)
          if (i === 0) ctx.moveTo(sp.x, sp.y)
          else ctx.lineTo(sp.x, sp.y)
        })
        ctx.closePath()
        ctx.setLineDash([6, 4])
        ctx.strokeStyle = '#d97706'
        ctx.lineWidth = 1.75
        ctx.stroke()
        ctx.restore()

        for (const p of polygonResult.original) {
          const sp = toScreen(p)
          ctx.beginPath()
          ctx.arc(sp.x, sp.y, 3, 0, Math.PI * 2)
          ctx.fillStyle = '#d97706'
          ctx.fill()
        }
      }

      if (polygonResult.clipped.length >= 3) {
        ctx.save()
        ctx.beginPath()
        polygonResult.clipped.forEach((p, i) => {
          const sp = toScreen(p)
          if (i === 0) ctx.moveTo(sp.x, sp.y)
          else ctx.lineTo(sp.x, sp.y)
        })
        ctx.closePath()
        ctx.fillStyle = 'rgba(5, 150, 105, 0.2)'
        ctx.fill()
        ctx.strokeStyle = '#059669'
        ctx.lineWidth = 2.5
        ctx.stroke()
        ctx.restore()

        for (const p of polygonResult.clipped) {
          const sp = toScreen(p)
          ctx.fillStyle = '#059669'
          ctx.fillRect(sp.x - 3, sp.y - 3, 6, 6)
        }
      }
    } else {
      const placedLabels: Point[] = []

      for (const res of segmentResults) {
        const isSelected = selectedSegmentId === res.segmentId
        const s1 = toScreen(res.original.p1)
        const s2 = toScreen(res.original.p2)

        // Original segment (amber dashed)
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(s1.x, s1.y)
        ctx.lineTo(s2.x, s2.y)
        ctx.setLineDash([6, 4])
        ctx.strokeStyle = isSelected ? '#b45309' : 'rgba(217, 119, 6, 0.7)'
        ctx.lineWidth = isSelected ? 2.25 : 1.5
        ctx.stroke()
        ctx.restore()

        for (const sp of [s1, s2]) {
          ctx.beginPath()
          ctx.arc(sp.x, sp.y, 2.8, 0, Math.PI * 2)
          ctx.fillStyle = '#d97706'
          ctx.fill()
        }

        // Clipped visible part (emerald solid)
        if (res.clipped) {
          const c1 = toScreen(res.clipped[0])
          const c2 = toScreen(res.clipped[1])
          ctx.save()
          ctx.beginPath()
          ctx.moveTo(c1.x, c1.y)
          ctx.lineTo(c2.x, c2.y)
          ctx.strokeStyle = '#059669'
          ctx.lineWidth = isSelected ? 4 : 2.75
          ctx.stroke()
          ctx.restore()

          for (const cp of [c1, c2]) {
            ctx.fillStyle = '#059669'
            ctx.fillRect(cp.x - 3, cp.y - 3, 6, 6)
          }
        }

        // Segment label placed near the start with collision avoidance
        const dx = s2.x - s1.x
        const dy = s2.y - s1.y
        const len = Math.hypot(dx, dy) || 1
        const nx = -dy / len
        const ny = dx / len
        const candidates = [0.18, 0.82, 0.35, 0.65, 0.5]
        let labelPos = { x: s1.x + dx * 0.18 + nx * 10, y: s1.y + dy * 0.18 + ny * 10 }
        for (const t of candidates) {
          const px = s1.x + dx * t + nx * 10
          const py = s1.y + dy * t + ny * 10
          const collides = placedLabels.some((p) => Math.hypot(p.x - px, p.y - py) < 22)
          if (!collides) {
            labelPos = { x: px, y: py }
            break
          }
        }
        placedLabels.push(labelPos)

        ctx.save()
        ctx.font = '600 11px "JetBrains Mono Variable", monospace'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.lineWidth = 3
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)'
        ctx.strokeText(`#${res.segmentId}`, labelPos.x, labelPos.y)
        ctx.fillStyle = isSelected ? '#0f172a' : '#475569'
        ctx.fillText(`#${res.segmentId}`, labelPos.x, labelPos.y)
        ctx.restore()
      }
    }
  }, [
    size,
    view,
    rect,
    clipPolygon,
    isConvexClipper,
    isPolygonMode,
    segmentResults,
    polygonResult,
    selectedSegmentId,
    toScreen,
    toWorld,
  ])

  const zoomBy = (factor: number) => {
    setView((prev) => ({
      ...prev,
      scale: Math.max(0.2, Math.min(prev.scale * factor, 300)),
    }))
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origCX: view.centerX,
      origCY: view.centerY,
    }
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - box.left
    const my = e.clientY - box.top
    setCursorWorld(toWorld(mx, my))

    if (!dragRef.current.active) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    setView((prev) => ({
      ...prev,
      centerX: dragRef.current.origCX - dx / prev.scale,
      centerY: dragRef.current.origCY + dy / prev.scale,
    }))
  }

  const handleMouseUp = () => {
    dragRef.current.active = false
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-700">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-[2px] border-2 border-blue-600 bg-blue-600/10" />
            Отсекающее окно
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-amber-600" />
            Исходные
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-emerald-600" />
            Видимые части
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="mr-2 hidden font-mono text-slate-500 sm:inline">
            {cursorWorld
              ? `x: ${fmtNum(cursorWorld.x, 2)}, y: ${fmtNum(cursorWorld.y, 2)}`
              : 'Колесо — масштаб, перетаскивание — сдвиг'}
          </span>
          <button
            type="button"
            onClick={() => zoomBy(1.25)}
            aria-label="Увеличить масштаб"
            className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-slate-700 hover:bg-slate-100"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => zoomBy(1 / 1.25)}
            aria-label="Уменьшить масштаб"
            className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-slate-700 hover:bg-slate-100"
          >
            −
          </button>
          <button
            type="button"
            onClick={resetView}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-100"
          >
            Сбросить вид
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div ref={containerRef} className="h-[460px] w-full lg:h-[520px]">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            handleMouseUp()
            setCursorWorld(null)
          }}
          className="block h-full w-full cursor-grab active:cursor-grabbing"
        />
      </div>
    </div>
  )
}
