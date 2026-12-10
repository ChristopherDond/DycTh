import type { KeyboardEvent } from 'react';
import { cn } from './cn';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  badge?: number;
  badgeTone?: 'info' | 'warning' | 'danger';
}

export interface TabsProps<T extends string> {
  items: Array<TabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}

export function getNextTabIndex(currentIndex: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowRight') return (currentIndex + 1) % count;
  if (key === 'ArrowLeft') return (currentIndex - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = 'Abas',
  className,
}: TabsProps<T>) {
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const nextIdx = getNextTabIndex(idx, e.key, items.length);
    if (nextIdx === null) return;
    e.preventDefault();
    onChange(items[nextIdx].id);
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'grid gap-0.5 px-2.5 py-1.5 bg-surface-deep border-b border-border-subtle shrink-0',
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((tab, idx) => {
        const active = value === tab.id;
        const badgeClass =
          tab.badgeTone === 'danger'
            ? 'bg-red-600'
            : tab.badgeTone === 'warning'
              ? 'bg-amber-600'
              : 'bg-accent-solid';
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'px-1 py-1.5 rounded-[5px] text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors border',
              active
                ? 'border-accent bg-surface-elevated text-text-primary font-semibold'
                : 'border-transparent bg-transparent text-text-muted hover:text-text-secondary',
            )}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={cn(
                  'min-w-[15px] h-[15px] px-1 rounded-full text-white text-[9.5px] font-bold inline-flex items-center justify-center',
                  badgeClass,
                )}
              >
                {tab.badge > 99 ? '99+' : tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
