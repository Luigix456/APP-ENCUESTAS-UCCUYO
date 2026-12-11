import type { SurveyImprovementIndicatorDto } from '../../../types/results';

const percentage = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

export function ImprovementIndicator({ indicator }: { indicator?: SurveyImprovementIndicatorDto | null }) {
  if (!indicator) return null;

  return (
    <p className="inline-message">
      {indicator.requiresAttention ? <strong>Requiere atención. </strong> : null}
      {percentage.format(indicator.percentage)} % de respuestas Regular o Insuficiente
      {' · '}Umbral {percentage.format(indicator.threshold)} %
    </p>
  );
}
