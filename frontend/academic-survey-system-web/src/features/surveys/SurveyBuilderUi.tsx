import type { ComponentPropsWithRef, ReactNode } from 'react';
import { Icon } from '../../components/ui/Icon';

export function BuilderDisclosure({ label, children, ref }: ComponentPropsWithRef<'details'> & { label: ReactNode }) {
  return (
    <details ref={ref} className="builder-disclosure">
      <summary>{label}<Icon name="down" /></summary>
      <div className="builder-disclosure__body">{children}</div>
    </details>
  );
}
