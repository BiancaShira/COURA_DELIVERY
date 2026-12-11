import React, { useState } from 'react';
import { Star } from 'lucide-react';

export function StarRating({
  rating,
  size = 'sm',
  showNumber = true,
}: {
  rating: number | null | undefined;
  size?: 'xs' | 'sm' | 'md';
  showNumber?: boolean;
}) {
  const val = Number(rating || 0);
  const iconCls = size === 'xs' ? 'h-3 w-3' : size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <span className="inline-flex items-center gap-0.5" title={val ? `${val.toFixed(1)} out of 5 stars` : 'New rider'}>
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = val >= n - 0.25;
        return (
          <Star
            key={n}
            className={`${iconCls} ${filled ? 'text-orange-500 fill-orange-400' : 'text-purple-200 fill-purple-100'}`}
          />
        );
      })}
      {showNumber && (
        <span className="ml-1 text-xs font-bold text-purple-950">{val ? val.toFixed(1) : 'New'}</span>
      )}
    </span>
  );
}

export function InteractiveStarPicker({
  onSelect,
}: {
  onSelect: (rating: number) => void;
}) {
  const [hover, setHover] = useState(0);
  return (
    <span className="inline-flex items-center gap-0.5 rounded-lg border border-orange-200 bg-orange-50 px-2 py-1">
      <span className="text-[10px] font-semibold text-orange-800 mr-1">Rate:</span>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          onMouseEnter={() => setHover(n)}
          onMouseLeave={() => setHover(0)}
          onClick={() => onSelect(n)}
          className="p-0.5 transition hover:scale-110"
          title={`Rate ${n} star${n > 1 ? 's' : ''}`}
        >
          <Star
            className={`h-3.5 w-3.5 ${
              n <= hover ? 'text-orange-500 fill-orange-500' : 'text-orange-300 fill-orange-100'
            }`}
          />
        </button>
      ))}
    </span>
  );
}
