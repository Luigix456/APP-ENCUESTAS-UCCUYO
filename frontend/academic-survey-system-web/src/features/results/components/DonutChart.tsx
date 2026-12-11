interface DonutChartEntry {
  count: number;
  label: string;
  percentage: number;
}

const DONUT_COLORS = ['#214f68', '#2f806d', '#9d6c1f', '#6a5a9e', '#9d2636', '#526071'];

export function DonutChart({ entries, title, selections = false, showLegend = false }: {
  entries: DonutChartEntry[];
  title: string;
  selections?: boolean;
  showLegend?: boolean;
}) {
  const coloredEntries = entries.map((entry, index) => ({ ...entry, color: DONUT_COLORS[index % DONUT_COLORS.length] }));
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  let offset = 0;

  return (
    <figure className="donut-chart">
      <div className="donut-chart__visual">
        <svg aria-label={title} className="donut-chart__svg" role="img" viewBox="0 0 42 42">
          <circle
            className="donut-chart__track"
            cx="21"
            cy="21"
            fill="transparent"
            r="15.9155"
            strokeWidth="5"
          />
          {total > 0 ? (
            coloredEntries.map((entry, index) => {
              if (entry.count === 0) return null;
              const slice = entry.count / total * 100;
              const currentOffset = offset;
              offset += slice;

              return (
                <circle
                  className="donut-chart__slice"
                  cx="21"
                  cy="21"
                  fill="transparent"
                  key={`${entry.label}-${index}`}
                  pathLength="100"
                  r="15.9155"
                  stroke={entry.color}
                  strokeDasharray={`${slice} ${100 - slice}`}
                  strokeDashoffset={-currentOffset}
                  strokeWidth="5"
                />
              );
            })
          ) : (
            <circle
              className="donut-chart__empty"
              cx="21"
              cy="21"
              fill="transparent"
              r="15.9155"
              strokeWidth="5"
            />
          )}
        </svg>

        <div aria-hidden="true" className="donut-chart__center">
          <strong>{total}</strong>
          <span>{selections ? 'selecciones' : total === 1 ? 'respuesta' : 'respuestas'}</span>
        </div>
      </div>
      {showLegend ? (
        <ul className="donut-chart__legend">
          {coloredEntries.map((entry, index) => (
            <li key={`${entry.label}-${index}`}>
              <span aria-hidden="true" style={{ backgroundColor: entry.color }} />
              <span>{entry.label}</span>
              <strong>{entry.count} · {entry.percentage.toLocaleString('es-AR')} %</strong>
            </li>
          ))}
        </ul>
      ) : null}
      <figcaption>{selections ? 'Distribución de selecciones. Porcentajes sobre quienes respondieron.' : 'Distribución de respuestas'}</figcaption>
    </figure>
  );
}
