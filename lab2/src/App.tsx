import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ImageCompare } from './components/ImageCompare';
import type { ViewMode } from './components/ImageCompare';
import { CanvasImage } from './components/ImageCompare';
import { HistogramView } from './components/HistogramView';
import { TheoryView } from './components/TheoryView';

import { computeHistograms, computeStats } from './utils/histogram';
import {
  applyLinearContrast,
  applyHistogramEqualizationRGB,
  applyHistogramEqualizationHSV,
} from './utils/contrast';
import type { Kernel3x3 } from './utils/convolution';
import {
  PRESET_KERNELS,
  applyConvolution,
  applyTunableSharpen,
  applyUnsharpMask,
} from './utils/convolution';

import './App.css';

type ActiveTab = 'contrast' | 'sharpen' | 'compare' | 'theory';
type ContrastMethod = 'linear' | 'equalizeHsv' | 'equalizeRgb';
type SharpenMode = 'preset' | 'tunable' | 'unsharp' | 'custom';
type CompareGroup = 'contrast' | 'sharpen';

interface SampleItem {
  id: string;
  label: string;
  url: string;
  defaultTab: 'contrast' | 'sharpen';
}

const SAMPLES: SampleItem[] = [
  { id: 'low_contrast', label: 'low_contrast', url: './samples/low_contrast.bmp', defaultTab: 'contrast' },
  { id: 'dark_night', label: 'dark_night', url: './samples/dark_night.bmp', defaultTab: 'contrast' },
  { id: 'colorful', label: 'colorful', url: './samples/colorful.bmp', defaultTab: 'contrast' },
  { id: 'blurry_details', label: 'blurry_details', url: './samples/blurry_details.bmp', defaultTab: 'sharpen' },
];

export const App: React.FC = () => {
  const [originalImage, setOriginalImage] = useState<ImageData | null>(null);
  const [selectedSampleId, setSelectedSampleId] = useState<string>('low_contrast');
  const [activeTab, setActiveTab] = useState<ActiveTab>('contrast');
  const [viewMode, setViewMode] = useState<ViewMode>('split');

  // Contrast
  const [contrastMethod, setContrastMethod] = useState<ContrastMethod>('linear');
  const [clipPercent, setClipPercent] = useState<number>(1.0);
  const [perChannelLinear, setPerChannelLinear] = useState<boolean>(false);

  // Sharpen
  const [sharpenMode, setSharpenMode] = useState<SharpenMode>('preset');
  const [selectedPresetKey, setSelectedPresetKey] = useState<string>('sharpenStrong');
  const [tunableStrength, setTunableStrength] = useState<number>(1.0);
  const [unsharpAmount, setUnsharpAmount] = useState<number>(1.5);
  const [unsharpThreshold, setUnsharpThreshold] = useState<number>(0);
  const [customKernel, setCustomKernel] = useState<Kernel3x3>([
    [-1, -1, -1],
    [-1, 9, -1],
    [-1, -1, -1],
  ]);
  const [customDivisor, setCustomDivisor] = useState<number>(1);
  const [customOffset, setCustomOffset] = useState<number>(0);

  // Compare
  const [compareGroup, setCompareGroup] = useState<CompareGroup>('contrast');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadImageFromUrl = useCallback((url: string) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        setOriginalImage(ctx.getImageData(0, 0, img.width, img.height));
      }
    };
    img.src = url;
  }, []);

  useEffect(() => {
    loadImageFromUrl(SAMPLES[0].url);
  }, [loadImageFromUrl]);

  const handleSelectSample = (sample: SampleItem) => {
    setSelectedSampleId(sample.id);
    loadImageFromUrl(sample.url);
    if (activeTab !== 'compare' && activeTab !== 'theory') {
      setActiveTab(sample.defaultTab);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedSampleId('custom');
        loadImageFromUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const processedImage = useMemo(() => {
    if (!originalImage) return null;

    if (activeTab === 'contrast') {
      if (contrastMethod === 'linear') {
        return applyLinearContrast(originalImage, clipPercent, perChannelLinear);
      }
      if (contrastMethod === 'equalizeHsv') {
        return applyHistogramEqualizationHSV(originalImage);
      }
      return applyHistogramEqualizationRGB(originalImage);
    }

    if (activeTab === 'sharpen') {
      if (sharpenMode === 'preset') {
        const preset = PRESET_KERNELS[selectedPresetKey] || PRESET_KERNELS.sharpenStrong;
        return applyConvolution(originalImage, preset.kernel, preset.divisor, preset.offset);
      }
      if (sharpenMode === 'tunable') {
        return applyTunableSharpen(originalImage, tunableStrength);
      }
      if (sharpenMode === 'unsharp') {
        return applyUnsharpMask(originalImage, unsharpAmount, unsharpThreshold);
      }
      return applyConvolution(originalImage, customKernel, customDivisor || 1, customOffset);
    }

    return originalImage;
  }, [
    originalImage,
    activeTab,
    contrastMethod,
    clipPercent,
    perChannelLinear,
    sharpenMode,
    selectedPresetKey,
    tunableStrength,
    unsharpAmount,
    unsharpThreshold,
    customKernel,
    customDivisor,
    customOffset,
  ]);

  const compareItems = useMemo(() => {
    if (!originalImage || activeTab !== 'compare') return [];
    const total = originalImage.width * originalImage.height;
    const buildItem = (label: string, note: string, data: ImageData) => {
      const h = computeHistograms(data);
      const stats = computeStats(h.luminance, total);
      return { label, note, data, stats };
    };

    if (compareGroup === 'contrast') {
      return [
        buildItem('Оригинал', 'Исходное изображение без обработки.', originalImage),
        buildItem(
          `Линейное (${clipPercent.toFixed(1)}%)`,
          'Растягивает диапазон [I_min..I_max] → [0..255], сохраняя форму гистограммы.',
          applyLinearContrast(originalImage, clipPercent, false)
        ),
        buildItem(
          'Эквализация HSV (V)',
          'Выравнивает только яркость V — цветовой тон H и насыщенность S не искажаются.',
          applyHistogramEqualizationHSV(originalImage)
        ),
        buildItem(
          'Эквализация RGB',
          'Независимое выравнивание R, G, B нарушает их пропорцию и вызывает сдвиг цветов.',
          applyHistogramEqualizationRGB(originalImage)
        ),
      ];
    }
    return [
      buildItem('Оригинал', 'Исходное изображение до фильтрации.', originalImage),
      buildItem(
        'Лапласиан (контуры)',
        'Чистый высокочастотный фильтр ∇²f: выделяет только перепады яркости.',
        applyConvolution(
          originalImage,
          PRESET_KERNELS.laplacianEdges.kernel,
          PRESET_KERNELS.laplacianEdges.divisor,
          PRESET_KERNELS.laplacianEdges.offset
        )
      ),
      buildItem(
        'Резкость 3×3 (8-связн.)',
        'f − ∇²f с ядром [-1..9..-1]: усиливает границы по всем 8 направлениям.',
        applyConvolution(
          originalImage,
          PRESET_KERNELS.sharpenStrong.kernel,
          PRESET_KERNELS.sharpenStrong.divisor,
          PRESET_KERNELS.sharpenStrong.offset
        )
      ),
      buildItem(
        'Unsharp Mask',
        'I + 1.5·(I − Gauss5×5) с порогом 2: чёткие контуры без усиления шума.',
        applyUnsharpMask(originalImage, 1.5, 2)
      ),
    ];
  }, [originalImage, activeTab, compareGroup, clipPercent]);

  const beforeHist = useMemo(() => (originalImage ? computeHistograms(originalImage) : null), [originalImage]);
  const afterHist = useMemo(() => (processedImage ? computeHistograms(processedImage) : null), [processedImage]);

  const activePreset = PRESET_KERNELS[selectedPresetKey] || PRESET_KERNELS.sharpenStrong;

  const updateKernelCell = (r: number, c: number, val: string) => {
    const num = Number(val);
    if (Number.isNaN(num)) return;
    setCustomKernel((prev) => {
      const next = prev.map((row) => [...row]) as Kernel3x3;
      next[r][c] = num;
      return next;
    });
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          <a href="../index.html" className="back-link" title="Назад">
            ←
          </a>
          <span className="brand">LAB 02 · В3</span>
          <div className="tabs">
            <button
              className={`tab-btn ${activeTab === 'contrast' ? 'active' : ''}`}
              onClick={() => setActiveTab('contrast')}
            >
              Контраст
            </button>
            <button
              className={`tab-btn ${activeTab === 'sharpen' ? 'active' : ''}`}
              onClick={() => setActiveTab('sharpen')}
            >
              Резкость
            </button>
            <button
              className={`tab-btn ${activeTab === 'compare' ? 'active' : ''}`}
              onClick={() => setActiveTab('compare')}
            >
              Сравнение
            </button>
            <button
              className={`tab-btn ${activeTab === 'theory' ? 'active' : ''}`}
              onClick={() => setActiveTab('theory')}
            >
              Теория
            </button>
          </div>
        </div>

        <div className="samples-bar">
          {SAMPLES.map((s) => (
            <button
              key={s.id}
              className={`sample-btn ${selectedSampleId === s.id ? 'active' : ''}`}
              onClick={() => handleSelectSample(s)}
            >
              {s.label}
            </button>
          ))}
          <button className="upload-btn" onClick={() => fileInputRef.current?.click()}>
            + Файл
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleFileUpload}
          />
        </div>
      </header>

      {activeTab === 'theory' ? (
        <TheoryView />
      ) : (
        <div className="workspace">
          <aside className="sidebar">
            {activeTab === 'contrast' && (
              <>
                <div className="section">
                  <div className="section-label">Метод</div>
                  <div className="seg-group">
                    <button
                      className={`seg-btn ${contrastMethod === 'linear' ? 'active' : ''}`}
                      onClick={() => setContrastMethod('linear')}
                    >
                      Линейное контрастирование
                    </button>
                    <button
                      className={`seg-btn ${contrastMethod === 'equalizeHsv' ? 'active' : ''}`}
                      onClick={() => setContrastMethod('equalizeHsv')}
                    >
                      Эквализация HSV (V)
                    </button>
                    <button
                      className={`seg-btn ${contrastMethod === 'equalizeRgb' ? 'active' : ''}`}
                      onClick={() => setContrastMethod('equalizeRgb')}
                    >
                      Эквализация RGB
                    </button>
                  </div>
                </div>

                {contrastMethod === 'linear' && (
                  <div className="section">
                    <div className="section-label">Параметры</div>
                    <div className="control-row">
                      <div className="control-header">
                        <span>Отсечение перцентилей</span>
                        <span className="mono-val">{clipPercent.toFixed(1)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        step={0.5}
                        value={clipPercent}
                        onChange={(e) => setClipPercent(Number(e.target.value))}
                      />
                    </div>

                    <div
                      className="toggle-row"
                      onClick={() => setPerChannelLinear((v) => !v)}
                    >
                      <span>Поканально (RGB)</span>
                      <div className={`toggle-box ${perChannelLinear ? 'on' : ''}`}>
                        <div className="toggle-knob" />
                      </div>
                    </div>
                  </div>
                )}

                <div className="section">
                  <div className="section-label">Принцип работы</div>
                  <div className="method-info">
                    {contrastMethod === 'linear' && (
                      <>
                        <div className="method-formula">
                          I&apos; = clamp((I − I_min) / (I_max − I_min) · 255)
                        </div>
                        <p>
                          Растягивает диапазон яркостей на всю шкалу [0..255], сохраняя форму
                          гистограммы. Отсечение {clipPercent.toFixed(1)}% по краям CDF игнорирует
                          единичные выбросы.
                        </p>
                      </>
                    )}
                    {contrastMethod === 'equalizeHsv' && (
                      <>
                        <div className="method-formula">
                          RGB → HSV · V&apos; = (CDF(V) − CDF_min) / (1 − CDF_min) → RGB
                        </div>
                        <p>
                          Выравнивается только компонента яркости <b>V</b>, а цветовой тон <b>H</b> и
                          насыщенность <b>S</b> остаются неизменными. Контраст растёт без смещения
                          оттенков.
                        </p>
                      </>
                    )}
                    {contrastMethod === 'equalizeRgb' && (
                      <>
                        <div className="method-formula">
                          R&apos; = T_R(R), &nbsp; G&apos; = T_G(G), &nbsp; B&apos; = T_B(B)
                        </div>
                        <p>
                          Каждый канал выравнивается по своей независимой CDF. Соотношение R:G:B
                          нарушается — на цветных фото (например, <code>colorful</code>) появляются
                          искажения оттенков.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'sharpen' && (
              <>
                <div className="section">
                  <div className="section-label">Режим</div>
                  <div className="seg-group">
                    <button
                      className={`seg-btn ${sharpenMode === 'preset' ? 'active' : ''}`}
                      onClick={() => setSharpenMode('preset')}
                    >
                      Пресет ядра
                    </button>
                    <button
                      className={`seg-btn ${sharpenMode === 'tunable' ? 'active' : ''}`}
                      onClick={() => setSharpenMode('tunable')}
                    >
                      Настраиваемая резкость
                    </button>
                    <button
                      className={`seg-btn ${sharpenMode === 'unsharp' ? 'active' : ''}`}
                      onClick={() => setSharpenMode('unsharp')}
                    >
                      Unsharp Mask
                    </button>
                    <button
                      className={`seg-btn ${sharpenMode === 'custom' ? 'active' : ''}`}
                      onClick={() => setSharpenMode('custom')}
                    >
                      Матрица 3×3
                    </button>
                  </div>
                </div>

                {sharpenMode === 'preset' && (
                  <>
                    <div className="section">
                      <div className="section-label">Ядро</div>
                      <div className="seg-group">
                        {Object.entries(PRESET_KERNELS).map(([key, item]) => (
                          <button
                            key={key}
                            className={`seg-btn ${selectedPresetKey === key ? 'active' : ''}`}
                            onClick={() => setSelectedPresetKey(key)}
                          >
                            {item.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="section">
                      <div className="section-label">Матрица и принцип работы</div>
                      <div className="method-info">
                        <div className="kernel-preview">
                          {activePreset.kernel.flat().map((v, idx) => (
                            <span
                              key={idx}
                              className={`kernel-cell ${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}`}
                            >
                              {v}
                            </span>
                          ))}
                        </div>
                        <div className="method-formula">
                          Делитель = {activePreset.divisor} · Смещение = {activePreset.offset}
                        </div>
                        <p>{activePreset.description}</p>
                      </div>
                    </div>
                  </>
                )}

                {sharpenMode === 'tunable' && (
                  <>
                    <div className="section">
                      <div className="section-label">Параметры</div>
                      <div className="control-row">
                        <div className="control-header">
                          <span>Сила w</span>
                          <span className="mono-val">{tunableStrength.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={0.05}
                          value={tunableStrength}
                          onChange={(e) => setTunableStrength(Number(e.target.value))}
                        />
                      </div>
                    </div>

                    <div className="section">
                      <div className="section-label">Принцип работы</div>
                      <div className="method-info">
                        <div className="method-formula">
                          Центр = 1 + 8w = {(1 + 8 * tunableStrength).toFixed(2)}, соседи = −{tunableStrength.toFixed(2)}
                        </div>
                        <p>
                          Сумма весов ядра всегда равна 1, поэтому средняя яркость сохраняется, а
                          контраст на границах усиливается пропорционально w.
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {sharpenMode === 'unsharp' && (
                  <>
                    <div className="section">
                      <div className="section-label">Параметры</div>
                      <div className="control-row">
                        <div className="control-header">
                          <span>Усиление k</span>
                          <span className="mono-val">{unsharpAmount.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={4}
                          step={0.1}
                          value={unsharpAmount}
                          onChange={(e) => setUnsharpAmount(Number(e.target.value))}
                        />
                      </div>
                      <div className="control-row">
                        <div className="control-header">
                          <span>Порог шума θ</span>
                          <span className="mono-val">{unsharpThreshold}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={30}
                          step={1}
                          value={unsharpThreshold}
                          onChange={(e) => setUnsharpThreshold(Number(e.target.value))}
                        />
                      </div>
                    </div>

                    <div className="section">
                      <div className="section-label">Принцип работы</div>
                      <div className="method-info">
                        <div className="method-formula">
                          M = I − Gauss5×5(I), &nbsp; I&apos; = I + k·M (если |M| ≥ θ)
                        </div>
                        <p>
                          Из оригинала вычитается размытая копия, выделяя высокочастотную маску
                          деталей M. Порог θ отсекает мелкий шум на гладких участках.
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {sharpenMode === 'custom' && (
                  <div className="section">
                    <div className="section-label">Матрица 3×3</div>
                    <div className="kernel-grid">
                      {customKernel.map((row, r) =>
                        row.map((val, c) => (
                          <input
                            key={`${r}-${c}`}
                            type="number"
                            className="kernel-input"
                            value={val}
                            onChange={(e) => updateKernelCell(r, c, e.target.value)}
                          />
                        ))
                      )}
                    </div>
                    <div className="two-col">
                      <div className="control-row">
                        <span className="section-label">Делитель</span>
                        <input
                          type="number"
                          className="kernel-input"
                          value={customDivisor}
                          onChange={(e) => setCustomDivisor(Number(e.target.value) || 1)}
                        />
                      </div>
                      <div className="control-row">
                        <span className="section-label">Смещение</span>
                        <input
                          type="number"
                          className="kernel-input"
                          value={customOffset}
                          onChange={(e) => setCustomOffset(Number(e.target.value) || 0)}
                        />
                      </div>
                    </div>
                    <div className="method-info">
                      <p>
                        Свёртка выполняется с граничным условием Clamp-to-Edge (повторение крайних
                        пикселей).
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}

            {activeTab === 'compare' && (
              <>
                <div className="section">
                  <div className="section-label">Набор</div>
                  <div className="seg-group">
                    <button
                      className={`seg-btn ${compareGroup === 'contrast' ? 'active' : ''}`}
                      onClick={() => setCompareGroup('contrast')}
                    >
                      Контрастирование
                    </button>
                    <button
                      className={`seg-btn ${compareGroup === 'sharpen' ? 'active' : ''}`}
                      onClick={() => setCompareGroup('sharpen')}
                    >
                      Фильтры резкости
                    </button>
                  </div>
                </div>

                {compareGroup === 'contrast' && (
                  <div className="section">
                    <div className="section-label">Отсечение (линейный метод)</div>
                    <div className="control-row">
                      <div className="control-header">
                        <span>Перцентили</span>
                        <span className="mono-val">{clipPercent.toFixed(1)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        step={0.5}
                        value={clipPercent}
                        onChange={(e) => setClipPercent(Number(e.target.value))}
                      />
                    </div>
                  </div>
                )}

                <div className="section">
                  <div className="section-label">Что сравнивать</div>
                  <div className="method-info">
                    {compareGroup === 'contrast' ? (
                      <p>
                        На <code>colorful</code> видно искажение цветов в RGB vs естественные цвета
                        в HSV. На <code>dark_night</code> эквализация проявляет детали в тенях
                        сильнее линейного растяжения.
                      </p>
                    ) : (
                      <p>
                        Лапласиан показывает чистые контуры; 8-связная резкость подчёркивает все
                        границы; Unsharp Mask с порогом даёт чистую резкость без шума.
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}
          </aside>

          <main className="viewport">
            <div className="viewport-toolbar">
              <span>
                {originalImage ? `${originalImage.width} × ${originalImage.height} px` : '—'}
              </span>
              {activeTab !== 'compare' && (
                <div className="view-modes">
                  <button
                    className={`mini-btn ${viewMode === 'split' ? 'active' : ''}`}
                    onClick={() => setViewMode('split')}
                  >
                    Сплит
                  </button>
                  <button
                    className={`mini-btn ${viewMode === 'side' ? 'active' : ''}`}
                    onClick={() => setViewMode('side')}
                  >
                    Рядом
                  </button>
                  <button
                    className={`mini-btn ${viewMode === 'after' ? 'active' : ''}`}
                    onClick={() => setViewMode('after')}
                  >
                    После
                  </button>
                </div>
              )}
            </div>

            <div className="canvas-stage">
              {activeTab === 'compare' ? (
                <div className="compare-grid">
                  {compareItems.map((item) => (
                    <div key={item.label} className="img-frame">
                      <div className="img-frame-head compare-head">
                        <span>{item.label}</span>
                        <span>
                          [{item.stats.min}..{item.stats.max}] μ={item.stats.mean.toFixed(1)} σ={item.stats.stdDev.toFixed(1)}
                        </span>
                      </div>
                      <CanvasImage imageData={item.data} />
                      <div className="compare-note">{item.note}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <ImageCompare
                  original={originalImage}
                  processed={processedImage}
                  viewMode={viewMode}
                />
              )}
            </div>

            {activeTab !== 'compare' && (
              <HistogramView before={beforeHist} after={afterHist} />
            )}
          </main>
        </div>
      )}
    </div>
  );
};

export default App;
