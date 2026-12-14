import type { ComponentPropsWithRef } from 'react';

const paths = {
  add: 'M12 5v14M5 12h14',
  back: 'm12 5-7 7 7 7M5 12h14',
  forward: 'm12 5 7 7-7 7M19 12H5',
  close: 'm6 6 12 12M18 6 6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  edit: 'm13 6 5 5M4 20l4.5-1 11-11a2.1 2.1 0 0 0-3-3l-11 11L4 20z',
  download: 'M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  up: 'm6 14 6-6 6 6',
  down: 'm6 10 6 6 6-6',
  right: 'm9 18 6-6-6-6',
  left: 'm15 18-6-6 6-6',
  remove: 'M4 7h16m-10 4v6m4-6v6M9 7V4h6v3M6 7l1 13h10l1-13',
  restore: 'M4 11a8 8 0 1 1 2 6M4 5v6h6',
  preview: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  personAdd: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m18-13v6m-3-3h6M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  search: 'm21 21-4.35-4.35m2.35-5.65a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  filter: 'M4 5h16M7 12h10M10 19h4',
  calendar: 'M5 6h14a1 1 0 0 1 1 1v13H4V7a1 1 0 0 1 1-1zM8 3v6m8-6v6M4 11h16',
  check: 'm5 12 4 4L19 6',
  info: 'M12 11v6m0-10h.01',
  warning: 'M12 5v9m0 4h.01'
};

type IconName = keyof typeof paths;

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden="true" className={`ui-icon ${className}`} focusable="false" viewBox="0 0 24 24">
      <path d={paths[name]} />
    </svg>
  );
}

export function IconButton({
  icon, label, tooltip = label, danger, className = '', ...props
}: ComponentPropsWithRef<'button'> & {
  icon: IconName;
  label: string;
  tooltip?: string;
  danger?: boolean;
}) {
  return (
    <span className="icon-control">
      <button
        {...props}
        aria-label={label}
        className={`icon-button ${danger ? 'icon-button--danger' : ''} ${className}`}
        type="button"
      >
        <Icon name={icon} />
      </button>
      <span aria-hidden="true" className="icon-tooltip">{tooltip}</span>
    </span>
  );
}
