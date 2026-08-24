import {ReactNode} from 'react';

interface EmptyStateProps {
  title: string;
  body: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({title, body, icon, action}: EmptyStateProps) {
  return (
    <div className="glass panel empty-state">
      {icon && <div className="empty-state-icon">{icon}</div>}
      <h2>{title}</h2>
      <p className="muted">{body}</p>
      {action}
    </div>
  );
}