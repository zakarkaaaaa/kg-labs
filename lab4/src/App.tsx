import { useMemo, useState } from 'react'
import { ClippingCanvas } from './components/ClippingCanvas.tsx'
import { fmtPt, isConvexPolygon, rectToPolygon } from './core/geometry.ts'
import { clipMidpoint } from './core/midpoint.ts'
import { parseLab4Input } from './core/parser.ts'
import { SCENE_PRESETS } from './core/presets.ts'
import { clipSutherlandHodgman } from './core/sutherlandHodgman.ts'
import type {
  Point,
  PolygonClipResult,
  SegmentClipResult,
} from './core/types.ts'

type VariantAlgorithm = 'midpoint' | 'sutherland-hodgman'

function pointsToText(pts: Point[]): string {
  return pts.map((p) => `${p.x} ${p.y}`).join('\n')
}

function parsePointsText(text: string): Point[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(/[\s,;]+/).map(Number))
    .filter((arr) => arr.length >= 2 && Number.isFinite(arr[0]) && Number.isFinite(arr[1]))
    .map(([x, y]) => ({ x, y }))
}

const STATUS_LABEL: Record<'accepted' | 'clipped' | 'rejected', string> = {
  accepted: 'Принят',
  clipped: 'Отсечён',
  rejected: 'Отброшен',
}

const STATUS_CLASS: Record<'accepted' | 'clipped' | 'rejected', string> = {
  accepted: 'text-emerald-700',
  clipped: 'text-blue-700',
  rejected: 'text-slate-400',
}

export default function App() {
  const initialPreset = SCENE_PRESETS[0]
  const [algorithm, setAlgorithm] = useState<VariantAlgorithm>('midpoint')
  const [presetId, setPresetId] = useState<string>(initialPreset.id)
  const [inputText, setInputText] = useState<string>(initialPreset.inputText)
  const [subjectPolyText, setSubjectPolyText] = useState<string>(
    pointsToText(initialPreset.subjectPolygon)
  )
  const [clipPolyText, setClipPolyText] = useState<string>(
    pointsToText(initialPreset.clipPolygon)
  )
  const [useRectClipper, setUseRectClipper] = useState<boolean>(false)
  const [midpointEps, setMidpointEps] = useState<number>(0.01)
  const [selectedSegmentId, setSelectedSegmentId] = useState<number | null>(null)
  const [fitTrigger, setFitTrigger] = useState<number>(0)

  const parsed = useMemo(() => parseLab4Input(inputText), [inputText])
  const subjectPolygon = useMemo(() => parsePointsText(subjectPolyText), [subjectPolyText])
  const convexClipPolygon = useMemo(() => parsePointsText(clipPolyText), [clipPolyText])
  const clipPolygonConvexValid = useMemo(
    () => isConvexPolygon(convexClipPolygon),
    [convexClipPolygon]
  )

  const isPolygonMode = algorithm === 'sutherland-hodgman'

  const activeClipPolygon = useMemo(
    () => (isPolygonMode && useRectClipper ? rectToPolygon(parsed.rect) : convexClipPolygon),
    [isPolygonMode, useRectClipper, parsed.rect, convexClipPolygon]
  )

  const segmentResults: SegmentClipResult[] = useMemo(() => {
    if (isPolygonMode) return []
    return parsed.segments.map((seg) => clipMidpoint(seg, parsed.rect, midpointEps))
  }, [isPolygonMode, parsed.segments, parsed.rect, midpointEps])

  const polygonResult: PolygonClipResult | null = useMemo(() => {
    if (!isPolygonMode) return null
    return clipSutherlandHodgman(subjectPolygon, activeClipPolygon)
  }, [isPolygonMode, subjectPolygon, activeClipPolygon])

  const handleAlgorithmChange = (next: VariantAlgorithm) => {
    setAlgorithm(next)
    setSelectedSegmentId(null)
    setFitTrigger((t) => t + 1)
  }

  const handlePresetChange = (id: string) => {
    const found = SCENE_PRESETS.find((p) => p.id === id)
    if (!found) return
    setPresetId(id)
    setInputText(found.inputText)
    setSubjectPolyText(pointsToText(found.subjectPolygon))
    setClipPolyText(pointsToText(found.clipPolygon))
    setSelectedSegmentId(null)
    setFitTrigger((t) => t + 1)
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPresetId('custom')
        setInputText(reader.result)
        setSelectedSegmentId(null)
        setFitTrigger((t) => t + 1)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleDownloadSample = () => {
    const blob = new Blob([inputText], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'lab4_input.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-[1360px] px-4 py-5 md:px-6">
        {/* Header */}
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Лабораторная работа 4 — Алгоритмы отсечения
            </h1>
            <p className="text-sm text-slate-500">
              Вариант 3: алгоритм средней точки и отсечение выпуклого многоугольника
            </p>
          </div>
          <a
            href="../"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            ← Все работы
          </a>
        </header>

        {/* Main Layout */}
        <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* Controls */}
          <aside className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
            <div>
              <div className="mb-1.5 text-sm font-medium text-slate-700">Алгоритм</div>
              <div className="grid gap-2">
                <button
                  type="button"
                  onClick={() => handleAlgorithmChange('midpoint')}
                  className={`rounded-md border px-3 py-2 text-left text-sm transition ${
                    !isPolygonMode
                      ? 'border-blue-600 bg-blue-50 font-medium text-blue-900'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Часть 1 — Алгоритм средней точки
                </button>
                <button
                  type="button"
                  onClick={() => handleAlgorithmChange('sutherland-hodgman')}
                  className={`rounded-md border px-3 py-2 text-left text-sm transition ${
                    isPolygonMode
                      ? 'border-blue-600 bg-blue-50 font-medium text-blue-900'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Часть 2 — Сазерленд–Ходжмен
                </button>
              </div>
            </div>

            {!isPolygonMode && (
              <div>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <label htmlFor="eps-range" className="font-medium text-slate-700">
                    Точность ε
                  </label>
                  <span className="font-mono text-slate-600">{midpointEps}</span>
                </div>
                <input
                  id="eps-range"
                  type="range"
                  min={0.001}
                  max={0.5}
                  step={0.001}
                  value={midpointEps}
                  onChange={(e) => setMidpointEps(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            )}

            <div className="border-t border-slate-200 pt-4">
              <label
                htmlFor="preset-select"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Тестовый набор
              </label>
              <select
                id="preset-select"
                value={presetId}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {SCENE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                {presetId === 'custom' && (
                  <option value="custom">Пользовательские данные</option>
                )}
              </select>

              <div className="mt-2 flex gap-2">
                <label className="flex-1 cursor-pointer rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-center text-sm text-slate-700 hover:bg-slate-100">
                  Открыть .txt
                  <input
                    type="file"
                    accept=".txt,.dat,.in"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleDownloadSample}
                  className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                >
                  Скачать .txt
                </button>
              </div>
            </div>

            {!isPolygonMode ? (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor="input-text"
                    className="text-sm font-medium text-slate-700"
                  >
                    Входные данные
                  </label>
                  <span className="font-mono text-xs text-slate-500">
                    отрезков: {parsed.segments.length}
                  </span>
                </div>
                <p className="mb-1.5 text-xs text-slate-500">
                  Формат: число n, затем n строк «x1 y1 x2 y2», последняя строка — окно
                  «Xmin Ymin Xmax Ymax».
                </p>
                <textarea
                  id="input-text"
                  value={inputText}
                  onChange={(e) => {
                    setPresetId('custom')
                    setInputText(e.target.value)
                  }}
                  rows={9}
                  spellCheck={false}
                  className="w-full rounded-md border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
                {parsed.warnings.length > 0 && (
                  <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                    {parsed.warnings.map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="subject-poly"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Отсекаемый многоугольник (x y)
                  </label>
                  <textarea
                    id="subject-poly"
                    value={subjectPolyText}
                    onChange={(e) => setSubjectPolyText(e.target.value)}
                    rows={6}
                    spellCheck={false}
                    className="w-full rounded-md border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={useRectClipper}
                    onChange={(e) => setUseRectClipper(e.target.checked)}
                  />
                  <span>Отсекать прямоугольным окном из файла</span>
                </label>

                {!useRectClipper && (
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label
                        htmlFor="clip-poly"
                        className="text-sm font-medium text-slate-700"
                      >
                        Выпуклый отсекатель (x y)
                      </label>
                      <span
                        className={`text-xs font-medium ${
                          clipPolygonConvexValid ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {clipPolygonConvexValid ? 'Выпуклый' : 'Невыпуклый'}
                      </span>
                    </div>
                    <textarea
                      id="clip-poly"
                      value={clipPolyText}
                      onChange={(e) => setClipPolyText(e.target.value)}
                      rows={5}
                      spellCheck={false}
                      className="w-full rounded-md border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </aside>

          {/* Canvas & Results */}
          <main className="space-y-4">
            <ClippingCanvas
              algorithm={algorithm}
              rect={parsed.rect}
              clipPolygon={activeClipPolygon}
              useRectClipper={useRectClipper}
              segmentResults={segmentResults}
              polygonResult={polygonResult}
              selectedSegmentId={selectedSegmentId}
              fitTrigger={fitTrigger}
            />

            <section className="rounded-lg border border-slate-200 bg-white p-4">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                {isPolygonMode ? 'Результат отсечения многоугольника' : 'Результаты отсечения'}
              </h2>

              {!isPolygonMode ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-medium">№</th>
                        <th className="py-2 pr-3 font-medium">Исходный отрезок</th>
                        <th className="py-2 pr-3 font-medium">Видимая часть</th>
                        <th className="py-2 font-medium">Статус</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {segmentResults.map((res) => {
                        const selected = selectedSegmentId === res.segmentId
                        return (
                          <tr
                            key={res.segmentId}
                            onClick={() =>
                              setSelectedSegmentId(selected ? null : res.segmentId)
                            }
                            className={`cursor-pointer ${
                              selected ? 'bg-blue-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2 pr-3 text-slate-500">#{res.segmentId}</td>
                            <td className="py-2 pr-3 text-slate-800">
                              {fmtPt(res.original.p1)} → {fmtPt(res.original.p2)}
                            </td>
                            <td className="py-2 pr-3 text-slate-900">
                              {res.clipped
                                ? `${fmtPt(res.clipped[0])} → ${fmtPt(res.clipped[1])}`
                                : '—'}
                            </td>
                            <td className={`py-2 font-sans font-medium ${STATUS_CLASS[res.status]}`}>
                              {STATUS_LABEL[res.status]}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : polygonResult && polygonResult.clipped.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs text-slate-600">
                    Статус:{' '}
                    <span className={`font-medium ${STATUS_CLASS[polygonResult.status]}`}>
                      {STATUS_LABEL[polygonResult.status]}
                    </span>
                    , вершин: {polygonResult.clipped.length}
                  </p>
                  <div className="flex flex-wrap gap-2 font-mono text-xs">
                    {polygonResult.clipped.map((p, idx) => (
                      <span
                        key={idx}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-slate-800"
                      >
                        V{idx + 1}: {fmtPt(p)}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">Многоугольник полностью отброшен.</p>
              )}
            </section>
          </main>
        </div>
      </div>
    </div>
  )
}
