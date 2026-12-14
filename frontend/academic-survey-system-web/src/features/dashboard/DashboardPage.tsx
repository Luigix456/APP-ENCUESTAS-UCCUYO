import { LoadingStatus } from '../../components/ui/LoadingStatus';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAcademicUnits, getCareers, getTeachers } from '../../api/academicCatalogApi';
import { getResultAssignments } from '../../api/resultsApi';
import { getSurveyAssignments } from '../../api/surveyAssignmentsApi';
import { getSurveySessions } from '../../api/surveySessionsApi';
import { getSurveys } from '../../api/surveysApi';
import { getUsers } from '../../api/usersApi';
import { Icon } from '../../components/ui/Icon';
import { useAuth } from '../../auth/AuthProvider';
import type { AcademicUnitDto, CareerDto } from '../../types/academicCatalog';
import { AcademicUnitIcon } from '../academic-catalog/AcademicUnitIcon';
import { useAcademicContext } from '../academic-context/AcademicContextProvider';
import { formatAcademicCycle, formatCareerType } from '../academic-catalog/academicCatalogUi';

type DashboardState = 'loading' | 'ready' | 'error';

interface DashboardMetric {
  key: string;
  label: string;
  value: number;
  helper: string;
}

export function DashboardPage() {
  const auth = useAuth();
  const academicContext = useAcademicContext();
  const [metrics, setMetrics] = useState<DashboardMetric[]>([]);
  const [academicUnits, setAcademicUnits] = useState<AcademicUnitDto[]>([]);
  const [allCareers, setAllCareers] = useState<CareerDto[]>([]);
  const [state, setState] = useState<DashboardState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [expandedUnitId, setExpandedUnitId] = useState<string | null>(null);
  const accessToken = auth.accessToken;
  const hasContext = Boolean(academicContext.selectedCareer && academicContext.selectedAcademicCycle);

  const permissions = useMemo(
    () => ({
      surveysRead: auth.hasPermission('surveys.templates.read') || auth.hasPermission('surveys.templates.manage'),
      surveyAssignmentsRead: auth.hasPermission('surveys.templates.read') || auth.hasPermission('surveys.templates.manage'),
      sessions: auth.hasPermission('surveys.sessions.manage'),
      results: auth.hasPermission('results.read_all') || auth.hasPermission('results.read_career'),
      catalogRead: auth.hasPermission('academic.catalog.read') || auth.hasPermission('academic.catalog.manage'),
      catalogManage: auth.hasPermission('academic.catalog.manage'),
      users: auth.hasPermission('identity.users.read')
    }),
    [auth]
  );

  useEffect(() => {
    if (!accessToken) {
      setState('ready');
      return;
    }

    const abortController = new AbortController();
    setState('loading');
    setError(null);

    async function loadDashboard() {
      if (!accessToken) return;
      const nextMetrics: DashboardMetric[] = [];

      try {
        if (permissions.surveysRead) {
          const surveys = await getSurveys({ includeInactive: true, status: '', target: '' }, accessToken, auth.logout);
          nextMetrics.push({
            key: 'surveys',
            label: 'Plantillas',
            value: surveys.length,
            helper: formatCount(surveys.filter((survey) => survey.status === 'Published').length, 'publicada', 'publicadas')
          });
        }

        if (permissions.surveyAssignmentsRead && hasContext) {
          const assignments = await getSurveyAssignments(accessToken, auth.logout, {
            includeInactive: true,
            careerId: academicContext.careerId,
            academicCycleId: academicContext.academicCycleId
          });
          nextMetrics.push({
            key: 'assignments',
            label: 'Encuestas asignadas',
            value: assignments.length,
            helper: formatCount(assignments.filter((assignment) => assignment.isActive).length, 'activa', 'activas')
          });
        }

        if (permissions.sessions) {
          const sessions = await getSurveySessions(
            accessToken,
            auth.logout,
            hasContext
              ? {
                  careerId: academicContext.careerId,
                  academicCycleId: academicContext.academicCycleId
                }
              : {},
            abortController.signal
          );
          nextMetrics.push({
            key: 'sessions',
            label: 'Sesiones',
            value: sessions.length,
            helper: formatCount(sessions.filter((session) => session.status === 'Open').length, 'abierta', 'abiertas')
          });
        }

        if (permissions.results && hasContext) {
          const resultAssignments = await getResultAssignments(
            accessToken,
            auth.logout,
            { careerId: academicContext.careerId, academicCycleId: academicContext.academicCycleId },
            abortController.signal
          );
          const totalResponses = resultAssignments.reduce((sum, assignment) => sum + assignment.totalResponses, 0);
          nextMetrics.push({
            key: 'responses',
            label: 'Respuestas',
            value: totalResponses,
            helper: formatCount(resultAssignments.length, 'evaluación con resultados', 'evaluaciones con resultados')
          });
        }

        if (permissions.catalogRead) {
          const [units, careers, teachers] = await Promise.all([
            getAcademicUnits({ accessToken, onUnauthorized: auth.logout, includeInactive: false, signal: abortController.signal }),
            getCareers({ accessToken, onUnauthorized: auth.logout, includeInactive: false, signal: abortController.signal }),
            getTeachers({ accessToken, onUnauthorized: auth.logout, signal: abortController.signal })
          ]);
          setAcademicUnits(units);
          setAllCareers(careers);
          if (permissions.catalogManage) {
            nextMetrics.push({
              key: 'catalog',
              label: 'Carreras activas',
              value: careers.length,
              helper: formatCount(units.length, 'unidad', 'unidades') + ' · ' + formatCount(teachers.length, 'docente', 'docentes')
            });
          }
        } else {
          setAcademicUnits([]);
          setAllCareers([]);
        }

        if (permissions.users) {
          const users = await getUsers({
            accessToken,
            onUnauthorized: auth.logout,
            includeInactive: true,
            signal: abortController.signal
          });
          nextMetrics.push({
            key: 'users',
            label: 'Usuarios',
            value: users.length,
            helper: formatCount(users.filter((user) => user.status === 'Active').length, 'activo', 'activos')
          });
        }

        setMetrics(nextMetrics);
        setState('ready');
      } catch {
        if (abortController.signal.aborted) return;
        setError('No fue posible cargar toda la información del inicio. Podés seguir usando el menú lateral.');
        setState('error');
      }
    }

    void loadDashboard();
    return () => abortController.abort();
  }, [
    accessToken,
    academicContext.academicCycleId,
    academicContext.careerId,
    auth.logout,
    hasContext,
    permissions
  ]);

  const careersByUnit = useMemo(() => {
    const grouped = new Map<string, CareerDto[]>();
    for (const unit of academicUnits) grouped.set(unit.id, []);
    for (const career of allCareers) grouped.get(career.academicUnitId)?.push(career);
    for (const careers of grouped.values()) careers.sort((a, b) => a.name.localeCompare(b.name));
    return grouped;
  }, [academicUnits, allCareers]);

  const selectedCareer = academicContext.selectedCareer;
  const selectedCycle = academicContext.selectedAcademicCycle;
  const showDirectory = permissions.catalogRead && (state !== 'ready' || academicUnits.length > 0);

  return (
    <section className="app-content dashboard-page">
      <header className="dashboard-hero">
        <div className="dashboard-hero__intro">
          <h2>{auth.user?.firstName ? `Hola, ${auth.user.firstName}` : 'Sistema de Encuestas Académicas'}</h2>
          <p>{permissions.catalogRead
            ? 'Consultá el resumen de actividad y elegí una carrera para continuar.'
            : 'Consultá la actividad disponible para tu perfil.'}</p>
        </div>

        {selectedCareer ? (
          <dl className="dashboard-context">
            <dt>Carrera seleccionada</dt>
            <dd>{selectedCareer.name}</dd>
            {selectedCycle ? <dd className="dashboard-context__cycle">{formatAcademicCycle(selectedCycle)}</dd> : null}
          </dl>
        ) : null}
      </header>

      {state === 'loading' ? <LoadingStatus>Cargando información…</LoadingStatus> : null}
      {state === 'error' ? <p className="submit-error" role="alert">{error}</p> : null}

      {state === 'ready' && metrics.length > 0 ? (
        <section aria-labelledby="dashboard-summary-title" className="dashboard-summary">
          <div className="dashboard-section-heading">
            <h3 id="dashboard-summary-title">Resumen de actividad</h3>
            {hasContext && (permissions.surveyAssignmentsRead || permissions.results || permissions.sessions) ? (
              <p>Las asignaciones, sesiones y respuestas se filtran por la carrera y el ciclo seleccionados, según tus permisos.</p>
            ) : null}
          </div>
          <dl className="dashboard-metrics">
            {metrics.map((metric) => (
              <div className="dashboard-metric" key={metric.key}>
                <dt>{metric.label}</dt>
                <dd className="dashboard-metric__value">{metric.value.toLocaleString('es-AR')}</dd>
                <dd className="dashboard-metric__detail">{metric.helper}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {showDirectory ? (
        <section className="dashboard-directory" aria-labelledby="dashboard-directory-title">
          <header className="dashboard-section-heading dashboard-directory__heading">
            <div>
              <h3 id="dashboard-directory-title">Explorar carreras</h3>
              <p>Abrí una unidad académica para ver sus carreras.</p>
            </div>
            {academicUnits.length > 0 ? (
              <span className="dashboard-directory__count">
                {formatCount(academicUnits.length, 'unidad', 'unidades')}
              </span>
            ) : null}
          </header>

          {academicUnits.length > 0 ? (
            <div className="dashboard-directory__list">
              {academicUnits.map((unit) => {
                const careers = careersByUnit.get(unit.id) ?? [];
                const isExpanded = expandedUnitId === unit.id;
                const contentId = `dashboard-unit-${unit.id}`;

                return (
                  <article className="dashboard-unit" key={unit.id}>
                    <h4>
                      <button
                        aria-controls={contentId}
                        aria-expanded={isExpanded}
                        className="dashboard-unit__trigger"
                        onClick={() => setExpandedUnitId((current) => current === unit.id ? null : unit.id)}
                        type="button"
                      >
                        <span className="dashboard-unit__name">
                          <AcademicUnitIcon unit={unit} />
                          <span>{unit.name}</span>
                        </span>
                        <span className="dashboard-unit__count">{formatCount(careers.length, 'carrera', 'carreras')}</span>
                        <Icon className="dashboard-unit__chevron" name="down" />
                      </button>
                    </h4>

                    <div className="dashboard-unit__content" hidden={!isExpanded} id={contentId}>
                      {isExpanded && (careers.length > 0 ? (
                        <ul className="dashboard-careers">
                          {careers.map((career) => (
                            <li key={career.id}>
                              <Link
                                className="dashboard-career"
                                onClick={() => academicContext.selectCareerContext(unit.id, career.id)}
                                to={`/app/academic/units/${unit.id}/careers/${career.id}`}
                              >
                                <span>
                                  <strong>{career.name}</strong>
                                  <small>
                                    {formatCareerType(career.type)}
                                    {academicContext.careerId === career.id ? ' · Seleccionada' : ''}
                                  </small>
                                </span>
                                <Icon name="forward" />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="dashboard-unit__empty">Esta unidad todavía no tiene carreras activas.</p>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      {state === 'ready' && permissions.catalogRead && academicUnits.length === 0 ? (
        <div className="empty-detail">
          <h3>No hay unidades académicas activas</h3>
          <p>Las carreras se mostrarán cuando estén asociadas a una unidad activa.</p>
        </div>
      ) : null}

      {state === 'ready' && !permissions.catalogRead && metrics.length === 0 ? (
        <div className="empty-detail">
          <h3>No hay actividad para mostrar</h3>
          <p>El resumen depende de los permisos de tu cuenta.</p>
        </div>
      ) : null}
    </section>
  );
}

function formatCount(count: number, singular: string, plural: string): string {
  return count.toLocaleString('es-AR') + ' ' + (count === 1 ? singular : plural);
}
