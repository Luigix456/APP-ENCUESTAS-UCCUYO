import type { SurveyChoiceResultsDto } from '../../../types/results';
import { DonutChart } from './DonutChart';
export function ChoiceResultView({ choice, chartTitle, multiple }: {
  choice: SurveyChoiceResultsDto | null;
  chartTitle: string;
  multiple: boolean;
}) {
  if (!choice) {
    return <p>No hay datos de opciones para esta pregunta.</p>;
  }

  return (
    <div className="result-subsection">
      <DonutChart
        entries={[
          ...choice.options.map(({ text, count, percentage }) => ({ label: text, count, percentage })),
          ...(choice.other ? [{ label: 'Otro', count: choice.other.count, percentage: choice.other.percentage }] : [])
        ]}
        selections={multiple}
        showLegend
        title={chartTitle}
      />

      {choice.other ? (
        <section className="text-response-section">
          <h4>Respuestas en Otro</h4>
          {choice.other.values.length > 0 ? (
            <div className="text-response-list">
              {choice.other.values.map((value, index) => (
                <blockquote className="text-response" key={`${value}-${index}`}>
                  {value}
                </blockquote>
              ))}
            </div>
          ) : (
            <p>Sin respuestas en Otro.</p>
          )}
        </section>
      ) : null}
    </div>
  );
}
