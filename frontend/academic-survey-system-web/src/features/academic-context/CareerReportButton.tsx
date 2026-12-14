import { useEffect, useRef, useState } from 'react';
import { ApiClientError } from '../../api/apiClient';
import { downloadCareerReportPdf } from '../../api/reportsApi';
import { useAuth } from '../../auth/AuthProvider';
import { Icon } from '../../components/ui/Icon';
import { saveDownload } from '../../utils/saveDownload';

export function CareerReportButton({ careerId, academicCycleId }: { careerId: string; academicCycleId: string }) {
  const { accessToken, logout } = useAuth();
  const request = useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => () => request.current?.abort(), []);

  async function exportReport() {
    if (!accessToken || request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setExporting(true);
    setMessage('');

    try {
      const response = await downloadCareerReportPdf(careerId, academicCycleId, accessToken, logout, controller.signal);
      if (!controller.signal.aborted) saveDownload(response, 'Resumen_carrera.pdf');
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiClientError && error.status === 403) {
        setMessage('Tu cuenta no tiene permiso para exportar los resultados de esta carrera.');
      } else if (error instanceof ApiClientError && error.status === 404) {
        setMessage('Revisá la carrera y el ciclo seleccionados.');
      } else {
        setMessage('No pudimos generar el PDF. Volvé a intentarlo.');
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  }

  return (
    <div className="tracking-export">
      <button className="primary-button" disabled={exporting} onClick={() => void exportReport()} type="button">
        <Icon name="download" /> {exporting ? 'Generando PDF…' : 'Descargar resumen PDF'}
      </button>
      {message ? <p className="submit-error" role="alert">{message}</p> : null}
    </div>
  );
}
