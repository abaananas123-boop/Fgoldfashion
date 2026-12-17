import { EyeOff, Pencil, RotateCcw } from 'lucide-react';

interface InlineEditControlsProps {
  label: string;
  onEdit?: () => void;
  onHide?: () => void;
  className?: string;
}

export function InlineEditControls({
  label,
  onEdit,
  onHide,
  className = '',
}: InlineEditControlsProps) {
  if (!onEdit && !onHide) return null;

  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-white/95 backdrop-blur-md border border-slate-300 shadow-sm shrink-0 ${className}`}
    >
      {onEdit && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          aria-label={`Edit ${label}`}
          title={`Edit ${label}`}
          className="p-1 rounded-full text-slate-800 hover:text-[var(--accent)] hover:bg-rose-50 transition-colors cursor-pointer"
        >
          <Pencil className="w-3 h-3" strokeWidth={2} />
        </button>
      )}
      {onHide && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onHide();
          }}
          aria-label={`Hide ${label}`}
          title={`Hide ${label}`}
          className="p-1 rounded-full text-slate-600 hover:text-[var(--accent)] hover:bg-rose-50 transition-colors cursor-pointer"
        >
          <EyeOff className="w-3 h-3" strokeWidth={2} />
        </button>
      )}
    </span>
  );
}

interface RestoreHiddenPillProps {
  label: string;
  onRestore: () => void;
  className?: string;
}

export function RestoreHiddenPill({
  label,
  onRestore,
  className = '',
}: RestoreHiddenPillProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onRestore();
      }}
      title={`Restore ${label}`}
      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white/90 backdrop-blur-md border border-dashed border-slate-300 rounded-full hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      <RotateCcw className="w-3 h-3 shrink-0" strokeWidth={2} />
      <span>Show {label}</span>
    </button>
  );
}
