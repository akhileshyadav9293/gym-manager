import { AlertTriangle, LoaderCircle, X } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title = 'Confirm deletion',
  message,
  confirmLabel = 'Delete',
  busy = false,
  onCancel,
  onConfirm,
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        className="my-auto w-full max-w-md rounded-2xl border border-[var(--fitgm-border)] bg-[var(--fitgm-elevated)] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-400">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation"
            className="rounded-lg p-1.5 text-[var(--fitgm-text-secondary)] hover:bg-white/5 hover:text-[var(--fitgm-text)] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <h2 id="confirm-dialog-title" className="mt-4 text-lg font-bold text-[var(--fitgm-text)]">{title}</h2>
        <p id="confirm-dialog-message" className="mt-2 text-sm leading-6 text-[var(--fitgm-text-secondary)]">{message}</p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-[var(--fitgm-border)] px-4 py-2.5 text-sm font-semibold text-[var(--fitgm-text-secondary)] hover:bg-white/5 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-400 disabled:opacity-60"
          >
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {busy ? 'Deleting…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
