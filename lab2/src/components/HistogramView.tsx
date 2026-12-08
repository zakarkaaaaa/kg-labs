import React, { useEffect, useRef, useMemo, useState } from 'react';
import type { ChannelHistograms } from '../utils/histogram';
import { computeCdf, computeStats } from '../utils/histogram';

type HistChannel = 'luminance' | 'r' | 'g' | 'b';

const CHANNEL_META: Record<HistChannel, { label: string; color: string }> = {
  luminance: { label: 'Y', color: '#e5e5e5' },
  r: { label: 'R', color: '#f87171' },
  g: { label: 'G', color: '#4ade80' },
  b: { label: 'B', color: '#60a5fa' },
};

interface SingleHistProps {
  label: string;
  hist: Uint32Array;
  color: string;
  showCdf: boolean;
}

const SingleHistogram: React.FC<SingleHistProps> = ({ label, hist, color, showCdf }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const totalPixels = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += hist[i];
    return sum || 1;
  }, [hist]);

  const stats = useMemo(() => computeStats(hist, totalPixels), [hist, totalPixels]);
  const cdf = useMemo(() => (showCdf ? computeCdf(hist, totalPixels) : null), [hist, totalPixels, showCdf]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 512;
    const h = 86;
    canvas.width = w;
    canvas.height = h;

    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, w, h);

    // Subtle quarter grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.5, 0.75]) {
      const gx = Math.round(w * frac) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }

    let peak = 0;
    for (let i = 0; i < 256; i++) {
      if (hist[i] > peak) peak = hist[i];
    }
    if (peak === 0) return;

    ctx.fillStyle = color;
    const barW = w / 256;
    for (let i = 0; i < 256; i++) {
      const barH = (hist[i] / peak) * (h - 6);
      if (barH > 0) {
        ctx.fillRect(i * barW, h - barH, barW, barH);
      }
    }

    if (cdf) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 256; i++) {
        const x = i * barW + barW / 2;
        const y = h - 3 - cdf[i] * (h - 6);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, [hist, color, cdf]);

  return (
    <div className="hist-box">
      <div className="hist-head">
        <span>{label}</span>
        <span>
          [{stats.min}..{stats.max}] μ={stats.mean.toFixed(1)} σ={stats.stdDev.toFixed(1)}
        </span>
      </div>
      <canvas ref={canvasRef} className="hist-canvas" />
    </div>
  );
};

interface HistogramViewProps {
  before: ChannelHistograms | null;
  after: ChannelHistograms | null;
}

export const HistogramView: React.FC<HistogramViewProps> = ({ before, after }) => {
  const [channel, setChannel] = useState<HistChannel>('luminance');
  const [showCdf, setShowCdf] = useState<boolean>(true);

  if (!before || !after) return null;

  const meta = CHANNEL_META[channel];

  return (
    <div className="hist-wrapper">
      <div className="hist-toolbar">
        <span className="section-label">Гистограммы яркости (256 уровней)</span>
        <div className="hist-controls">
          {(['luminance', 'r', 'g', 'b'] as HistChannel[]).map((ch) => (
            <button
              key={ch}
              type="button"
              className={`mini-btn ${channel === ch ? 'active' : ''}`}
              onClick={() => setChannel(ch)}
            >
              {CHANNEL_META[ch].label}
            </button>
          ))}
          <button
            type="button"
            className={`mini-btn ${showCdf ? 'active' : ''}`}
            onClick={() => setShowCdf((v) => !v)}
            title="Показать кумулятивную функцию распределения CDF(k)"
          >
            CDF
          </button>
        </div>
      </div>
      <div className="hist-strip">
        <SingleHistogram
          label={`ДО · ${meta.label}`}
          hist={before[channel]}
          color={meta.color}
          showCdf={showCdf}
        />
        <SingleHistogram
          label={`ПОСЛЕ · ${meta.label}`}
          hist={after[channel]}
          color={meta.color}
          showCdf={showCdf}
        />
      </div>
    </div>
  );
};
