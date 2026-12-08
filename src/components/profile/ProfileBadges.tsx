import { Award } from 'lucide-react';

export function VouchCountBadge({ count }: { count: number }) {
  return (
    <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
      <Award className="w-4 h-4" />
      <span className="text-sm font-medium">{count}</span>
    </div>
  );
}

export function AffiliationTag({ badge, onClick }: { badge: string; onClick: () => void }) {
  return <button onClick={onClick} className="badge-pill">{badge}</button>;
}
