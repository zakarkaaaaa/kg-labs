import type { AlgorithmId } from '../core/types';
import { ALGORITHMS, type AlgorithmMeta } from '../core/registry';

const PointsBadge = ({ meta }: { meta: AlgorithmMeta }) => (
  <span className="badge">{meta.points} б.</span>
);

interface AlgorithmRailProps {
  activeId: AlgorithmId;
  onSelect: (id: AlgorithmId) => void;
}

export const AlgorithmRail = ({ activeId, onSelect }: AlgorithmRailProps) => {
  const lines = ALGORITHMS.filter((item) => item.kind === 'line');
  const curves = ALGORITHMS.filter((item) => item.kind === 'circle');

  const renderItem = (meta: AlgorithmMeta) => (
    <button
      key={meta.id}
      type="button"
      className="rail-item"
      style={{ ['--algo' as string]: meta.color }}
      data-active={meta.id === activeId}
      onClick={() => onSelect(meta.id)}
    >
      <span className="rail-swatch" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="rail-title truncate">{meta.name}</span>
          <PointsBadge meta={meta} />
        </span>
        <span className="rail-sub block truncate">{meta.short}</span>
      </span>
    </button>
  );

  return (
    <aside className="panel rail">
      <div className="section-title px-1.5 pt-0.5 pb-1">Алгоритмы</div>
      <div className="rail-label">Отрезки</div>
      {lines.map(renderItem)}
      <div className="rail-label">Кривые</div>
      {curves.map(renderItem)}

      <div className="rail-hint">
        <div className="font-semibold text-slate-700 mb-1">Управление</div>
        Перетаскивайте опорные точки на графике, колесом меняйте масштаб, фон — панорама.
        <br />
        Пробел — старт/пауза, ← → — шаг.
      </div>
    </aside>
  );
};
