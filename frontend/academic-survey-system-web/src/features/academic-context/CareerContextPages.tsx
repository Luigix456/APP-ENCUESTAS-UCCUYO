import { LoadingStatus } from '../../components/ui/LoadingStatus';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon, IconButton } from '../../components/ui/Icon';
import { ApiClientError } from '../../api/apiClient';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/ToastProvider';
import {
  createTeacher,
  createTeacherSubjectAssignment,
  createSubject,
  deactivateSubject,
  deactivateTeacherSubjectAssignment,
  downloadSubjectEnrollmentImportTemplate,
  getCareerAttention,
  getCareerTeachers,
  getSubjectEnrollments,
  getSubjects,
  getTeachers,
  getTeacherSubjectAssignments,
  importSubjectEnrollments,
  previewSubjectEnrollmentImport,
  setSubjectEnrollment,
  updateSubject,
  updateTeacher
} from '../../api/academicCatalogApi';
import { getCareerParticipationDashboard } from '../../api/dashboardApi';
import { useAuth } from '../../auth/AuthProvider';
import { formatParticipation } from '../../components/ResponseProgress';
import type {
  AcademicCycleDto,
  AcademicAttentionItemDto,
  CreateTeacherRequest,
  CreateTeacherSubjectAssignmentRequest,
  CreateSubjectRequest,
  SubjectDto,
  SubjectEnrollmentDto,
  SubjectEnrollmentImportPreviewDto,
  SubjectPeriod,
  TeacherDto,
  TeacherSubjectAssignmentDto,
  UpdateSubjectRequest,
  UpdateTeacherRequest
} from '../../types/academicCatalog';
import { SUBJECT_PERIODS } from '../../types/academicCatalog';
import type {
  CareerParticipationDashboardDto,
  CareerParticipationDashboardItemDto
} from '../../types/dashboard';
import { formatAcademicCycle, formatPeriod, formatSubjectYear, getFriendlyCatalogError } from '../academic-catalog/academicCatalogUi';
import { CreateTeacherFields, emptyTeacherForm, normalizeNewTeacher, validateNewTeacher } from '../academic-catalog/CreateTeacherFields';
import { useAcademicContext } from './AcademicContextProvider';
import { CareerReportButton } from './CareerReportButton';
import './CareerTracking.css';

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

const READ_CATALOG = 'academic.catalog.read';
const MANAGE_CATALOG = 'academic.catalog.manage';
const SUBJECT_ENROLLMENT_IMPORT_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

type TrackingResult<T> = { data: T; error?: never } | { error: string; data?: never };

interface TrackingSnapshot {
  requestKey: string;
  participation?: TrackingResult<CareerParticipationDashboardDto>;
  attention?: TrackingResult<AcademicAttentionItemDto[]>;
}

export function CareerOverviewPage() {
  const auth = useAuth();
  const context = useAcademicContext();
  const [snapshot, setSnapshot] = useState<TrackingSnapshot | null>(null);
  const [revision, setRevision] = useState(0);
  const [dashboardSort, setDashboardSort] = useState<DashboardSort>('lowest');
  const { academicCycleId, academicUnitId, careerId } = context;
  const { accessToken, logout } = auth;
  const canReadCatalog = auth.hasPermission(READ_CATALOG) || auth.hasPermission(MANAGE_CATALOG);
  const canManageCatalog = auth.hasPermission(MANAGE_CATALOG);
  const canReadResults = auth.hasPermission('results.read_all') || auth.hasPermission('results.read_career');
  const canExportReport = canReadResults && auth.hasPermission('reports.export');
  const requestKey = `${careerId}:${academicCycleId}:${revision}`;
  const current = snapshot?.requestKey === requestKey ? snapshot : null;
  const dashboard = current?.participation?.data;
  const attentionItems = current?.attention?.data;
  const canLoad = Boolean(accessToken && careerId && academicCycleId);
  const isRefreshing = canLoad && (
    canReadCatalog && !current?.attention || canReadResults && !current?.participation
  );

  useEffect(() => {
    if (!accessToken || !careerId || !academicCycleId) return;

    const controller = new AbortController();
    function saveResult(update: Omit<TrackingSnapshot, 'requestKey'>) {
      if (controller.signal.aborted) return;
      setSnapshot((previous) => ({
        ...(previous?.requestKey === requestKey ? previous : { requestKey }),
        ...update
      }));
    }

    if (canReadCatalog) {
      void getCareerAttention(careerId, academicCycleId, {
        accessToken, onUnauthorized: logout, signal: controller.signal
      }).then(
        ({ items }) => saveResult({ attention: { data: items } }),
        (error: unknown) => saveResult({ attention: { error: formatTrackingError(error) } })
      );
    }

    if (canReadResults) {
      void getCareerParticipationDashboard(careerId, academicCycleId, accessToken, logout, controller.signal).then(
        (data) => saveResult({ participation: { data } }),
        (error: unknown) => saveResult({ participation: { error: formatTrackingError(error) } })
      );
    }

    return () => controller.abort();
  }, [accessToken, academicCycleId, canReadCatalog, canReadResults, careerId, logout, requestKey]);

  const sortedItems = useMemo(
    () => sortDashboardItems(dashboard?.items ?? [], dashboardSort),
    [dashboard?.items, dashboardSort]
  );
  const guard = useContextGuard();

  if (guard) return guard;

  return (
    <section className="app-content career-tracking">
      <header className="tracking-header">
        <div>
          <h2>Seguimiento académico</h2>
          <p>Participación y configuración del ciclo lectivo seleccionado.</p>
        </div>
        <div className="tracking-header__actions">
          {canLoad && (canReadCatalog || canReadResults) ? (
            <button className="secondary-button" disabled={isRefreshing} onClick={() => setRevision((value) => value + 1)} type="button">
              <Icon name="restore" /> {isRefreshing ? 'Actualizando…' : 'Actualizar seguimiento'}
            </button>
          ) : null}
          {canLoad && canExportReport ? (
            <CareerReportButton key={careerId + ':' + academicCycleId} careerId={careerId} academicCycleId={academicCycleId} />
          ) : null}
        </div>
      </header>

      {!academicCycleId ? (
        <div className="empty-detail">
          <h3>Elegí un ciclo lectivo para ver el seguimiento</h3>
          <p>Usá el selector de ciclo que está arriba del resumen.</p>
        </div>
      ) : (
        <div className="tracking-layout">
          <section className="tracking-panel tracking-metrics" aria-labelledby="tracking-participation">
            <h3 id="tracking-participation">Participación del ciclo</h3>
            {!canReadResults ? (
              <p className="tracking-note">Las métricas requieren permiso de consulta de resultados.</p>
            ) : current?.participation?.error ? (
              <div className="tracking-note tracking-note--error" role="alert">
                <strong>No pudimos cargar la participación.</strong>
                <p>{current.participation.error}</p>
              </div>
            ) : dashboard ? (
              <div className="tracking-metric-grid">
                <DashboardMetricCard
                  label="Materias con respuestas"
                  value={`${dashboard.subjectsWithResponses} de ${dashboard.totalSubjects}`}
                  hint="Con al menos una respuesta"
                />
                <DashboardMetricCard
                  label="Participación promedio"
                  value={dashboard.averageParticipationPercentage === null ? 'Sin datos' : formatParticipation(dashboard.averageParticipationPercentage)}
                  hint="Encuestas a estudiantes con matrícula esperada"
                />
                <DashboardMetricCard label="Sesiones abiertas" value={dashboard.openSessionsCount} hint="Para el ciclo seleccionado" />
                <DashboardMetricCard
                  label="Encuestas con baja participación"
                  value={dashboard.lowParticipationAssignmentsCount}
                  hint={`Por debajo del ${formatParticipation(dashboard.lowParticipationThresholdPercentage)}`}
                />
              </div>
            ) : <LoadingStatus>Cargando participación…</LoadingStatus>}
          </section>

          {canReadCatalog ? (
            <section className="tracking-panel tracking-alerts" aria-labelledby="tracking-alerts">
              <header className="tracking-panel__header">
                <h3 id="tracking-alerts">Alertas del ciclo</h3>
                {attentionItems?.length ? (
                  <span className="status-badge status-badge--warning">
                    {attentionItems.length === 1 ? '1 alerta' : `${attentionItems.length} alertas`}
                  </span>
                ) : null}
              </header>
              {current?.attention?.error ? (
                <div className="tracking-note tracking-note--error" role="alert">
                  <strong>No pudimos cargar las alertas.</strong>
                  <p>{current.attention.error}</p>
                </div>
              ) : attentionItems?.length ? (
                <ul className="tracking-alert-list">
                  {attentionItems.map((item) => {
                    const action = getAttentionAction(item.actionCode, academicUnitId, careerId, academicCycleId, canReadResults, canManageCatalog);
                    return (
                      <li className="tracking-alert" key={item.code}>
                        <span className={`tracking-alert__icon tracking-alert__icon--${item.severity}`}>
                          <Icon name={item.severity === 'warning' ? 'warning' : 'info'} />
                        </span>
                        <div>
                          <h4>{item.title}</h4>
                          <p>{item.description}</p>
                          {action ? <Link className="tracking-alert__link" to={action.to}>{action.label} <Icon name="right" /></Link> : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : attentionItems ? (
                <p className="tracking-note tracking-note--clear"><Icon name="check" /> Sin alertas de configuración para este ciclo.</p>
              ) : <LoadingStatus>Cargando alertas…</LoadingStatus>}
            </section>
          ) : null}

          {dashboard ? (
            <section className="tracking-panel tracking-surveys" aria-labelledby="tracking-surveys">
              <header className="tracking-panel__header">
                <div>
                  <h3 id="tracking-surveys">Encuestas a estudiantes</h3>
                  <p>{dashboard.studentSurveyAssignmentsCount === 1 ? '1 encuesta asignada' : `${dashboard.studentSurveyAssignmentsCount} encuestas asignadas`}</p>
                </div>
                {sortedItems.length > 1 ? (
                  <label>
                    <span>Ordenar por</span>
                    <select className="text-input" value={dashboardSort} onChange={(event) => setDashboardSort(event.target.value as DashboardSort)}>
                      <option value="lowest">Menor participación</option>
                      <option value="highest">Mayor participación</option>
                      <option value="subject">Materia A-Z</option>
                    </select>
                  </label>
                ) : null}
              </header>

              {sortedItems.length > 0 ? (
                <div className="tracking-assignment-list">
                  {sortedItems.map((item) => <ParticipationAssignmentCard item={item} key={item.surveyAssignmentId} />)}
                </div>
              ) : (
                <p className="tracking-note">El ciclo todavía no tiene encuestas asignadas a estudiantes.</p>
              )}
            </section>
          ) : null}
        </div>
      )}
    </section>
  );
}

function formatTrackingError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.status === 403) return 'Tu cuenta no tiene acceso a esta información para la carrera seleccionada.';
    if (error.status === 404) return 'La carrera o el ciclo ya no están disponibles. Revisá la selección.';
  }
  return 'Usá «Actualizar seguimiento» para volver a intentarlo.';
}

type DashboardSort = 'lowest' | 'highest' | 'subject';

function DashboardMetricCard({
  label,
  value,
  hint
}: {
  label: string;
  value: number | string;
  hint: string;
}) {
  return (
    <article className="tracking-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </article>
  );
}

function ParticipationAssignmentCard({ item }: { item: CareerParticipationDashboardItemDto }) {
  const progressWidth = item.participationPercentage === null
    ? 0
    : Math.min(100, Math.max(0, item.participationPercentage));

  return (
    <article className={item.isLowParticipation ? "tracking-assignment tracking-assignment--low" : "tracking-assignment"}>
      <header>
        <div>
          <h4>{item.subjectName}</h4>
          <p>{item.teacherName} · {item.surveyTitle} · v{item.surveyVersionNumber}</p>
        </div>
        {item.isLowParticipation ? (
          <span className="status-badge status-badge--warning">Participación baja</span>
        ) : null}
      </header>
      <div>
        <div className="tracking-assignment__numbers">
          <strong>{formatResponseCount(item)}</strong>
          <span>{formatParticipationText(item)}</span>
        </div>
        {item.participationPercentage !== null ? (
          <div
            aria-label={`Participación: ${formatParticipation(item.participationPercentage)}`}
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={progressWidth}
            className="tracking-assignment__bar"
            role="progressbar"
          >
            <span style={{ width: `${progressWidth}%` }} />
          </div>
        ) : null}
      </div>
      <Link className="secondary-link-button" to={`/app/results/assignments/${item.surveyAssignmentId}`}>
        {item.detailedResultsAvailable ? 'Ver resultados' : 'Ver seguimiento'}
      </Link>
    </article>
  );
}

function sortDashboardItems(
  items: CareerParticipationDashboardItemDto[],
  sort: DashboardSort
): CareerParticipationDashboardItemDto[] {
  return [...items].sort((left, right) => {
    if (sort === 'subject') {
      return compareDashboardItems(left, right);
    }

    const leftValue = left.participationPercentage;
    const rightValue = right.participationPercentage;

    if (leftValue === null && rightValue === null) {
      return compareDashboardItems(left, right);
    }

    if (leftValue === null) {
      return 1;
    }

    if (rightValue === null) {
      return -1;
    }

    const difference = sort === 'lowest'
      ? leftValue - rightValue
      : rightValue - leftValue;

    return difference === 0 ? compareDashboardItems(left, right) : difference;
  });
}

function compareDashboardItems(
  left: CareerParticipationDashboardItemDto,
  right: CareerParticipationDashboardItemDto
): number {
  return left.subjectName.localeCompare(right.subjectName)
    || left.teacherName.localeCompare(right.teacherName)
    || left.surveyTitle.localeCompare(right.surveyTitle)
    || left.surveyVersionNumber - right.surveyVersionNumber;
}

function formatResponseCount(item: CareerParticipationDashboardItemDto): string {
  return item.expectedRespondentCount === null
    ? `${item.responseCount} respuestas recibidas`
    : `${item.responseCount} de ${item.expectedRespondentCount} respuestas`;
}

function formatParticipationText(item: CareerParticipationDashboardItemDto): string {
  return item.participationPercentage === null
    ? 'Participación no disponible'
    : `${formatParticipation(item.participationPercentage)} de participación`;
}

function isSubjectEnrollmentImportFileAllowed(file: File): boolean {
  const fileName = file.name.toLowerCase();
  return fileName.endsWith('.csv') || fileName.endsWith('.xlsx');
}

function formatBytes(value: number): string {
  if (value < 1024) {
    return `${value} bytes`;
  }

  const kiloBytes = value / 1024;

  if (kiloBytes < 1024) {
    return `${kiloBytes.toFixed(1)} KB`;
  }

  return `${(kiloBytes / 1024).toFixed(1)} MB`;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function getDownloadFileName(contentDisposition: string | null, fallback: string): string {
  if (!contentDisposition) {
    return fallback;
  }

  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);

  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1]);
  }

  const simpleMatch = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return simpleMatch?.[1] ?? fallback;
}

function getImportStatusLabel(status: string): string {
  switch (status) {
    case 'Create':
      return 'Crear';
    case 'Update':
      return 'Actualizar';
    case 'Unchanged':
      return 'Sin cambios';
    case 'Error':
      return 'Error';
    default:
      return status;
  }
}

export function ContextSubjectsPage() {
  const auth = useAuth();
  const context = useAcademicContext();
  const toast = useToast();
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [teachers, setTeachers] = useState<TeacherDto[]>([]);
  const [subjectAssignments, setSubjectAssignments] = useState<TeacherSubjectAssignmentDto[]>([]);
  const [subjectEnrollments, setSubjectEnrollments] = useState<SubjectEnrollmentDto[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [yearFilter, setYearFilter] = useState('');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [createForm, setCreateForm] = useState<CreateSubjectRequest>({
    careerId: '',
    code: '',
    name: '',
    year: 1,
    period: 'Annual'
  });
  const [editForm, setEditForm] = useState<UpdateSubjectRequest>({
    name: '',
    year: 1,
    period: 'Annual'
  });
  const [assignmentForm, setAssignmentForm] = useState<CreateTeacherSubjectAssignmentRequest>({
    teacherId: '',
    subjectId: '',
    academicCycleId: '',
    teachingRole: ''
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectDto | null>(null);
  const [deletingSubject, setDeletingSubject] = useState<SubjectDto | null>(null);
  const [assigningSubject, setAssigningSubject] = useState<SubjectDto | null>(null);
  const [enrollmentSubject, setEnrollmentSubject] = useState<SubjectDto | null>(null);
  const [enrollmentValue, setEnrollmentValue] = useState('');
  const [removingAssignment, setRemovingAssignment] = useState<TeacherSubjectAssignmentDto | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importStep, setImportStep] = useState<'prepare' | 'preview' | 'done'>('prepare');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<SubjectEnrollmentImportPreviewDto | null>(null);
  const [importResult, setImportResult] = useState<{
    createdCount: number;
    updatedCount: number;
    unchangedCount: number;
    totalProcessed: number;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmingImport, setConfirmingImport] = useState(false);
  const [busy, setBusy] = useState(false);
  const accessToken = auth.accessToken;
  const canReadCatalog = auth.hasPermission(READ_CATALOG) || auth.hasPermission(MANAGE_CATALOG);
  const canManageCatalog = auth.hasPermission(MANAGE_CATALOG);

  async function reloadSubjects() {
    if (!accessToken || !context.careerId) {
      return;
    }

    const [nextSubjects, nextAssignments, nextEnrollments] = await Promise.all([
      getSubjects(context.careerId, {
        accessToken,
        includeInactive: false,
        onUnauthorized: auth.logout
      }),
      getTeacherSubjectAssignments(
        {
          includeInactive: false,
          careerId: context.careerId,
          academicCycleId: context.academicCycleId || undefined
        },
        { accessToken, onUnauthorized: auth.logout }
      ),
      context.academicCycleId
        ? getSubjectEnrollments({
            accessToken,
            onUnauthorized: auth.logout,
            careerId: context.careerId,
            academicCycleId: context.academicCycleId
          })
        : Promise.resolve([] as SubjectEnrollmentDto[])
    ]);

    setSubjects(nextSubjects);
    setSubjectAssignments(nextAssignments);
    setSubjectEnrollments(nextEnrollments);
  }

  useEffect(() => {
    if (!accessToken || !context.careerId || !canReadCatalog) {
      setSubjects([]);
      setTeachers([]);
      setSubjectAssignments([]);
      setSubjectEnrollments([]);
      setState('ready');
      return;
    }

    const abortController = new AbortController();

    async function loadPage(signal: AbortSignal) {
      if (!accessToken) {
        return;
      }

      setState('loading');
      setError(null);

      try {
        const [nextSubjects, nextTeachers, nextAssignments, nextEnrollments] = await Promise.all([
          getSubjects(context.careerId, {
            accessToken,
            includeInactive: false,
            onUnauthorized: auth.logout,
            signal
          }),
          canManageCatalog
            ? getTeachers({
                accessToken,
                includeInactive: false,
                onUnauthorized: auth.logout,
                signal
              })
            : Promise.resolve([] as TeacherDto[]),
          getTeacherSubjectAssignments(
            {
              includeInactive: false,
              careerId: context.careerId,
              academicCycleId: context.academicCycleId || undefined
            },
            { accessToken, onUnauthorized: auth.logout, signal }
          ),
          context.academicCycleId
            ? getSubjectEnrollments({
                accessToken,
                onUnauthorized: auth.logout,
                careerId: context.careerId,
                academicCycleId: context.academicCycleId,
                signal
              })
            : Promise.resolve([] as SubjectEnrollmentDto[])
        ]);
        setSubjects(nextSubjects);
        setTeachers(nextTeachers);
        setSubjectAssignments(nextAssignments);
        setSubjectEnrollments(nextEnrollments);
        setState('ready');
      } catch (loadError) {
        if (signal.aborted) {
          return;
        }

        setError(getFriendlyCatalogError(loadError, 'No fue posible cargar materias.'));
        setState('error');
      }
    }

    void loadPage(abortController.signal);
    return () => abortController.abort();
  }, [accessToken, auth.logout, canManageCatalog, canReadCatalog, context.academicCycleId, context.careerId]);

  useEffect(() => {
    setYearFilter('');
    setSubjectSearch('');
  }, [context.careerId]);

  useEffect(() => {
    setCreateForm({ careerId: context.careerId, code: '', name: '', year: 1, period: 'Annual' });
    setEditingSubject(null);
    setDeletingSubject(null);
    setAssigningSubject(null);
    setEnrollmentSubject(null);
    setEnrollmentValue('');
    setRemovingAssignment(null);
    resetImportState();
  }, [context.academicCycleId, context.careerId]);

  const years = useMemo(
    () => Array.from(new Set(subjects.map((subject) => subject.year))).sort((left, right) => left - right),
    [subjects]
  );
  const query = subjectSearch.trim().toLocaleLowerCase('es-AR');
  const filteredSubjects = subjects.filter((subject) =>
    (!yearFilter || subject.year === Number(yearFilter))
    && (!query || subject.name.toLocaleLowerCase('es-AR').includes(query) || subject.code.includes(query)));
  const groupedSubjects = groupSubjectsByYear(filteredSubjects);
  const assignmentsBySubject = useMemo(() => {
    const map = new Map<string, TeacherSubjectAssignmentDto[]>();
    subjectAssignments.forEach((assignment) => {
      map.set(assignment.subjectId, [...(map.get(assignment.subjectId) ?? []), assignment]);
    });
    return map;
  }, [subjectAssignments]);
  const enrollmentsBySubject = useMemo(() => {
    const map = new Map<string, SubjectEnrollmentDto>();
    subjectEnrollments.forEach((enrollment) => {
      map.set(enrollment.subjectId, enrollment);
    });
    return map;
  }, [subjectEnrollments]);
  const assignedTeacherIdsForForm = useMemo(() => {
    if (!assigningSubject || !assignmentForm.academicCycleId) {
      return new Set<string>();
    }

    return new Set(
      subjectAssignments
        .filter(
          (assignment) =>
            assignment.subjectId === assigningSubject.id &&
            assignment.academicCycleId === assignmentForm.academicCycleId &&
            assignment.isActive
        )
        .map((assignment) => assignment.teacherId)
    );
  }, [assignmentForm.academicCycleId, assigningSubject, subjectAssignments]);
  const availableTeachersForAssignment = useMemo(
    () => teachers.filter((teacher) => !assignedTeacherIdsForForm.has(teacher.id)),
    [assignedTeacherIdsForForm, teachers]
  );
  const guard = useContextGuard();

  if (guard) {
    return guard;
  }

  if (!canReadCatalog) {
    return <PermissionPanel message="No tenés permisos para consultar materias." />;
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !context.careerId || busy) {
      return;
    }

    setBusy(true);
    setFormError(null);

    try {
      await createSubject(
        {
          ...createForm,
          careerId: context.careerId,
          code: createForm.code.trim(),
          name: createForm.name.trim()
        },
        { accessToken, onUnauthorized: auth.logout }
      );
      await reloadSubjects();
      setCreateForm({ careerId: context.careerId, code: '', name: '', year: 1, period: 'Annual' });
      setShowCreateModal(false);
      toast.success('Materia creada', 'La materia quedó disponible en la carrera seleccionada.');
    } catch (createError) {
      const message = getFriendlyCatalogError(createError, 'No fue posible crear la materia.');
      setFormError(message);
      toast.error('No se pudo crear la materia', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !editingSubject || busy) {
      return;
    }

    setBusy(true);
    setFormError(null);

    try {
      await updateSubject(
        editingSubject.id,
        { ...editForm, name: editForm.name.trim() },
        { accessToken, onUnauthorized: auth.logout }
      );
      await reloadSubjects();
      setEditingSubject(null);
      toast.success('Materia actualizada', 'Los cambios se guardaron correctamente.');
    } catch (updateError) {
      const message = getFriendlyCatalogError(updateError, 'No fue posible actualizar la materia.');
      setFormError(message);
      toast.error('No se pudo actualizar la materia', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteSubject() {
    if (!accessToken || !deletingSubject || busy) {
      return;
    }

    setBusy(true);

    try {
      await deactivateSubject(deletingSubject.id, { accessToken, onUnauthorized: auth.logout });
      await reloadSubjects();
      toast.success('Materia eliminada', 'La materia fue desactivada. Su historial académico se conserva.');
      setDeletingSubject(null);
    } catch (deleteError) {
      const message = getFriendlyCatalogError(deleteError, 'No fue posible eliminar la materia.');
      toast.error('No se pudo eliminar la materia', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !assigningSubject || busy) {
      return;
    }

    setBusy(true);
    setFormError(null);

    try {
      await createTeacherSubjectAssignment(
        {
          ...assignmentForm,
          subjectId: assigningSubject.id,
          teachingRole: assignmentForm.teachingRole.trim()
        },
        { accessToken, onUnauthorized: auth.logout }
      );
      await reloadSubjects();
      setAssigningSubject(null);
      toast.success(
        'Docente agregado',
        `El docente quedó agregado a ${assigningSubject.name}. La materia puede tener varios docentes en el mismo ciclo lectivo.`
      );
    } catch (assignmentError) {
      const message = getFriendlyCatalogError(assignmentError, 'No fue posible asignar el docente.');
      setFormError(message);
      toast.error('No se pudo asignar el docente', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveTeacherAssignment() {
    if (!accessToken || !removingAssignment || busy) {
      return;
    }

    setBusy(true);

    try {
      await deactivateTeacherSubjectAssignment(removingAssignment.id, {
        accessToken,
        onUnauthorized: auth.logout
      });
      await reloadSubjects();
      setRemovingAssignment(null);
      toast.success(
        'Docente quitado de la materia',
        'Se desactivó solamente esta asignación. El docente, la materia y el historial se conservan.'
      );
    } catch (removeError) {
      const message = getFriendlyCatalogError(removeError, 'No fue posible quitar el docente de la materia.');
      toast.error('No se pudo quitar el docente', message);
    } finally {
      setBusy(false);
    }
  }

  function openEdit(subject: SubjectDto) {
    setFormError(null);
    setEditForm({ name: subject.name, year: subject.year, period: subject.period });
    setEditingSubject(subject);
  }

  function openAssignTeacher(subject: SubjectDto) {
    setFormError(null);
    setAssignmentForm({
      teacherId: '',
      subjectId: subject.id,
      academicCycleId: context.academicCycleId,
      teachingRole: ''
    });
    setAssigningSubject(subject);
  }

  function openEnrollmentModal(subject: SubjectDto) {
    const enrollment = enrollmentsBySubject.get(subject.id);
    setFormError(null);
    setEnrollmentSubject(subject);
    setEnrollmentValue(enrollment ? String(enrollment.enrolledStudentCount) : '');
  }

  async function handleSaveEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !enrollmentSubject || !context.academicCycleId || busy) {
      return;
    }

    const enrolledStudentCount = Number(enrollmentValue);

    if (!Number.isInteger(enrolledStudentCount) || enrolledStudentCount <= 0) {
      setFormError('Ingresá una cantidad de alumnos mayor a cero.');
      return;
    }

    setBusy(true);
    setFormError(null);

    try {
      await setSubjectEnrollment(
        enrollmentSubject.id,
        context.academicCycleId,
        enrolledStudentCount,
        { accessToken, onUnauthorized: auth.logout }
      );
      await reloadSubjects();
      setEnrollmentSubject(null);
      setEnrollmentValue('');
      toast.success('Matrícula guardada correctamente.');
    } catch (enrollmentError) {
      const message = getFriendlyCatalogError(enrollmentError, 'No fue posible guardar la matrícula.');
      setFormError(message);
      toast.error('No fue posible guardar la matrícula.', message);
    } finally {
      setBusy(false);
    }
  }

  function resetImportState() {
    setShowImportModal(false);
    setImportStep('prepare');
    setImportFile(null);
    setImportPreview(null);
    setImportResult(null);
    setImportError(null);
    setConfirmingImport(false);
  }

  function handleImportFile(file: File | null) {
    setImportPreview(null);
    setImportResult(null);
    setImportError(null);

    if (!file) {
      setImportFile(null);
      return;
    }

    if (!isSubjectEnrollmentImportFileAllowed(file)) {
      setImportFile(null);
      setImportError('Seleccioná un archivo CSV o Excel .xlsx.');
      return;
    }

    if (file.size > SUBJECT_ENROLLMENT_IMPORT_MAX_FILE_SIZE_BYTES) {
      setImportFile(null);
      setImportError('El archivo supera el tamaño máximo permitido de 5 MB.');
      return;
    }

    setImportFile(file);
  }

  async function handleDownloadEnrollmentTemplate(format: 'xlsx' | 'csv') {
    if (!accessToken || !context.careerId || !context.academicCycleId || busy) {
      return;
    }

    setBusy(true);
    setImportError(null);

    try {
      const response = await downloadSubjectEnrollmentImportTemplate(
        context.careerId,
        context.academicCycleId,
        format,
        { accessToken, onUnauthorized: auth.logout }
      );
      downloadBlob(response.blob, getDownloadFileName(response.contentDisposition, `matriculas.${format}`));
    } catch (downloadError) {
      const message = getFriendlyCatalogError(downloadError, 'No fue posible descargar la plantilla.');
      setImportError(message);
      toast.error('No se pudo descargar la plantilla', message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePreviewImport() {
    if (!accessToken || !context.careerId || !context.academicCycleId || !importFile || busy) {
      return;
    }

    setBusy(true);
    setImportError(null);

    try {
      const preview = await previewSubjectEnrollmentImport(
        context.careerId,
        context.academicCycleId,
        importFile,
        { accessToken, onUnauthorized: auth.logout }
      );
      setImportPreview(preview);
      setImportStep('preview');
    } catch (previewError) {
      const message = getFriendlyCatalogError(previewError, 'No fue posible revisar el archivo.');
      setImportError(message);
      toast.error('No se pudo revisar el archivo', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCommitImport() {
    if (!accessToken || !context.careerId || !context.academicCycleId || !importFile || busy) {
      return;
    }

    setBusy(true);
    setImportError(null);

    try {
      const result = await importSubjectEnrollments(
        context.careerId,
        context.academicCycleId,
        importFile,
        { accessToken, onUnauthorized: auth.logout }
      );
      setImportResult(result);
      setImportStep('done');
      setConfirmingImport(false);
      await reloadSubjects();
      toast.success('Matrículas importadas correctamente.');
    } catch (commitError) {
      const message = getFriendlyCatalogError(commitError, 'No fue posible importar las matrículas.');
      setImportError(message);
      setImportStep('preview');
      setConfirmingImport(false);
      toast.error('No se pudieron importar las matrículas', message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="app-content academic-page subject-catalog">
      <header className="subject-catalog__header">
        <h2>Materias</h2>
        {canManageCatalog ? (
          <div className="toolbar-actions">
            <button
              className="secondary-button"
              disabled={!context.academicCycleId}
              onClick={() => {
                setShowImportModal(true);
                setImportStep('prepare');
                setImportError(null);
              }}
              type="button"
            >
              Importar matrículas
            </button>
            <button
              className="primary-button"
              onClick={() => {
                setFormError(null);
                setCreateForm({ careerId: context.careerId, code: '', name: '', year: 1, period: 'Annual' });
                setShowCreateModal(true);
              }}
              type="button"
            >
              Nueva materia
            </button>
          </div>
        ) : null}
      </header>

      <div className="subject-catalog__filters">
        <label>
          <span>Buscar materia</span>
          <input className="text-input" onChange={(event) => setSubjectSearch(event.target.value)} type="search" value={subjectSearch} />
        </label>
        <label>
          <span id="subject-year-filter-label">Año de carrera</span>
          <select aria-labelledby="subject-year-filter-label" className="text-input" onChange={(event) => setYearFilter(event.target.value)} value={yearFilter}>
            <option value="">Todos los años</option>
            {years.map((year) => (
              <option key={year} value={year}>{formatSubjectYear(year)}</option>
            ))}
          </select>
        </label>
      </div>

      {!context.selectedAcademicCycle ? (
        <p className="inline-message">Seleccioná un ciclo lectivo para consultar o cargar matrículas.</p>
      ) : null}

      <Modal
        description={`La materia quedará asociada a ${context.selectedCareer?.name ?? 'la carrera seleccionada'}.`}
        open={showCreateModal}
        onClose={() => {
          if (!busy) {
            setShowCreateModal(false);
            setFormError(null);
          }
        }}
        closeDisabled={busy}
        title="Nueva materia"
      >
        <form className="modal-form" onSubmit={handleCreate}>
          <label>
            <span>Código</span>
            <input autoFocus className="text-input" disabled={busy} required value={createForm.code} onChange={(event) => setCreateForm((current) => ({ ...current, code: event.target.value }))} />
          </label>
          <label>
            <span>Nombre</span>
            <input className="text-input" disabled={busy} required value={createForm.name} onChange={(event) => setCreateForm((current) => ({ ...current, name: event.target.value }))} />
          </label>
          <SubjectEditableFields disabled={busy} form={createForm} onChange={setCreateForm} />
          {formError ? <p className="submit-error" role="alert">{formError}</p> : null}
          <div className="modal-footer-actions">
            <button className="secondary-button" disabled={busy} onClick={() => { setShowCreateModal(false); setFormError(null); }} type="button">Cancelar</button>
            <button className="primary-button" disabled={busy} type="submit">{busy ? 'Creando...' : 'Crear materia'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        description="Registrá la cantidad de alumnos inscriptos para esta materia y ciclo lectivo."
        open={enrollmentSubject !== null}
        onClose={() => {
          if (!busy) {
            setEnrollmentSubject(null);
            setEnrollmentValue('');
            setFormError(null);
          }
        }}
        closeDisabled={busy}
        title="Cantidad de alumnos inscriptos"
      >
        {enrollmentSubject ? (
          <form className="modal-form" onSubmit={handleSaveEnrollment}>
            <div className="enrollment-context">
              <div><span>Materia</span><strong>{enrollmentSubject.name}</strong></div>
              <div><span>Carrera</span><strong>{context.selectedCareer?.name}</strong></div>
              <div><span>Ciclo lectivo</span><strong>{context.selectedAcademicCycle ? formatAcademicCycle(context.selectedAcademicCycle) : 'Sin ciclo seleccionado'}</strong></div>
            </div>
            <label>
              <span>Alumnos inscriptos</span>
              <input
                autoFocus
                className="text-input"
                disabled={busy}
                min={1}
                onChange={(event) => setEnrollmentValue(event.target.value)}
                required
                step={1}
                type="number"
                value={enrollmentValue}
              />
              <small>
                Este valor se utilizará para calcular la participación y limitar la cantidad máxima de respuestas en nuevas encuestas de estudiantes.
              </small>
            </label>
            {enrollmentsBySubject.has(enrollmentSubject.id) ? (
              <p className="form-helper">
                Las encuestas ya creadas conservan la cantidad de alumnos registrada al momento de su creación.
              </p>
            ) : null}
            {formError ? <p className="submit-error" role="alert">{formError}</p> : null}
            <div className="modal-footer-actions">
              <button className="secondary-button" disabled={busy} onClick={() => { setEnrollmentSubject(null); setEnrollmentValue(''); setFormError(null); }} type="button">Cancelar</button>
              <button className="primary-button" disabled={busy || !context.academicCycleId} type="submit">{busy ? 'Guardando...' : 'Guardar'}</button>
            </div>
          </form>
        ) : null}
      </Modal>

      <SubjectEnrollmentImportModal
        busy={busy}
        file={importFile}
        importError={importError}
        open={showImportModal}
        preview={importPreview}
        result={importResult}
        selectedAcademicCycle={context.selectedAcademicCycle}
        selectedCareerName={context.selectedCareer?.name ?? 'Carrera seleccionada'}
        step={importStep}
        onClose={() => {
          if (!busy) {
            resetImportState();
          }
        }}
        onDownloadTemplate={(format) => void handleDownloadEnrollmentTemplate(format)}
        onFileChange={handleImportFile}
        onPreview={() => void handlePreviewImport()}
        onRemoveFile={() => handleImportFile(null)}
        onReturnToPrepare={() => {
          setImportStep('prepare');
          setImportPreview(null);
          setImportError(null);
        }}
        onConfirm={() => setConfirmingImport(true)}
      />

      <ConfirmDialog
        busy={busy}
        confirmLabel="Importar matrículas"
        message={
          importPreview
            ? `Se crearán ${importPreview.createRows} matrículas y se actualizarán ${importPreview.updateRows}. Las filas sin cambios se conservarán igual.`
            : ''
        }
        onCancel={() => setConfirmingImport(false)}
        onConfirm={() => void handleCommitImport()}
        open={confirmingImport}
        title="¿Importar estas matrículas?"
      />

      <Modal
        description={editingSubject ? `Código ${editingSubject.code}. El código no cambia para preservar referencias históricas.` : undefined}
        open={editingSubject !== null}
        onClose={() => {
          if (!busy) {
            setEditingSubject(null);
            setFormError(null);
          }
        }}
        closeDisabled={busy}
        title="Editar materia"
      >
        <form className="modal-form" onSubmit={handleUpdate}>
          <label>
            <span>Nombre</span>
            <input autoFocus className="text-input" disabled={busy} required value={editForm.name} onChange={(event) => setEditForm((current) => ({ ...current, name: event.target.value }))} />
          </label>
          <SubjectEditableFields disabled={busy} form={editForm} onChange={setEditForm} />
          {formError ? <p className="submit-error" role="alert">{formError}</p> : null}
          <div className="modal-footer-actions">
            <button className="secondary-button" disabled={busy} onClick={() => { setEditingSubject(null); setFormError(null); }} type="button">Cancelar</button>
            <button className="primary-button" disabled={busy} type="submit">{busy ? 'Guardando...' : 'Guardar cambios'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        description={assigningSubject ? `Agregá un docente a ${assigningSubject.name}. Podés repetir esta acción para incorporar varios docentes en el mismo ciclo lectivo.` : undefined}
        open={assigningSubject !== null}
        onClose={() => {
          if (!busy) {
            setAssigningSubject(null);
            setFormError(null);
          }
        }}
        closeDisabled={busy}
        title="Agregar docente a materia"
      >
        <form className="modal-form" onSubmit={handleAssignTeacher}>
          <label>
            <span>Docente</span>
            <select autoFocus className="text-input" disabled={busy} required value={assignmentForm.teacherId} onChange={(event) => setAssignmentForm((current) => ({ ...current, teacherId: event.target.value }))}>
              <option value="">Seleccionar docente...</option>
              {[...availableTeachersForAssignment].sort((left, right) => `${left.lastName} ${left.firstName}`.localeCompare(`${right.lastName} ${right.firstName}`)).map((teacher) => (
                <option key={teacher.id} value={teacher.id}>{teacher.lastName}, {teacher.firstName}</option>
              ))}
            </select>
          </label>
          <AssignmentCycleAndRoleFields
            academicCycles={context.academicCycles}
            disabled={busy}
            form={assignmentForm}
            onChange={setAssignmentForm}
          />
          {teachers.length === 0 ? <p className="form-helper">Primero creá un docente desde el apartado Docentes.</p> : null}
          {teachers.length > 0 && assignmentForm.academicCycleId && availableTeachersForAssignment.length === 0 ? (
            <p className="form-helper">Todos los docentes activos ya están asignados a esta materia en el ciclo elegido.</p>
          ) : null}
          {formError ? <p className="submit-error" role="alert">{formError}</p> : null}
          <div className="modal-footer-actions">
            <button className="secondary-button" disabled={busy} onClick={() => { setAssigningSubject(null); setFormError(null); }} type="button">Cancelar</button>
            <button className="primary-button" disabled={busy || availableTeachersForAssignment.length === 0} type="submit">{busy ? 'Agregando...' : 'Agregar docente'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        busy={busy}
        confirmLabel="Eliminar materia"
        message={deletingSubject ? `Se desactivará “${deletingSubject.name}”. El historial y los resultados existentes se conservarán.` : ''}
        onCancel={() => setDeletingSubject(null)}
        onConfirm={() => void handleDeleteSubject()}
        open={deletingSubject !== null}
        title="¿Eliminar esta materia?"
        tone="danger"
      />

      <ConfirmDialog
        busy={busy}
        confirmLabel="Quitar docente"
        message={
          removingAssignment
            ? `Se quitará a ${removingAssignment.teacherFullName} de ${removingAssignment.subjectName} para ${removingAssignment.academicCycleYear} · ${formatPeriod(removingAssignment.academicCyclePeriod)}. Las demás asignaciones docentes de la materia no se modificarán.`
            : ''
        }
        onCancel={() => setRemovingAssignment(null)}
        onConfirm={() => void handleRemoveTeacherAssignment()}
        open={removingAssignment !== null}
        title="¿Quitar docente de esta materia?"
        tone="danger"
      />

      {state === 'loading' ? <LoadingStatus>Cargando materias…</LoadingStatus> : null}
      {state === 'error' ? <p className="submit-error" role="alert">{error}</p> : null}
      {state === 'ready' && filteredSubjects.length === 0 ? (
        <div className="empty-detail">
          <h3>{subjects.length ? 'No hay materias con esos filtros.' : 'No hay materias activas para esta carrera.'}</h3>
        </div>
      ) : null}
      <div className="subject-list">
        {groupedSubjects.map(([year, yearSubjects]) => (
          <section className="subject-list__group" key={year} aria-labelledby={`subject-year-${year}`}>
            <header className="subject-list__heading">
              <h3 id={`subject-year-${year}`}>{formatSubjectYear(year)}</h3>
              <span>{yearSubjects.length} {yearSubjects.length === 1 ? 'materia' : 'materias'}</span>
            </header>
            <ul className="subject-list__rows">
              {yearSubjects.map((subject) => {
                const assignedTeachers = assignmentsBySubject.get(subject.id) ?? [];
                const enrollment = enrollmentsBySubject.get(subject.id);
                const enrollmentLabel = enrollment
                  ? `${enrollment.enrolledStudentCount} inscriptos`
                  : 'Sin matrícula';
                return (
                  <li className="subject-list__row" key={subject.id}>
                    <div className="subject-list__main">
                      <h4>{subject.name}</h4>
                      <p>{formatPeriod(subject.period)} <span>{subject.code}</span></p>
                    </div>
                    {canManageCatalog ? (
                      <div className="subject-list__actions" role="group" aria-label={`Acciones para ${subject.name}`}>
                        <SubjectIconButton action="teacher" label="Agregar docente" subject={subject.name} onClick={() => openAssignTeacher(subject)} />
                        <SubjectIconButton action="edit" label="Editar materia" subject={subject.name} onClick={() => openEdit(subject)} />
                        <SubjectIconButton action="delete" label="Eliminar materia" subject={subject.name} onClick={() => setDeletingSubject(subject)} />
                      </div>
                    ) : null}
                    <div className="subject-list__meta">
                      {context.selectedAcademicCycle ? (
                        canManageCatalog ? (
                          <button className="subject-list__enrollment" aria-label={`${enrollment ? 'Editar' : 'Cargar'} matrícula de ${subject.name}`}
                            title={enrollment ? 'Editar matrícula' : 'Cargar matrícula'} onClick={() => openEnrollmentModal(subject)} type="button">
                            {enrollmentLabel}
                          </button>
                        ) : <span>{enrollmentLabel}</span>
                      ) : null}
                      {assignedTeachers.length > 0 ? (
                        <details className="subject-list__teachers">
                          <summary>{assignedTeachers.length} {assignedTeachers.length === 1 ? 'docente' : 'docentes'}</summary>
                          <ul>
                            {assignedTeachers.map((assignment) => (
                              <li key={assignment.id}>
                                <div>
                                  <strong>{assignment.teacherFullName}</strong>
                                  <small>
                                    {assignment.teachingRole}
                                    {!context.selectedAcademicCycle
                                      ? ` · ${assignment.academicCycleYear} · ${formatPeriod(assignment.academicCyclePeriod)}`
                                      : ''}
                                  </small>
                                </div>
                                {canManageCatalog ? (
                                  <button aria-label={`Quitar a ${assignment.teacherFullName} de ${subject.name}`}
                                    className="text-danger-button" onClick={() => setRemovingAssignment(assignment)} type="button">
                                    Quitar
                                  </button>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : <span>Sin docentes</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

function SubjectIconButton({ action, label, subject, onClick }: {
  action: 'teacher' | 'edit' | 'delete';
  label: string;
  subject: string;
  onClick: () => void;
}) {
  const icon = action === 'teacher' ? 'personAdd' : action === 'delete' ? 'remove' : 'edit';
  return <IconButton className="subject-icon-button" danger={action === 'delete'} icon={icon} label={`${label}: ${subject}`} onClick={onClick} tooltip={label} />;
}

interface SubjectEnrollmentImportModalProps {
  busy: boolean;
  file: File | null;
  importError: string | null;
  open: boolean;
  preview: SubjectEnrollmentImportPreviewDto | null;
  result: {
    createdCount: number;
    updatedCount: number;
    unchangedCount: number;
    totalProcessed: number;
  } | null;
  selectedAcademicCycle: AcademicCycleDto | null;
  selectedCareerName: string;
  step: 'prepare' | 'preview' | 'done';
  onClose: () => void;
  onConfirm: () => void;
  onDownloadTemplate: (format: 'xlsx' | 'csv') => void;
  onFileChange: (file: File | null) => void;
  onPreview: () => void;
  onRemoveFile: () => void;
  onReturnToPrepare: () => void;
}

function SubjectEnrollmentImportModal({
  busy,
  file,
  importError,
  open,
  preview,
  result,
  selectedAcademicCycle,
  selectedCareerName,
  step,
  onClose,
  onConfirm,
  onDownloadTemplate,
  onFileChange,
  onPreview,
  onRemoveFile,
  onReturnToPrepare
}: SubjectEnrollmentImportModalProps) {
  const hasPreviewErrors = (preview?.errorRows ?? 0) > 0;

  return (
    <Modal
      closeDisabled={busy}
      description="Importá matrículas desde una plantilla CSV o Excel para la carrera y el ciclo seleccionados."
      onClose={onClose}
      open={open}
      title="Importar matrículas"
    >
      <div className="import-wizard">
        <ol className="import-steps" aria-label="Pasos de importación">
          <li className={step === 'prepare' ? 'active' : undefined}>Preparar archivo</li>
          <li className={step === 'preview' ? 'active' : undefined}>Revisar datos</li>
          <li className={step === 'done' ? 'active' : undefined}>Confirmar</li>
        </ol>

        {step === 'prepare' ? (
          <div className="import-step-panel">
            <div className="enrollment-context">
              <div><span>Carrera</span><strong>{selectedCareerName}</strong></div>
              <div><span>Ciclo lectivo</span><strong>{selectedAcademicCycle ? formatAcademicCycle(selectedAcademicCycle) : 'Sin ciclo seleccionado'}</strong></div>
            </div>
            <div className="import-template-actions">
              <button className="secondary-button" disabled={busy || !selectedAcademicCycle} onClick={() => onDownloadTemplate('xlsx')} type="button">
                Descargar plantilla Excel
              </button>
              <button className="secondary-button" disabled={busy || !selectedAcademicCycle} onClick={() => onDownloadTemplate('csv')} type="button">
                Descargar CSV
              </button>
            </div>
            <p className="form-helper">Completá únicamente la columna AlumnosInscriptos. El archivo puede tener hasta 5 MB y 2000 filas.</p>

            <label
              className="import-dropzone"
              htmlFor="subject-enrollment-import-file"
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  document.getElementById('subject-enrollment-import-file')?.click();
                }
              }}
              tabIndex={0}
            >
              <strong>Seleccionar archivo</strong>
              <span>CSV o Excel .xlsx</span>
              <input
                accept=".csv,.xlsx"
                disabled={busy}
                id="subject-enrollment-import-file"
                onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
                type="file"
              />
            </label>

            {file ? (
              <div className="import-file-summary">
                <div>
                  <strong>{file.name}</strong>
                  <small>{formatBytes(file.size)}</small>
                </div>
                <button className="text-danger-button" disabled={busy} onClick={onRemoveFile} type="button">Quitar</button>
              </div>
            ) : null}

            {importError ? <p className="submit-error" role="alert">{importError}</p> : null}

            <div className="modal-footer-actions">
              <button className="secondary-button" disabled={busy} onClick={onClose} type="button">Cancelar</button>
              <button className="primary-button" disabled={busy || !file || !selectedAcademicCycle} onClick={onPreview} type="button">
                {busy ? 'Revisando...' : 'Revisar archivo'}
              </button>
            </div>
          </div>
        ) : null}

        {step === 'preview' && preview ? (
          <div className="import-step-panel">
            <div className="import-summary-grid">
              <MetricPill label="Filas" value={preview.totalRows} />
              <MetricPill label="Crear" value={preview.createRows} />
              <MetricPill label="Actualizar" value={preview.updateRows} />
              <MetricPill label="Sin cambios" value={preview.unchangedRows} />
              <MetricPill label="Errores" tone={preview.errorRows > 0 ? 'danger' : 'neutral'} value={preview.errorRows} />
            </div>

            {hasPreviewErrors ? (
              <p className="submit-error" role="alert">Corregí los errores en el archivo y volvé a cargarlo.</p>
            ) : null}
            {importError ? <p className="submit-error" role="alert">{importError}</p> : null}

            <div className="import-preview-table" role="region" aria-label="Vista previa de matrículas" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Fila</th>
                    <th>Código</th>
                    <th>Materia</th>
                    <th>Actual</th>
                    <th>Nuevo</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={`${row.rowNumber}-${row.subjectCode}`}>
                      <td>{row.rowNumber}</td>
                      <td>{row.subjectCode || '-'}</td>
                      <td>
                        <strong>{row.subjectName ?? row.providedSubjectName ?? '-'}</strong>
                        {row.errorMessage ? <small>{row.errorMessage}</small> : null}
                      </td>
                      <td>{row.currentEnrolledStudentCount ?? '-'}</td>
                      <td>{row.newEnrolledStudentCount ?? '-'}</td>
                      <td><span className={`import-status import-status--${row.status.toLowerCase()}`}>{getImportStatusLabel(row.status)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="import-preview-cards">
              {preview.rows.map((row) => (
                <article className={`import-preview-card import-preview-card--${row.status.toLowerCase()}`} key={`${row.rowNumber}-${row.subjectCode}`}>
                  <div>
                    <strong>{row.subjectName ?? row.providedSubjectName ?? 'Materia no encontrada'}</strong>
                    <span>{row.subjectCode || 'Sin código'} · Fila {row.rowNumber}</span>
                  </div>
                  <span className={`import-status import-status--${row.status.toLowerCase()}`}>{getImportStatusLabel(row.status)}</span>
                  <dl>
                    <div><dt>Actual</dt><dd>{row.currentEnrolledStudentCount ?? '-'}</dd></div>
                    <div><dt>Nuevo</dt><dd>{row.newEnrolledStudentCount ?? '-'}</dd></div>
                  </dl>
                  {row.errorMessage ? <p>{row.errorMessage}</p> : null}
                </article>
              ))}
            </div>

            <div className="modal-footer-actions">
              <button className="secondary-button" disabled={busy} onClick={onReturnToPrepare} type="button">Volver</button>
              <button className="primary-button" disabled={busy || hasPreviewErrors || preview.validRows === 0} onClick={onConfirm} type="button">
                Importar matrículas
              </button>
            </div>
          </div>
        ) : null}

        {step === 'done' && result ? (
          <div className="import-step-panel">
            <div className="success-panel">
              <h3>Matrículas importadas correctamente.</h3>
              <p>Se procesaron {result.totalProcessed} filas: {result.createdCount} creadas, {result.updatedCount} actualizadas y {result.unchangedCount} sin cambios.</p>
            </div>
            <div className="modal-footer-actions">
              <button className="primary-button" onClick={onClose} type="button">Cerrar</button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

function MetricPill({ label, value, tone = 'neutral' }: { label: string; value: number; tone?: 'neutral' | 'danger' }) {
  return (
    <div className={`metric-pill metric-pill--${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function ContextTeachersPage() {
  const auth = useAuth();
  const context = useAcademicContext();
  const toast = useToast();
  const [, setSearchParams] = useSearchParams();
  const [teachers, setTeachers] = useState<TeacherDto[]>([]);
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [assignments, setAssignments] = useState<TeacherSubjectAssignmentDto[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [teacherForm, setTeacherForm] = useState<CreateTeacherRequest>({ firstName: '', lastName: '', email: null });
  const [newTeacherAssignment, setNewTeacherAssignment] = useState<CreateTeacherSubjectAssignmentRequest>({
    teacherId: '',
    subjectId: '',
    academicCycleId: '',
    teachingRole: ''
  });
  const [assignmentForm, setAssignmentForm] = useState<CreateTeacherSubjectAssignmentRequest>({
    teacherId: '',
    subjectId: '',
    academicCycleId: '',
    teachingRole: ''
  });
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createdTeacherId, setCreatedTeacherId] = useState<string | null>(null);
  const createLock = useRef(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const [editingTeacher, setEditingTeacher] = useState<TeacherDto | null>(null);
  const [assigningTeacher, setAssigningTeacher] = useState<TeacherDto | null>(null);
  const [removingTeacher, setRemovingTeacher] = useState<TeacherDto | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const accessToken = auth.accessToken;
  const canReadCatalog = auth.hasPermission(READ_CATALOG) || auth.hasPermission(MANAGE_CATALOG);
  const canManageCatalog = auth.hasPermission(MANAGE_CATALOG);
  const canAssignNewTeacher = subjects.length > 0 && context.academicCycles.length > 0;

  const closeCreateTeacher = useCallback(() => {
    if (createLock.current) return;
    setShowCreateModal(false);
    setFormError(null);
    requestAnimationFrame(() => createButton.current?.focus());
  }, []);

  async function reloadTeacherData() {
    if (!accessToken || !context.careerId) {
      return;
    }

    const [nextTeachers, nextAssignments] = await Promise.all([
      getCareerTeachers(context.careerId, {
        accessToken,
        academicCycleId: context.academicCycleId,
        includeInactive: false,
        onUnauthorized: auth.logout
      }),
      getTeacherSubjectAssignments(
        {
          includeInactive: false,
          careerId: context.careerId,
          academicCycleId: context.academicCycleId
        },
        { accessToken, onUnauthorized: auth.logout }
      )
    ]);
    setTeachers(nextTeachers);
    setAssignments(nextAssignments);
  }

  useEffect(() => {
    if (!accessToken || !context.careerId || !canReadCatalog) {
      setTeachers([]);
      setSubjects([]);
      setAssignments([]);
      setState('ready');
      return;
    }

    const abortController = new AbortController();

    async function loadPage() {
      if (!accessToken) {
        return;
      }

      setState('loading');
      setError(null);

      try {
        const [nextTeachers, nextAssignments, nextSubjects] = await Promise.all([
          getCareerTeachers(context.careerId, {
            accessToken,
            academicCycleId: context.academicCycleId,
            includeInactive: false,
            onUnauthorized: auth.logout,
            signal: abortController.signal
          }),
          getTeacherSubjectAssignments(
            {
              includeInactive: false,
              careerId: context.careerId,
              academicCycleId: context.academicCycleId
            },
            { accessToken, onUnauthorized: auth.logout, signal: abortController.signal }
          ),
          getSubjects(context.careerId, {
            accessToken,
            includeInactive: false,
            onUnauthorized: auth.logout,
            signal: abortController.signal
          })
        ]);
        setTeachers(nextTeachers);
        setAssignments(nextAssignments);
        setSubjects(nextSubjects);
        setState('ready');
      } catch (loadError) {
        if (abortController.signal.aborted) {
          return;
        }

        setError(getFriendlyCatalogError(loadError, 'No fue posible cargar docentes.'));
        setState('error');
      }
    }

    void loadPage();
    return () => abortController.abort();
  }, [accessToken, auth.logout, canReadCatalog, context.academicCycleId, context.careerId]);

  useEffect(() => {
    setShowCreateModal(false);
    setEditingTeacher(null);
    setAssigningTeacher(null);
    setRemovingTeacher(null);
  }, [context.academicCycleId, context.careerId]);

  const assignmentsByTeacher = useMemo(() => {
    const map = new Map<string, TeacherSubjectAssignmentDto[]>();
    assignments.forEach((assignment) => {
      map.set(assignment.teacherId, [...(map.get(assignment.teacherId) ?? []), assignment]);
    });
    return map;
  }, [assignments]);
  const guard = useContextGuard();

  if (guard) {
    return guard;
  }

  if (!canReadCatalog) {
    return <PermissionPanel message="No tenés permisos para consultar docentes." />;
  }

  function openCreateTeacher(event: MouseEvent<HTMLButtonElement>) {
    createButton.current = event.currentTarget;
    setFormError(null);
    setTeacherForm(emptyTeacherForm);
    setCreatedTeacherId(null);
    setNewTeacherAssignment({
      teacherId: '',
      subjectId: '',
      academicCycleId: context.academicCycleId,
      teachingRole: ''
    });
    setShowCreateModal(true);
  }

  function openEditTeacher(teacher: TeacherDto) {
    setFormError(null);
    setTeacherForm({ firstName: teacher.firstName, lastName: teacher.lastName, email: teacher.email });
    setEditingTeacher(teacher);
  }

  function openAssignTeacher(teacher: TeacherDto) {
    setFormError(null);
    setAssignmentForm({
      teacherId: teacher.id,
      subjectId: '',
      academicCycleId: context.academicCycleId,
      teachingRole: ''
    });
    setAssigningTeacher(teacher);
  }

  async function handleCreateTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || busy || createLock.current) return;

    const teacher = normalizeNewTeacher(teacherForm);
    const validationError = createdTeacherId ? null : validateNewTeacher(teacher);
    const { subjectId, academicCycleId } = newTeacherAssignment;
    const teachingRole = newTeacherAssignment.teachingRole.trim();

    if (validationError) {
      setFormError(validationError);
      return;
    }
    if (!subjects.some((subject) => subject.id === subjectId)) {
      setFormError('Seleccioná una materia de esta carrera.');
      return;
    }
    if (!context.academicCycles.some((cycle) => cycle.id === academicCycleId)) {
      setFormError('Seleccioná un ciclo lectivo activo.');
      return;
    }
    if (!teachingRole || teachingRole.length > 100) {
      setFormError('Ingresá un rol docente de hasta 100 caracteres.');
      return;
    }

    createLock.current = true;
    setBusy(true);
    setFormError(null);
    const runtime = { accessToken, onUnauthorized: auth.logout };
    let teacherId = createdTeacherId;

    try {
      if (!teacherId) {
        const createdTeacher = await createTeacher(teacher, runtime);
        teacherId = createdTeacher.id;
        setCreatedTeacherId(teacherId);
      }

      await createTeacherSubjectAssignment({ teacherId, subjectId, academicCycleId, teachingRole }, runtime);
      setShowCreateModal(false);
      toast.success('Docente creado y asignado', 'El docente quedó vinculado a la materia y al ciclo seleccionados.');

      if (academicCycleId !== context.academicCycleId) {
        setSearchParams((current) => {
          const next = new URLSearchParams(current);
          next.set('cycle', academicCycleId);
          return next;
        }, { replace: true });
      } else {
        await reloadTeacherData().catch(() => {
          toast.error('El docente se guardó', 'No se pudo actualizar el listado. Recargá la página para verlo.');
        });
      }
      requestAnimationFrame(() => createButton.current?.focus());
    } catch (error) {
      setFormError(getFriendlyCatalogError(
        error,
        teacherId ? 'No fue posible guardar la asignación. Podés reintentar desde este formulario.' : 'No fue posible crear el docente.'
      ));
    } finally {
      createLock.current = false;
      setBusy(false);
    }
  }

  async function handleUpdateTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !editingTeacher || busy) {
      return;
    }

    setBusy(true);
    setFormError(null);

    try {
      await updateTeacher(
        editingTeacher.id,
        normalizeTeacherForm(teacherForm) as UpdateTeacherRequest,
        { accessToken, onUnauthorized: auth.logout }
      );
      await reloadTeacherData();
      setEditingTeacher(null);
      toast.success('Docente actualizado', 'Los datos del docente se guardaron correctamente.');
    } catch (updateError) {
      const message = getFriendlyCatalogError(updateError, 'No fue posible actualizar el docente.');
      setFormError(message);
      toast.error('No se pudo actualizar el docente', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignTeacher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !assigningTeacher || busy) {
      return;
    }

    setBusy(true);
    setFormError(null);

    try {
      await createTeacherSubjectAssignment(
        { ...assignmentForm, teacherId: assigningTeacher.id, teachingRole: assignmentForm.teachingRole.trim() },
        { accessToken, onUnauthorized: auth.logout }
      );
      await reloadTeacherData();
      setAssigningTeacher(null);
      toast.success('Materia asignada', 'El docente quedó vinculado a la materia y ciclo lectivo seleccionados.');
    } catch (assignmentError) {
      const message = getFriendlyCatalogError(assignmentError, 'No fue posible asignar la materia.');
      setFormError(message);
      toast.error('No se pudo asignar la materia', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveTeacherFromCareer() {
    if (!accessToken || !removingTeacher || busy) {
      return;
    }

    const activeAssignments = (assignmentsByTeacher.get(removingTeacher.id) ?? []).filter((assignment) => assignment.isActive);
    if (activeAssignments.length === 0) {
      setRemovingTeacher(null);
      toast.info('Sin asignaciones activas', 'El docente ya no tiene materias activas en este contexto.');
      return;
    }

    setBusy(true);

    try {
      await Promise.all(
        activeAssignments.map((assignment) =>
          deactivateTeacherSubjectAssignment(assignment.id, { accessToken, onUnauthorized: auth.logout })
        )
      );
      await reloadTeacherData();
      setRemovingTeacher(null);
      toast.success(
        'Docente eliminado de la carrera',
        'Se desactivaron sus asignaciones en este contexto. El docente y el historial se conservan.'
      );
    } catch (removeError) {
      const message = getFriendlyCatalogError(removeError, 'No fue posible quitar el docente de la carrera.');
      toast.error('No se pudo eliminar el docente', message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="app-content academic-page">
      <ContextHeader eyebrow="Carrera seleccionada" title="Docentes" />

      {canManageCatalog ? (
        <div className="crud-toolbar">
          <div>
            <strong>Docentes de {context.selectedCareer?.name}</strong>
            <small>Creá docentes, actualizá sus datos y asignales materias por ciclo lectivo.</small>
          </div>
          <button className="primary-button" disabled={busy || state === "loading"} onClick={openCreateTeacher} type="button">Nuevo docente</button>
        </div>
      ) : null}

      {showCreateModal ? (
        <Modal
          closeDisabled={busy}
          description="Completá los datos personales y asigná al docente a una materia de esta carrera."
          onClose={closeCreateTeacher}
          open
          size="large"
          title="Nuevo docente"
        >
          <form aria-busy={busy} className="modal-form" onSubmit={handleCreateTeacher}>
            {createdTeacherId && !busy ? (
              <p className="inline-message" role="status">
                Los datos del docente ya se guardaron. Revisá la asignación y volvé a intentarlo.
              </p>
            ) : null}
            <CreateTeacherFields disabled={busy || createdTeacherId !== null} form={teacherForm} onChange={setTeacherForm} />
            <div className="modal-section-divider">
              <strong>Asignación inicial</strong>
              <small>La asignación permite que el docente aparezca dentro de esta carrera.</small>
            </div>
            <label>
              <span>Materia</span>
              <select
                className="text-input"
                disabled={busy || subjects.length === 0}
                onChange={(event) => setNewTeacherAssignment((current) => ({ ...current, subjectId: event.target.value }))}
                required
                value={newTeacherAssignment.subjectId}
              >
                <option value="">Seleccionar materia...</option>
                {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} · {formatSubjectYear(subject.year)}</option>)}
              </select>
            </label>
            <AssignmentCycleAndRoleFields
              academicCycles={context.academicCycles}
              disabled={busy || !canAssignNewTeacher}
              form={newTeacherAssignment}
              onChange={setNewTeacherAssignment}
            />
            {subjects.length === 0 ? <p className="form-helper">Primero agregá una materia en <Link to="../subjects">Materias de la carrera</Link>.</p> : null}
            {context.academicCycles.length === 0 ? <p className="form-helper">Primero creá o activá un ciclo en <Link to="/app/academic/cycles">Ciclos lectivos</Link>.</p> : null}
            {formError ? <p className="submit-error" role="alert">{formError}</p> : null}
            <div className="modal-footer-actions">
              <button className="secondary-button" disabled={busy} onClick={closeCreateTeacher} type="button">
                {createdTeacherId ? 'Cerrar' : 'Cancelar'}
              </button>
              <button className="primary-button" disabled={busy || !canAssignNewTeacher} type="submit">
                {busy ? 'Guardando…' : createdTeacherId ? 'Reintentar asignación' : 'Crear y asignar docente'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      <Modal
        description="Los cambios del docente se reflejan en todas las carreras donde esté asignado."
        open={editingTeacher !== null}
        onClose={() => {
          if (!busy) {
            setEditingTeacher(null);
            setFormError(null);
          }
        }}
        closeDisabled={busy}
        title="Editar docente"
      >
        <form className="modal-form" onSubmit={handleUpdateTeacher}>
          <TeacherEditableFields disabled={busy} form={teacherForm} onChange={setTeacherForm} />
          {formError ? <p className="submit-error" role="alert">{formError}</p> : null}
          <div className="modal-footer-actions">
            <button className="secondary-button" disabled={busy} onClick={() => { setEditingTeacher(null); setFormError(null); }} type="button">Cancelar</button>
            <button className="primary-button" disabled={busy} type="submit">{busy ? 'Guardando...' : 'Guardar cambios'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        description={assigningTeacher ? `Asigná una nueva materia a ${assigningTeacher.firstName} ${assigningTeacher.lastName}.` : undefined}
        open={assigningTeacher !== null}
        onClose={() => {
          if (!busy) {
            setAssigningTeacher(null);
            setFormError(null);
          }
        }}
        closeDisabled={busy}
        title="Asignar a materia"
      >
        <form className="modal-form" onSubmit={handleAssignTeacher}>
          <label>
            <span>Materia</span>
            <select autoFocus className="text-input" disabled={busy} required value={assignmentForm.subjectId} onChange={(event) => setAssignmentForm((current) => ({ ...current, subjectId: event.target.value }))}>
              <option value="">Seleccionar materia...</option>
              {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} · {formatSubjectYear(subject.year)}</option>)}
            </select>
          </label>
          <AssignmentCycleAndRoleFields academicCycles={context.academicCycles} disabled={busy} form={assignmentForm} onChange={setAssignmentForm} />
          {formError ? <p className="submit-error" role="alert">{formError}</p> : null}
          <div className="modal-footer-actions">
            <button className="secondary-button" disabled={busy} onClick={() => { setAssigningTeacher(null); setFormError(null); }} type="button">Cancelar</button>
            <button className="primary-button" disabled={busy || subjects.length === 0} type="submit">{busy ? 'Asignando...' : 'Asignar materia'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        busy={busy}
        confirmLabel="Eliminar de la carrera"
        message={removingTeacher ? (
          context.selectedAcademicCycle
            ? `Se desactivarán las materias de ${removingTeacher.firstName} ${removingTeacher.lastName} en ${formatAcademicCycle(context.selectedAcademicCycle)}. El docente seguirá existiendo y el historial se conservará.`
            : `Se desactivarán las asignaciones activas de ${removingTeacher.firstName} ${removingTeacher.lastName} en esta carrera. El docente seguirá existiendo y el historial se conservará.`
        ) : ''}
        onCancel={() => setRemovingTeacher(null)}
        onConfirm={() => void handleRemoveTeacherFromCareer()}
        open={removingTeacher !== null}
        title="¿Eliminar docente de esta carrera?"
        tone="danger"
      />

      {state === 'loading' ? <LoadingStatus>Cargando docentes…</LoadingStatus> : null}
      {state === 'error' ? <p className="submit-error">{error}</p> : null}
      {state === 'ready' && teachers.length === 0 ? (
        <div className="empty-detail">
          <h3>No hay docentes asignados</h3>
          <p>
            {context.selectedAcademicCycle
              ? 'No hay docentes asignados a esta carrera en el ciclo seleccionado.'
              : 'No hay docentes asignados a esta carrera.'}
          </p>
          {canManageCatalog ? <button className="primary-button" onClick={openCreateTeacher} type="button">Agregar primer docente</button> : null}
        </div>
      ) : null}
      <div className="assignment-card-list">
        {teachers.map((teacher) => {
          const teacherAssignments = assignmentsByTeacher.get(teacher.id) ?? [];
          return (
            <article className="survey-list-card" key={teacher.id}>
              <header>
                <div>
                  <p className="eyebrow">Docente</p>
                  <h3>{teacher.lastName}, {teacher.firstName}</h3>
                  <p>{teacher.email ?? 'Sin email registrado'}</p>
                </div>
                {canManageCatalog ? (
                  <div className="context-entity-actions">
                    <button className="secondary-button" onClick={() => openAssignTeacher(teacher)} type="button">Asignar a materia</button>
                    <button className="secondary-button" onClick={() => openEditTeacher(teacher)} type="button">Editar</button>
                    <button className="danger-button" onClick={() => setRemovingTeacher(teacher)} type="button">Eliminar</button>
                  </div>
                ) : null}
              </header>
              {teacherAssignments.length > 0 ? (
                <dl className="survey-card-meta">
                  {teacherAssignments.map((assignment) => (
                    <div key={assignment.id}>
                      <dt>{assignment.subjectName}</dt>
                      <dd>{assignment.teachingRole}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function SubjectEditableFields<T extends { year: number; period: SubjectPeriod }>({
  form,
  onChange,
  disabled = false
}: {
  form: T;
  onChange: (next: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="modal-form-grid">
      <label>
        <span>Año de carrera (0 si no está indicado)</span>
        <input
          className="text-input"
          disabled={disabled}
          min={0}
          max={10}
          required
          type="number"
          value={form.year}
          onChange={(event) => onChange({ ...form, year: Number(event.target.value) })}
        />
      </label>
      <label>
        <span>Período</span>
        <select
          className="text-input"
          disabled={disabled}
          value={form.period}
          onChange={(event) => onChange({ ...form, period: event.target.value as SubjectPeriod })}
        >
          {SUBJECT_PERIODS.map((period) => (
            <option key={period} value={period}>{formatPeriod(period)}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function TeacherEditableFields({
  form,
  onChange,
  disabled = false
}: {
  form: CreateTeacherRequest;
  onChange: (next: CreateTeacherRequest) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <div className="modal-form-grid">
        <label>
          <span>Nombre</span>
          <input
            autoFocus
            className="text-input"
            disabled={disabled}
            required
            value={form.firstName}
            onChange={(event) => onChange({ ...form, firstName: event.target.value })}
          />
        </label>
        <label>
          <span>Apellido</span>
          <input
            className="text-input"
            disabled={disabled}
            required
            value={form.lastName}
            onChange={(event) => onChange({ ...form, lastName: event.target.value })}
          />
        </label>
      </div>
      <label>
        <span>Correo electrónico</span>
        <input
          className="text-input"
          disabled={disabled}
          inputMode="email"
          type="email"
          value={form.email ?? ''}
          onChange={(event) => onChange({ ...form, email: event.target.value || null })}
        />
        <small>Opcional. Se usa sólo como dato de contacto del docente.</small>
      </label>
    </>
  );
}

function AssignmentCycleAndRoleFields({
  academicCycles,
  form,
  onChange,
  disabled = false
}: {
  academicCycles: AcademicCycleDto[];
  form: CreateTeacherSubjectAssignmentRequest;
  onChange: (next: CreateTeacherSubjectAssignmentRequest) => void;
  disabled?: boolean;
}) {
  return (
    <div className="modal-form-grid">
      <label>
        <span>Ciclo lectivo</span>
        <select
          className="text-input"
          disabled={disabled}
          required
          value={form.academicCycleId}
          onChange={(event) => onChange({ ...form, academicCycleId: event.target.value })}
        >
          <option value="">Seleccionar ciclo...</option>
          {academicCycles.map((cycle) => (
            <option key={cycle.id} value={cycle.id}>{formatAcademicCycle(cycle)}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Rol docente</span>
        <input
          className="text-input"
          disabled={disabled}
          maxLength={100}
          placeholder="Ej.: Profesor titular"
          required
          value={form.teachingRole}
          onChange={(event) => onChange({ ...form, teachingRole: event.target.value })}
        />
      </label>
    </div>
  );
}

function normalizeTeacherForm(form: CreateTeacherRequest): CreateTeacherRequest {
  const email = form.email?.trim() ?? '';
  return {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    email: email || null
  };
}

export function ContextTeacherAssignmentsPage() {
  const auth = useAuth();
  const context = useAcademicContext();
  const [assignments, setAssignments] = useState<TeacherSubjectAssignmentDto[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState<string | null>(null);
  const accessToken = auth.accessToken;
  const canReadCatalog = auth.hasPermission(READ_CATALOG) || auth.hasPermission(MANAGE_CATALOG);

  useEffect(() => {
    if (!accessToken || !context.careerId || !canReadCatalog) {
      setAssignments([]);
      setState('ready');
      return;
    }

    const abortController = new AbortController();

    setState('loading');
    setError(null);

    getTeacherSubjectAssignments(
      {
        includeInactive: false,
        careerId: context.careerId,
        academicCycleId: context.academicCycleId
      },
      { accessToken, onUnauthorized: auth.logout, signal: abortController.signal }
    )
      .then((nextAssignments) => {
        setAssignments(nextAssignments);
        setState('ready');
      })
      .catch((loadError) => {
        if (abortController.signal.aborted) {
          return;
        }

        setError(getFriendlyCatalogError(loadError, 'No fue posible cargar asignaciones docentes.'));
        setState('error');
      });

    return () => abortController.abort();
  }, [accessToken, auth.logout, canReadCatalog, context.academicCycleId, context.careerId]);

  const guard = useContextGuard(true);

  if (guard) {
    return guard;
  }

  if (!canReadCatalog) {
    return <PermissionPanel message="No tenés permisos para consultar asignaciones docentes." />;
  }

  return (
    <section className="app-content academic-page">
      <ContextHeader eyebrow="Carrera seleccionada" title="Asignaciones docentes" />
      {state === 'loading' ? <LoadingStatus>Cargando asignaciones docentes…</LoadingStatus> : null}
      {state === 'error' ? <p className="submit-error">{error}</p> : null}
      {state === 'ready' && assignments.length === 0 ? (
        <div className="empty-detail">
          <h3>No hay asignaciones docentes</h3>
          <p>No hay asignaciones docentes para esta carrera y ciclo lectivo.</p>
        </div>
      ) : null}
      <div className="assignment-card-list">
        {assignments.map((assignment) => (
          <article className="survey-list-card" key={assignment.id}>
            <header>
              <div>
                <p className="eyebrow">{assignment.subjectName}</p>
                <h3>{assignment.teacherFullName}</h3>
                <p>{assignment.teachingRole}</p>
              </div>
              <span className={`status-badge ${assignment.isActive ? 'status-badge--open' : 'status-badge--closed'}`}>
                {assignment.isActive ? 'Activa' : 'Inactiva'}
              </span>
            </header>
            <dl className="survey-card-meta">
              <div>
                <dt>Carrera</dt>
                <dd>{assignment.careerName}</dd>
              </div>
              <div>
                <dt>Ciclo</dt>
                <dd>{assignment.academicCycleYear} · {formatPeriod(assignment.academicCyclePeriod)}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}

function ContextHeader({ eyebrow, title }: { eyebrow: string; title: string }) {
  const context = useAcademicContext();

  return (
    <header className="surveys-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p>
          {context.selectedAcademicUnit?.name} · {context.selectedCareer?.name}
          {context.selectedAcademicCycle ? ` · ${formatAcademicCycle(context.selectedAcademicCycle)}` : ''}
        </p>
      </div>
    </header>
  );
}

function PermissionPanel({ message }: { message: string }) {
  return (
    <section className="app-content access-denied-panel">
      <p className="eyebrow">Sin acceso</p>
      <h2>{message}</h2>
      <p>El contexto académico no reemplaza los permisos asignados a tu usuario.</p>
    </section>
  );
}

function useContextGuard(requireCycle = false) {
  const context = useAcademicContext();

  if (!context.selectedAcademicUnit) {
    return (
      <section className="app-content empty-detail">
        <h3>Seleccioná una unidad académica.</h3>
        <p>Elegí una unidad académica en el panel lateral para comenzar.</p>
      </section>
    );
  }

  if (!context.selectedCareer) {
    return (
      <section className="app-content empty-detail">
        <h3>Seleccioná una carrera.</h3>
        <p>Elegí una carrera para ver sus materias, docentes, sesiones y resultados.</p>
      </section>
    );
  }

  if (requireCycle && !context.selectedAcademicCycle) {
    return (
      <section className="app-content empty-detail">
        <h3>Seleccioná un ciclo lectivo.</h3>
        <p>Elegí un ciclo lectivo para trabajar con información académica del período correcto.</p>
      </section>
    );
  }

  return null;
}

function groupSubjectsByYear(subjects: SubjectDto[]): Array<[number, SubjectDto[]]> {
  const grouped = new Map<number, SubjectDto[]>();

  subjects.forEach((subject) => {
    grouped.set(subject.year, [...(grouped.get(subject.year) ?? []), subject]);
  });

  return [...grouped.entries()]
    .sort(([left], [right]) => left - right)
    .map(([year, yearSubjects]) => [
      year,
      [...yearSubjects].sort((left, right) => left.name.localeCompare(right.name))
    ]);
}

function getAttentionAction(
  code: string,
  academicUnitId: string,
  careerId: string,
  cycleId: string,
  canReadResults: boolean,
  canManageCatalog: boolean
): { to: string; label: string } | null {
  const base = `/app/academic/units/${encodeURIComponent(academicUnitId)}/careers/${encodeURIComponent(careerId)}`;
  const query = `?cycle=${encodeURIComponent(cycleId)}`;

  switch (code) {
    case 'ReviewSubjectEnrollments':
      return { to: `${base}/subjects${query}`, label: 'Revisar matrícula' };
    case 'AssignSubjectTeacher':
      return {
        to: `${base}/subjects${query}`,
        label: canManageCatalog ? 'Asignar docente' : 'Ver materias'
      };
    case 'ReviewSurveyAssignments':
      return { to: `${base}/surveys${query}`, label: 'Revisar asignaciones' };
    case 'ViewSurveyTemplates':
      return { to: '/app/surveys', label: 'Ver plantillas' };
    case 'ViewSurveyResults':
      return canReadResults
        ? { to: `${base}/results${query}`, label: 'Ver resultados' }
        : { to: `${base}/surveys${query}`, label: 'Revisar asignaciones' };
    case 'ReviewAcademicCycle':
      return canManageCatalog ? { to: '/app/academic/cycles', label: 'Revisar ciclo' } : null;
    default:
      return null;
  }
}
