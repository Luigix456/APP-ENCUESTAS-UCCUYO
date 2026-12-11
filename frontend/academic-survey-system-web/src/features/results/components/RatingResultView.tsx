import type { SurveyRatingResultsDto } from '../../../types/results';
import { formatAverage } from '../resultsUi';
import { DonutChart } from './DonutChart';

export function RatingResultView({ rating }: { rating: SurveyRatingResultsDto | null }) {
  if (!rating) {
    return <p>No hay datos de escala para esta pregunta.</p>;
  }

  const denominator = rating.configuredMaximum ?? rating.maximumObserved;

  return (
    <div className="rating-result">
      <div className="rating-result__summary">
        <div>
          <span>Promedio</span>
          <strong>
            {formatAverage(rating.average)}
            {denominator ? ` / ${denominator}` : ''}
          </strong>
        </div>
        <div>
          <span>Respuestas</span>
          <strong>{rating.responseCount}</strong>
        </div>
        <div>
          <span>Mínimo observado</span>
          <strong>{rating.minimumObserved ?? 'Sin datos'}</strong>
        </div>
        <div>
          <span>Máximo observado</span>
          <strong>{rating.maximumObserved ?? 'Sin datos'}</strong>
        </div>
      </div>

      <DonutChart
        entries={rating.distribution.map(({ value, count, percentage }) => ({ label: String(value), count, percentage }))}
        showLegend
        title="Distribución de valores de la escala"
      />
    </div>
  );
}
