export function LoadingStatus({ children }: { children: string }) {
  return (
    <p className="loading-status" role="status">
      <span aria-hidden="true" className="loading-dot" />
      {children}
    </p>
  );
}
