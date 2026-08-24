interface SkeletonProps {
  variant?: 'stat' | 'row' | 'chart' | 'line';
  className?: string;
}

export function Skeleton({variant = 'line', className = ''}: SkeletonProps) {
  return <div className={`skeleton skeleton-${variant} ${className}`.trim()} aria-hidden="true" />;
}

export function StatSkeletonGrid({count = 4}: {count?: number}) {
  return (
    <section className="stat-grid" aria-hidden="true">
      {Array.from({length: count}, (_, index) => (
        <Skeleton key={index} variant="stat" className="glass panel" />
      ))}
    </section>
  );
}

export function RowSkeletonList({count = 4}: {count?: number}) {
  return (
    <div className="holdings-list" aria-hidden="true">
      {Array.from({length: count}, (_, index) => (
        <Skeleton key={index} variant="row" className="glass panel" />
      ))}
    </div>
  );
}