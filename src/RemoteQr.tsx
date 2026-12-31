import { remoteQrMatrix } from '../shared/remoteQr';
import type { QrKind } from '../shared/remoteQr';

export function RemoteQr({ url, compact = false, kind = 'remote' }: { url: string; compact?: boolean; kind?: QrKind }) {
  let matrix: boolean[][];
  try { matrix = remoteQrMatrix(url, kind); }
  catch (reason) {
    return <p className="error" role="alert">Could not create the {kind} QR code: {reason instanceof Error ? reason.message : String(reason)} Use the address instead.</p>;
  }
  const modules = matrix.flatMap((row, y) => row.flatMap((filled, x) => filled ? [`M${x + 4} ${y + 4}h1v1h-1z`] : [])).join('');
  return <div className="remote-qr">
    <svg viewBox="0 0 37 37" role="img" aria-label={`QR code for the ${kind} address`} shapeRendering="crispEdges">
      <rect width="37" height="37" fill="white" /><path d={modules} fill="black" />
    </svg>
    {!compact && <div><strong>Connect a phone</strong><p>Scan with the phone camera, then enter the remote code and request approval on this computer.</p>
      <p className="muted">The QR contains only the address. It does not contain the code or approve access. The phone must reach this laptop on the network.</p></div>}
  </div>;
}
