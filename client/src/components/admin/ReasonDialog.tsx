import { useId } from 'react';
import { ConfirmDialog } from './ConfirmDialog';

interface ReasonDialogProps {
  open: boolean;
  title: string;
  description: string;
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  required?: boolean;
  error?: string | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmation dialog with a reason textarea (reject, suspend, refund, unpublish). */
export function ReasonDialog({
  open,
  title,
  description,
  label = 'Reason',
  placeholder,
  value,
  onChange,
  confirmLabel = 'Confirm',
  tone = 'danger',
  required = true,
  error,
  busy = false,
  onConfirm,
  onCancel,
}: ReasonDialogProps) {
  const fieldId = useId();

  return (
    <ConfirmDialog
      open={open}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      tone={tone}
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <label htmlFor={fieldId} className="text-sm font-semibold text-navy-950">
        {label}
        {!required && <span className="font-normal text-slate-500"> (optional)</span>}
      </label>
      <textarea
        id={fieldId}
        rows={3}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
      />
      {error && (
        <p id={`${fieldId}-error`} role="alert" className="mt-1 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </ConfirmDialog>
  );
}

export default ReasonDialog;
