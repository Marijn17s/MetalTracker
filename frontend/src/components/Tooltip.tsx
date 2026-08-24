import {ReactNode, useId, useState} from 'react';

interface TooltipProps {
  label: string;
  children: ReactNode;
}

export function Tooltip({label, children}: TooltipProps) {
  const tooltipId = useId();
  const [open, setOpen] = useState(false);

  return (
    <span
      className="tooltip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <span className="tooltip-bubble" role="tooltip" id={tooltipId}>
          {label}
        </span>
      )}
    </span>
  );
}