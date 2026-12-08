import { useEffect } from 'react';

export default function LoadingScreen({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return (
    <p className="dw-empty" role="status">
      Opening LeaseGuard…
    </p>
  );
}
