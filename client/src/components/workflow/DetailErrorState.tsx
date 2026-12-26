import { EmptyState, Button } from '@/components/demo/ui';
import { AppLink } from '@/components/demo/Shell';
import s from '@/pages/pages.module.css';

export interface DetailErrorObject {
  isAuth?: boolean;
  statusCode?: number;
  code?: string;
  message?: string;
}

export interface DetailErrorStateProps {
  error: DetailErrorObject | string | null;
  isReal: boolean;
  onRetry?: () => void;
}

/**
 * Pure HTTP error-state mapping for Agreement Detail.
 * Avoids exposing stack traces or leaking resource existence across unauthorized callers.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function mapDetailErrorCopy(error: DetailErrorObject | string | null): {
  title: string;
  text: string;
} {
  const statusCode =
    error && typeof error === 'object' ? Number(error.statusCode ?? 0) : 0;

  const title =
    statusCode === 403
      ? 'Access restricted'
      : statusCode === 0 && error
        ? 'Connection error'
        : statusCode >= 500
          ? 'Temporary server error'
          : 'Agreement not found';

  const text =
    (typeof error === 'object' ? error?.message : error) ||
    (statusCode === 403
      ? 'You do not have permission to view this agreement in the current workspace.'
      : statusCode >= 500
        ? 'We could not load this agreement right now. Please try again shortly.'
        : 'It may have been deleted or belongs to another workspace.');

  return { title, text };
}

export function DetailErrorState({ error, isReal, onRetry }: DetailErrorStateProps) {
  const { title, text } = mapDetailErrorCopy(error);
  return (
    <main className={s['page']}>
      <EmptyState title={title} text={text}>
        {error && isReal && onRetry && <Button onClick={onRetry}>Retry</Button>}
        <AppLink page="agreements">Back to agreements</AppLink>
      </EmptyState>
    </main>
  );
}
