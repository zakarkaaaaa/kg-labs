import type { Page } from '../App';

interface HeaderProps {
  page: Page;
  onPageChange: (page: Page) => void;
}

const NAV: Array<{ id: Page; label: string }> = [
  { id: 'explorer', label: 'Визуализатор' },
  { id: 'bench', label: 'Бенчмарк' },
  { id: 'theory', label: 'Теория' },
];

export const Header = ({ page, onPageChange }: HeaderProps) => (
  <header className="app-header">
    <div>
      <h1 className="text-[16px] font-semibold text-slate-900 leading-tight m-0">
        Лабораторная работа 3 — Базовые растровые алгоритмы
      </h1>
      <p className="text-xs text-slate-500 m-0 mt-0.5">
        Пошаговый, ЦДА, Брезенхем (отрезок и окружность)
      </p>
    </div>

    <nav className="nav" aria-label="Разделы">
      {NAV.map((item) => (
        <button
          key={item.id}
          type="button"
          className="nav-item"
          data-active={page === item.id}
          onClick={() => onPageChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </nav>

    <div className="flex items-center gap-2">
      <a className="btn hidden sm:inline-flex" href="./report.pdf" target="_blank" rel="noreferrer">
        Отчёт PDF
      </a>
      <a className="btn" href="../">
        ← Все работы
      </a>
    </div>
  </header>
);
