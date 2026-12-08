import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import {
  isInternalLinkClick,
  navigateWeb,
} from '../../src/navigation/browserLocation.web';

export const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'LeaseGuard could not complete the request.';

export function useResource<T>(load: () => Promise<T>) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(previous => previous + 1), []);
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    load()
      .then(
        result => {
          if (active) setValue(result);
        },
        failure => {
          if (active) setError(errorMessage(failure));
        },
      )
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [load, revision]);
  return { value, setValue, error, busy, refresh };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef(false);
  const run = async (action: () => Promise<void>, success = '') => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(success);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return { busy, error, notice, run };
}

export function Feedback({
  error,
  notice,
}: {
  error?: string;
  notice?: string;
}) {
  return (
    <>
      {error && (
        <p className="dw-feedback dw-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="dw-feedback" role="status">
          {notice}
        </p>
      )}
    </>
  );
}

export function LoadState({
  busy,
  error,
  refresh,
}: {
  busy: boolean;
  error: string;
  refresh: () => void;
}) {
  if (error)
    return (
      <div className="dw-panel dw-empty">
        <Feedback error={error} />
        <Button onClick={refresh}>Retry</Button>
      </div>
    );
  return busy ? (
    <p className="dw-empty" role="status">
      Loading…
    </p>
  ) : null;
}

export function Button({
  primary,
  danger,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  primary?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={`dw-button${primary ? ' dw-primary' : ''}${
        danger ? ' dw-danger' : ''
      }`}
      {...props}
    />
  );
}

export function Link({
  primary,
  button,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  primary?: boolean;
  button?: boolean;
}) {
  return (
    <a
      className={
        primary ? 'dw-button dw-primary' : button ? 'dw-button' : undefined
      }
      {...props}
      onClick={event => {
        onClick?.(event);
        if (props.href && isInternalLinkClick(event)) {
          event.preventDefault();
          navigateWeb(event.currentTarget.href);
        }
      }}
    />
  );
}

export function Title({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · LeaseGuard`;
  }, [title]);
  return (
    <header className="dw-title">
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="dw-actions">{actions}</div>}
    </header>
  );
}

export function Section({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="dw-section">
      <header className="dw-section-title">
        <h2>{title}</h2>
        {actions}
      </header>
      {children}
    </section>
  );
}

const dangerStates = ['urgent', 'high', 'failed', 'overdue'];
const warningStates = [
  'pending',
  'assigned',
  'retake',
  'in-progress',
  'medium',
];
const successStates = [
  'joined',
  'reviewed',
  'resolved',
  'confirmed',
  'occupied',
  'complete',
  'approved',
];
export function Badge({ value }: { value: string }) {
  const color = dangerStates.includes(value)
    ? 'danger'
    : warningStates.includes(value)
    ? 'warning'
    : successStates.includes(value)
    ? 'success'
    : 'neutral';
  return <span className={`dw-badge dw-${color}`}>{label(value)}</span>;
}

export function label(value: string) {
  const clean = value.replace(/[-_]/g, ' ');
  return clean ? clean[0].toUpperCase() + clean.slice(1) : '';
}

export function date(value?: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
        new Date(value),
      )
    : '—';
}

export function Table({
  headers,
  children,
  empty,
}: {
  headers: string[];
  children: ReactNode;
  empty?: string;
}) {
  return (
    <div className="dw-table-wrap">
      <table className="dw-table">
        <thead>
          <tr>
            {headers.map(header => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {children}
          {empty && (
            <tr>
              <td colSpan={headers.length} className="dw-empty">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Confirm({
  title,
  message,
  action,
  danger,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  action: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dw-dialog"
      aria-label={title}
      onCancel={onCancel}
    >
      <h2>{title}</h2>
      <p>{message}</p>
      <div className="dw-actions">
        <Button autoFocus onClick={onCancel}>
          Cancel
        </Button>
        <Button primary={!danger} danger={danger} onClick={onConfirm}>
          {action}
        </Button>
      </div>
    </dialog>
  );
}
