export function FieldError({ id, message }: { id?: string; message?: string | null }) {
  return message ? <span id={id} role="alert" className="mt-1 block text-xs font-medium text-rose-700 dark:text-rose-300">{message}</span> : null;
}
