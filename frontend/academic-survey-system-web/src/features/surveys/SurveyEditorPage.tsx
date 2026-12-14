import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  activateSurvey,
  addSurveyMatrixRow,
  addSurveyQuestion,
  addSurveyQuestionOption,
  addSurveySection,
  archiveSurvey,
  deactivateSurvey,
  getSurvey,
  getOrCreateEditableSurveyVersion,
  publishSurvey,
  setSurveyMatrixRowActive,
  setSurveyQuestionActive,
  setSurveyQuestionOptionActive,
  setSurveySectionActive,
  sortSurveyDetail,
  updateSurvey,
  updateSurveyMatrixRow,
  updateSurveyQuestion,
  updateSurveyQuestionOption,
  updateSurveySection
} from '../../api/surveysApi';
import { useAuth } from '../../auth/AuthProvider';
import { ConfirmDialog } from '../../components/ui/Modal';
import type {
  CreateSurveyMatrixRowRequest,
  CreateSurveyQuestionOptionRequest,
  CreateSurveyQuestionRequest,
  CreateSurveySectionRequest,
  SurveyDetailDto,
  SurveyMatrixRowDto,
  SurveyQuestionDto,
  SurveyQuestionOptionDto,
  SurveyQuestionType,
  SurveySectionDto,
  SurveyTarget
} from '../../types/surveys';
import { SURVEY_QUESTION_TYPES, SURVEY_TARGETS } from '../../types/surveys';
import {
  ActivityBadge,
  canQuestionHaveMatrixRows,
  canQuestionHaveOptions,
  formatQuestionType,
  formatSurveyTarget,
  getFriendlySurveyError,
  getNextOrder,
  getNextQuestionOrder,
  getNextSectionOrder,
  MANAGE_SURVEY_TEMPLATES_PERMISSION,
  PermissionDeniedPanel,
  SurveyVersionBadge,
  SurveyStatusBadge,
  trimmedOrNull
} from './surveyUi';

import { Icon, IconButton } from '../../components/ui/Icon';
import { BuilderDisclosure } from './SurveyBuilderUi';
import './SurveyBuilder.css';
import { duplicateQuestion, moveQuestion } from './surveyQuestionActions';

type RunAction = (key: string, success: string, failure: string, action: () => Promise<void>) => Promise<boolean>;

type LoadState = 'loading' | 'ready' | 'error';

interface SurveyFormState {
  title: string;
  description: string;
  target: SurveyTarget;
}

interface SectionFormState {
  title: string;
  description: string;
  order: string;
}

interface QuestionFormState {
  text: string;
  type: SurveyQuestionType;
  isRequired: boolean;
  allowsComment: boolean;
  allowsOtherOption: boolean;
  order: string;
  ratingMin: string;
  ratingMax: string;
}

interface OptionFormState {
  text: string;
  value: string;
  order: string;
}

interface MatrixRowFormState {
  text: string;
  order: string;
}

export function SurveyEditorPage() {
  const { surveyId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const auth = useAuth();
  const [survey, setSurvey] = useState<SurveyDetailDto | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [pageError, setPageError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [surveyForm, setSurveyForm] = useState<SurveyFormState | null>(null);
  const [sectionForm, setSectionForm] = useState<SectionFormState>(createEmptySectionForm(1));
  const [showSectionForm, setShowSectionForm] = useState(false);
  const [newSectionId, setNewSectionId] = useState<string | null>(null);
  const actionLock = useRef(false);
  const generalDetails = useRef<HTMLDetailsElement>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'publish' | 'archive' | 'toggle' | null>(null);

  const accessToken = auth.accessToken;
  const canManageTemplates = auth.hasPermission(MANAGE_SURVEY_TEMPLATES_PERMISSION);
  const isDraft = survey?.status === 'Draft';
  const routeMessage = (location.state as { editableVersionMessage?: string } | null)?.editableVersionMessage ?? null;

  useEffect(() => {
    if (routeMessage) {
      setSuccessMessage(routeMessage);
      navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true, state: null });
    }
  }, [location.hash, location.pathname, location.search, navigate, routeMessage]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = window.setTimeout(() => setSuccessMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [successMessage]);

  useEffect(() => {
    if (!canManageTemplates || !accessToken || !surveyId) {
      setLoadState('ready');
      return;
    }

    void loadSurvey(accessToken, surveyId);
  }, [accessToken, canManageTemplates, surveyId]);

  if (!canManageTemplates) {
    return <PermissionDeniedPanel />;
  }

  async function loadSurvey(token: string, id = surveyId) {
    if (!id) {
      return;
    }

    setLoadState('loading');
    setPageError(null);

    try {
      const nextSurvey = sortSurveyDetail(await getSurvey(id, token, auth.logout));

      if (nextSurvey.status !== 'Draft') {
        const editableVersion = await getOrCreateEditableSurveyVersion(id, token, auth.logout);
        const message = editableVersion.createdNewVersion
          ? `Se creó una versión editable v${editableVersion.versionNumber}.`
          : `Se abrió la versión editable v${editableVersion.versionNumber}.`;

        if (editableVersion.survey.id === id && editableVersion.survey.status !== 'Draft') {
          const readonlySurvey = sortSurveyDetail(editableVersion.survey);
          setSurvey(readonlySurvey);
          setSurveyForm(createSurveyForm(readonlySurvey));
          setSectionForm(createEmptySectionForm(getNextSectionOrder(readonlySurvey)));
          setSuccessMessage(message);
          setLoadState('ready');
          return;
        }

        navigate(`/app/surveys/${editableVersion.survey.id}/edit`, {
          replace: true,
          state: { editableVersionMessage: message }
        });
        return;
      }

      setSurvey(nextSurvey);
      setSurveyForm(createSurveyForm(nextSurvey));
      setSectionForm(createEmptySectionForm(getNextSectionOrder(nextSurvey)));
      setLoadState('ready');
    } catch (error) {
      setPageError(getFriendlySurveyError(error, 'No fue posible cargar la plantilla de encuesta.'));
      setLoadState('error');
    }
  }

  async function reloadSurvey() {
    if (!accessToken || !survey?.id) {
      return;
    }

    const nextSurvey = sortSurveyDetail(await getSurvey(survey.id, accessToken, auth.logout));
    setSurvey(nextSurvey);
  }

  async function handleSaveSurvey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !survey || !surveyForm) {
      return;
    }

    if (!surveyForm.title.trim()) {
      setActionError('Ingresá el título de la encuesta.');
      return;
    }

    await runAction('save-survey', 'Datos generales guardados.', 'No fue posible guardar la encuesta.', async () => {
      await updateSurvey(
        survey.id,
        {
          title: surveyForm.title.trim(),
          description: trimmedOrNull(surveyForm.description),
          target: surveyForm.target,
          isAnonymous: true
        },
        accessToken,
        auth.logout
      );
      await reloadSurvey();
    });
  }

  function openSectionForm() {
    if (!survey) return;
    setSectionForm(createEmptySectionForm(getNextSectionOrder(survey)));
    setShowSectionForm(true);
  }

  async function handleAddSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken || !survey) return;

    const request = buildSectionRequest(sectionForm);
    const validationError = validateSectionRequest(request);

    if (validationError) {
      setActionError(validationError);
      return;
    }

    await runAction('add-section', 'Sección agregada.', 'No fue posible agregar la sección.', async () => {
      const nextSurvey = sortSurveyDetail(await addSurveySection(survey.id, request, accessToken, auth.logout));
      setSurvey(nextSurvey);
      setNewSectionId(nextSurvey.sections.find((section) => section.order === request.order)?.id ?? null);
      setShowSectionForm(false);
    });
  }

  async function handlePublish() {
    if (!accessToken || !survey) {
      return;
    }

    const issue = getReviewIssue(survey.sections.filter((section) => section.isActive));
    if (issue) {
      setActionError(issue);
      return;
    }

    await runCommand('publish', 'Encuesta publicada.', 'No fue posible publicar la encuesta.', () =>
      publishSurvey(survey.id, accessToken, auth.logout)
    );
  }

  async function handleArchive() {
    if (!accessToken || !survey) {
      return;
    }

    await runCommand('archive', 'Encuesta archivada.', 'No fue posible archivar la encuesta.', () =>
      archiveSurvey(survey.id, accessToken, auth.logout)
    );
  }

  async function handleToggleSurveyActive() {
    if (!accessToken || !survey) {
      return;
    }

    await runCommand(
      'toggle-survey',
      survey.isActive ? 'Encuesta desactivada.' : 'Encuesta activada.',
      survey.isActive ? 'No fue posible desactivar la encuesta.' : 'No fue posible activar la encuesta.',
      () =>
        survey.isActive
          ? deactivateSurvey(survey.id, accessToken, auth.logout)
          : activateSurvey(survey.id, accessToken, auth.logout)
    );
  }

  async function runCommand(
    action: string,
    success: string,
    failure: string,
    command: () => Promise<unknown>
  ) {
    await runAction(action, success, failure, async () => {
      await command();
      await reloadSurvey();
    });
  }

  const runAction: RunAction = async (key, success, failure, action) => {
    if (actionLock.current) return false;

    actionLock.current = true;
    setActiveAction(key);
    setActionError(null);
    setSuccessMessage(null);

    try {
      await action();
      setSuccessMessage(success);
      return true;
    } catch (error) {
      setActionError(getFriendlySurveyError(error, failure));
      return false;
    } finally {
      actionLock.current = false;
      setActiveAction(null);
    }
  };

  if (loadState === 'loading') {
    return (
      <section className="app-content">
        <p>Cargando encuesta...</p>
      </section>
    );
  }

  if (loadState === 'error' || !survey || !surveyForm) {
    return (
      <section className="app-content" role="alert">
        <p className="eyebrow">Editor</p>
        <h2>No pudimos cargar la encuesta</h2>
        <p>{pageError ?? 'La plantilla solicitada no está disponible.'}</p>
      </section>
    );
  }


  const activeSections = survey.sections.filter((section) => section.isActive);
  const activeQuestionCount = activeSections.reduce(
    (count, section) => count + section.questions.filter((question) => question.isActive).length, 0
  );
  const disabled = activeAction !== null;
  const reviewIssue = getReviewIssue(activeSections);

  return (
    <section className="app-content survey-editor-page survey-builder">
      <Link className="builder-back-link" to="/app/surveys"><Icon name="back" /> Plantillas de encuesta</Link>
      <header className="survey-editor-header">
        <div>
          <h2>{survey.title}</h2>
          <p>{formatSurveyTarget(survey.target)} · Respuestas anónimas</p>
        </div>
        <div className="badge-group">
          <SurveyStatusBadge status={survey.status} />
          <SurveyVersionBadge survey={survey} />
          {!survey.isActive ? <ActivityBadge isActive={false} /> : null}
        </div>
      </header>

      <nav aria-label="Secciones del editor">
        <ol className="builder-stages" role="list">
          <li><a href="#template-details" onClick={() => { if (generalDetails.current) generalDetails.current.open = true; }}><strong>1</strong> Datos de la plantilla</a></li>
          <li><a href="#template-questions"><strong>2</strong> Secciones y preguntas</a></li>
          <li><a href="#template-review"><strong>3</strong> Revisar y publicar</a></li>
        </ol>
      </nav>

      {!isDraft ? <p className="inline-message">Esta versión es de solo lectura. Podés revisar su estructura y consultar la vista previa.</p> : null}

      <section aria-labelledby="template-details" className="builder-panel">
        <h3 id="template-details">Datos de la plantilla</h3>
        <BuilderDisclosure ref={generalDetails} label="Ver datos generales">
          <form className="survey-admin-form builder-details-form" onSubmit={handleSaveSurvey}>
            <label>
              <span>Título de la plantilla</span>
              <input
                className="text-input"
                disabled={!isDraft || disabled}
                maxLength={200}
                onChange={(event) => setSurveyForm({ ...surveyForm, title: event.target.value })}
                required
                value={surveyForm.title}
              />
            </label>
            <label>
              <span>¿Quién responderá?</span>
              <select
                className="text-input"
                disabled={!isDraft || disabled}
                onChange={(event) => setSurveyForm({ ...surveyForm, target: event.target.value as SurveyTarget })}
                value={surveyForm.target}
              >
                {SURVEY_TARGETS.map((target) => (
                  <option key={target} value={target}>{formatSurveyTarget(target)}</option>
                ))}
              </select>
            </label>
            <label className="builder-full-field">
              <span>Descripción <small>(opcional)</small></span>
              <textarea
                className="text-area"
                disabled={!isDraft || disabled}
                maxLength={1000}
                onChange={(event) => setSurveyForm({ ...surveyForm, description: event.target.value })}
                rows={3}
                value={surveyForm.description}
              />
            </label>
            {isDraft ? (
              <div className="form-actions builder-full-field">
                <button className="primary-button" disabled={disabled} type="submit">
                  {activeAction === 'save-survey' ? 'Guardando…' : 'Guardar datos generales'}
                </button>
              </div>
            ) : null}
          </form>
          <div className="form-actions">
            <button className="secondary-button" disabled={disabled} onClick={() => setConfirmAction('toggle')} type="button">
              {survey.isActive ? 'Desactivar plantilla' : 'Activar plantilla'}
            </button>
          </div>
        </BuilderDisclosure>
      </section>

      <section aria-labelledby="template-questions" className="builder-structure">
        <header className="builder-step-heading">
          <div>
            <h3 id="template-questions">Secciones y preguntas</h3>
            <p>{activeSections.length} {activeSections.length === 1 ? 'sección activa' : 'secciones activas'} · {activeQuestionCount} {activeQuestionCount === 1 ? 'pregunta activa' : 'preguntas activas'}</p>
          </div>
          {isDraft && survey.sections.length > 0 && !showSectionForm ? (
            <button className="secondary-button" disabled={disabled} onClick={openSectionForm} type="button">
              <Icon name="add" /> Agregar sección
            </button>
          ) : null}
        </header>
        {survey.sections.length === 0 && !showSectionForm ? (
          <div className="survey-template-empty">
            <h4>Todavía no hay secciones</h4>
            {isDraft ? (
              <>
                <p>Creá una sección para agrupar preguntas sobre un mismo tema.</p>
                <button className="primary-button" disabled={disabled} onClick={openSectionForm} type="button">
                  <Icon name="add" /> Crear primera sección
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {isDraft && showSectionForm ? (
          <form aria-label="Nueva sección" className="survey-admin-form builder-panel" onSubmit={handleAddSection}>
            <h4>Nueva sección</h4>
            <fieldset className="builder-fields" disabled={disabled}>
              <SectionFields autoFocus form={sectionForm} onChange={setSectionForm} />
            </fieldset>
            <div className="form-actions">
              <button className="primary-button" disabled={disabled} type="submit">
                {activeAction === 'add-section' ? 'Agregando…' : 'Agregar sección'}
              </button>
              <button className="secondary-button" disabled={disabled} onClick={() => setShowSectionForm(false)} type="button">Cancelar</button>
            </div>
          </form>
        ) : null}

        {survey.sections.map((section) => (
          <SectionEditor
            accessToken={accessToken}
            authLogout={auth.logout}
            disabled={disabled}
            editable={isDraft}
            focusOnMount={section.id === newSectionId}
            key={section.id}
            onError={setActionError}
            onRefresh={reloadSurvey}
            onRunAction={runAction}
            onSetSurvey={(nextSurvey) => setSurvey(sortSurveyDetail(nextSurvey))}
            section={section}
            surveyId={survey.id}
          />
        ))}
      </section>

      <section aria-labelledby="template-review" className="builder-panel builder-review">
        <div>
          <h3 id="template-review">Revisar y publicar</h3>
          <p>{isDraft ? reviewIssue ?? 'Revisá cómo se verá la encuesta antes de publicar la plantilla.' : 'Consultá cómo se verá esta versión de la encuesta.'}</p>
        </div>
        <div className="form-actions">
          <Link className="secondary-link-button" to={`/app/surveys/${survey.id}/preview`}>
            <Icon name="preview" /> Vista previa
          </Link>
          {isDraft ? (
            <button className="primary-button" disabled={disabled} onClick={() => setConfirmAction('publish')} type="button">Publicar encuesta</button>
          ) : null}
          {survey.status === 'Published' ? (
            <button className="danger-button" disabled={disabled} onClick={() => setConfirmAction('archive')} type="button">Archivar encuesta</button>
          ) : null}
        </div>
      </section>
      {actionError || successMessage ? (
        <div className="toast-region">
          <article className={actionError ? "toast toast--error" : "toast toast--success"} role={actionError ? "alert" : "status"}>
            <div aria-hidden="true" className="toast__icon">{actionError ? "!" : "✓"}</div>
            <div className="toast__content"><strong>{actionError ?? successMessage}</strong></div>
            <IconButton className="toast__close" icon="close" label="Cerrar mensaje" onClick={() => { setActionError(null); setSuccessMessage(null); }} />
          </article>
        </div>
      ) : null}
      <ConfirmDialog busy={activeAction === 'publish'} confirmLabel="Publicar encuesta" message="La estructura quedará bloqueada y esta versión podrá utilizarse en asignaciones y sesiones." onCancel={() => setConfirmAction(null)} onConfirm={() => { void handlePublish().finally(() => setConfirmAction(null)); }} open={confirmAction === 'publish'} title="¿Publicar esta encuesta?" />
      <ConfirmDialog busy={activeAction === 'archive'} confirmLabel="Archivar encuesta" message="La versión dejará de utilizarse para nuevas operaciones, pero su información histórica se conservará." onCancel={() => setConfirmAction(null)} onConfirm={() => { void handleArchive().finally(() => setConfirmAction(null)); }} open={confirmAction === 'archive'} title="¿Archivar esta encuesta?" tone="danger" />
      <ConfirmDialog busy={activeAction === 'toggle-survey'} confirmLabel={survey.isActive ? 'Desactivar' : 'Activar'} message={survey.isActive ? 'La encuesta dejará de estar disponible para nuevas operaciones.' : 'La encuesta volverá a estar disponible para nuevas operaciones.'} onCancel={() => setConfirmAction(null)} onConfirm={() => { void handleToggleSurveyActive().finally(() => setConfirmAction(null)); }} open={confirmAction === 'toggle'} title={survey.isActive ? '¿Desactivar encuesta?' : '¿Activar encuesta?'} tone={survey.isActive ? 'danger' : 'primary'} />
    </section>
  );
}

interface BuilderActions {
  accessToken: string | null;
  authLogout: () => void;
  disabled: boolean;
  editable: boolean;
  onError: (message: string | null) => void;
  onRefresh: () => Promise<void>;
  onRunAction: RunAction;
  onSetSurvey: (survey: SurveyDetailDto) => void;
  surveyId: string;
}

function getReviewIssue(activeSections: SurveySectionDto[]): string | null {
  if (activeSections.length === 0) return 'Agregá una sección activa antes de publicar.';

  for (const section of activeSections) {
    const questions = section.questions.filter((question) => question.isActive);
    if (!questions.length) return 'Agregá al menos una pregunta activa a cada sección activa.';
    if (questions.some((question) => getAnswerSetup(question).incomplete)) {
      return 'Completá las opciones y filas pendientes antes de publicar.';
    }
  }

  return null;
}

function getAnswerSetup(question: SurveyQuestionDto) {
  const optionCount = question.options.filter((option) => option.isActive).length;
  const needsOptions = canQuestionHaveOptions(question) && optionCount < 2;
  const needsRows = canQuestionHaveMatrixRows(question) && !question.matrixRows.some((row) => row.isActive);
  return { optionCount, needsOptions, needsRows, incomplete: needsOptions || needsRows };
}

function SectionEditor({
  focusOnMount,
  section,
  ...actions
}: BuilderActions & { focusOnMount: boolean; section: SurveySectionDto }) {
  const { accessToken, authLogout, disabled, editable, onError, onRefresh, onRunAction, onSetSurvey, surveyId } = actions;
  const [form, setForm] = useState<SectionFormState>(() => createSectionForm(section));
  const [questionForm, setQuestionForm] = useState<QuestionFormState>(() => createEmptyQuestionForm(1));
  const [editingSection, setEditingSection] = useState(false);
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [openQuestionId, setOpenQuestionId] = useState<string | null>(null);
  const [focusQuestionId, setFocusQuestionId] = useState<string | null>(null);
  const [questionToRemove, setQuestionToRemove] = useState<SurveyQuestionDto | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addQuestionRef = useRef<HTMLButtonElement>(null);
  const activeQuestions = section.questions.filter((question) => question.isActive);
  const inactiveQuestions = section.questions.filter((question) => !question.isActive);

  useEffect(() => {
    if (focusOnMount) headingRef.current?.focus();
  }, [focusOnMount]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    const request = buildSectionRequest(form);
    const validationError = validateSectionRequest(request);

    if (validationError) {
      onError(validationError);
      return;
    }

    const saved = await onRunAction('save-section', 'Sección actualizada.', 'No fue posible actualizar la sección.', async () => {
      await updateSurveySection(surveyId, section.id, request, accessToken, authLogout);
      await onRefresh();
    });

    if (saved) closeSectionEditor();
  }

  function closeSectionEditor() {
    setEditingSection(false);
    headingRef.current?.focus();
  }

  async function handleToggleSection() {
    if (!accessToken) return;

    await onRunAction(
      'toggle-section',
      section.isActive ? 'Sección desactivada.' : 'Sección activada.',
      'No fue posible cambiar el estado de la sección.',
      async () => {
        await setSurveySectionActive(surveyId, section.id, !section.isActive, accessToken, authLogout);
        await onRefresh();
      }
    );
  }

  function openQuestionCreator() {
    setQuestionForm(createEmptyQuestionForm(getNextQuestionOrder(section.questions)));
    setAddingQuestion(true);
  }

  function closeQuestionCreator() {
    setAddingQuestion(false);
    addQuestionRef.current?.focus();
  }

  async function handleAddQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    const request = buildQuestionRequest(questionForm);
    const validationError = validateQuestionRequest(request);

    if (validationError) {
      onError(validationError);
      return;
    }

    await onRunAction('add-question', 'Pregunta agregada.', 'No fue posible agregar la pregunta.', async () => {
      const nextSurvey = await addSurveyQuestion(surveyId, section.id, request, accessToken, authLogout);
      const addedQuestion = nextSurvey.sections.find((item) => item.id === section.id)
        ?.questions.find((item) => item.order === request.order);
      onSetSurvey(nextSurvey);
      setAddingQuestion(false);
      setOpenQuestionId(addedQuestion && supportsOptionsForType(addedQuestion.type) ? addedQuestion.id : null);
      setFocusQuestionId(addedQuestion?.id ?? null);
    });
  }

  async function handleDuplicate(question: SurveyQuestionDto) {
    if (!accessToken) return;

    await onRunAction('duplicate-question', 'Pregunta duplicada al final de la sección.', 'No se pudo completar la copia. Revisá las preguntas desactivadas antes de volver a intentarlo.', async () => {
      try {
        const copy = await duplicateQuestion(
          surveyId, section, question, buildQuestionRequest(createQuestionForm(question)), accessToken, authLogout
        );
        await onRefresh();
        setOpenQuestionId(copy.id);
        setFocusQuestionId(copy.id);
      } catch (error) {
        await onRefresh().catch(() => undefined);
        throw error;
      }
    });
  }

  async function handleMove(question: SurveyQuestionDto, neighbor: SurveyQuestionDto) {
    if (!accessToken) return;

    await onRunAction('move-question', 'Orden de preguntas actualizado.', 'No se pudo completar el cambio. Revisá el orden actual de las preguntas.', async () => {
      try {
        await moveQuestion(
          section.questions, question, neighbor,
          async () => {
            const current = await getSurvey(surveyId, accessToken, authLogout);
            return current.sections.find((item) => item.id === section.id)?.questions ?? [];
          },
          (item, order) => updateSurveyQuestion(
            surveyId, section.id, item.id, { ...buildQuestionRequest(createQuestionForm(item)), order }, accessToken, authLogout
          )
        );
      } finally {
        await onRefresh();
      }
      setFocusQuestionId(question.id);
    });
  }

  async function handleQuestionStatus(question: SurveyQuestionDto, isActive: boolean) {
    if (!accessToken) return;

    const saved = await onRunAction('toggle-question', isActive ? 'Pregunta restaurada.' : 'Pregunta quitada de la encuesta.', 'No fue posible cambiar el estado de la pregunta.', async () => {
      await setSurveyQuestionActive(surveyId, section.id, question.id, isActive, accessToken, authLogout);
      await onRefresh();
    });

    if (saved) {
      if (isActive) setFocusQuestionId(question.id);
      else {
        setOpenQuestionId(null);
        requestAnimationFrame(() => addQuestionRef.current?.focus());
      }
    }
    setQuestionToRemove(null);
  }

  function renderQuestion(question: SurveyQuestionDto, index: number, questions: SurveyQuestionDto[]) {
    return (
      <QuestionEditor
        {...actions}
        focusOnUpdate={focusQuestionId === question.id}
        key={question.id}
        onDuplicate={() => void handleDuplicate(question)}
        onFocused={() => setFocusQuestionId(null)}
        onMoveDown={question.isActive && index + 1 < questions.length ? () => void handleMove(question, questions[index + 1]) : undefined}
        onMoveUp={question.isActive && index > 0 ? () => void handleMove(question, questions[index - 1]) : undefined}
        onToggle={() => question.isActive ? setQuestionToRemove(question) : void handleQuestionStatus(question, true)}
        onToggleEditor={() => setOpenQuestionId((current) => current === question.id ? null : question.id)}
        open={openQuestionId === question.id}
        position={index + 1}
        question={question}
        sectionId={section.id}
      />
    );
  }

  return (
    <article className="structure-card builder-section">
      <header className="builder-step-heading">
        <div>
          <h4 ref={headingRef} tabIndex={-1}>{section.title}</h4>
          {section.description ? <p>{section.description}</p> : null}
        </div>
        <div className="builder-row-actions">
          {!section.isActive ? <ActivityBadge isActive={false} /> : null}
          {editable ? (
            <IconButton className="builder-icon-button"
              aria-expanded={editingSection}
              disabled={disabled}
              icon="edit"
              label="Editar sección"
              onClick={() => {
                setForm(createSectionForm(section));
                setEditingSection(!editingSection);
              }}
            />
          ) : null}
        </div>
      </header>

      {editable && editingSection ? (
        <form aria-label="Editar sección" className="builder-inline-form nested-form" onSubmit={handleSave}>
          <fieldset className="builder-fields" disabled={disabled}>
            <SectionFields autoFocus form={form} onChange={setForm} />
          </fieldset>
          <div className="form-actions">
            <button className="primary-button" disabled={disabled} type="submit">Guardar sección</button>
            <button className="secondary-button" disabled={disabled} onClick={closeSectionEditor} type="button">Cancelar</button>
            <button className={section.isActive ? 'danger-button' : 'secondary-button'} disabled={disabled} onClick={() => void handleToggleSection()} type="button">
              {section.isActive ? 'Desactivar sección' : 'Activar sección'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="builder-question-list">
        {activeQuestions.length === 0 && !addingQuestion ? (
          <p className="builder-empty-copy">
            {editable ? 'Agregá la primera pregunta de esta sección.' : 'Esta sección no tiene preguntas activas.'}
          </p>
        ) : null}
        {activeQuestions.map(renderQuestion)}
      </div>

      {editable ? (
        <div className="builder-add-question">
          <button
            ref={addQuestionRef}
            aria-expanded={addingQuestion}
            className="secondary-button"
            disabled={disabled}
            onClick={addingQuestion ? closeQuestionCreator : openQuestionCreator}
            type="button"
          >
            <Icon name={addingQuestion ? 'up' : 'add'} /> {addingQuestion ? 'Cerrar nueva pregunta' : 'Agregar pregunta'}
          </button>
          {addingQuestion ? (
            <form aria-label="Nueva pregunta" className="builder-inline-form nested-form" onSubmit={handleAddQuestion}>
              <fieldset className="builder-fields" disabled={disabled}>
                <QuestionFields autoFocus form={questionForm} onChange={setQuestionForm} />
              </fieldset>
              <div className="form-actions">
                <button className="primary-button" disabled={disabled} type="submit">
                  {supportsOptionsForType(questionForm.type) ? 'Agregar y configurar respuestas' : 'Guardar pregunta'}
                </button>
                <button className="secondary-button" disabled={disabled} onClick={closeQuestionCreator} type="button">Cancelar</button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {inactiveQuestions.length ? (
        <BuilderDisclosure label={`Preguntas desactivadas (${inactiveQuestions.length})`}>
          <div className="builder-question-list">{inactiveQuestions.map(renderQuestion)}</div>
        </BuilderDisclosure>
      ) : null}

      <ConfirmDialog
        busy={disabled}
        confirmLabel="Quitar pregunta"
        message="La pregunta dejará de aparecer en la encuesta. Podés recuperarla desde Preguntas desactivadas."
        onCancel={() => setQuestionToRemove(null)}
        onConfirm={() => { if (questionToRemove) void handleQuestionStatus(questionToRemove, false); }}
        open={questionToRemove !== null}
        title="¿Quitar esta pregunta?"
        tone="danger"
      />
    </article>
  );
}

function QuestionEditor({
  focusOnUpdate, onDuplicate, onFocused, onMoveDown, onMoveUp, onToggle, onToggleEditor, open, position, question, sectionId, ...actions
}: BuilderActions & {
  focusOnUpdate: boolean;
  onDuplicate: () => void;
  onFocused: () => void;
  onMoveDown?: () => void;
  onMoveUp?: () => void;
  onToggle: () => void;
  onToggleEditor: () => void;
  open: boolean;
  position: number;
  question: SurveyQuestionDto;
  sectionId: string;
}) {
  const { accessToken, authLogout, disabled, editable, onError, onRefresh, onRunAction, onSetSurvey, surveyId } = actions;
  const [form, setForm] = useState<QuestionFormState>(() => createQuestionForm(question));
  const [optionForm, setOptionForm] = useState<OptionFormState>(() => createEmptyOptionForm(getNextOrder(question.options)));
  const [matrixRowForm, setMatrixRowForm] = useState<MatrixRowFormState>(() => createEmptyMatrixRowForm(getNextOrder(question.matrixRows)));
  const editRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const optionInputRef = useRef<HTMLInputElement>(null);
  const rowInputRef = useRef<HTMLInputElement>(null);
  const editorId = `question-editor-${question.id}`;
  const savedOrder = question.order;
  const hasPendingTypeChange = form.type !== question.type;
  const hasPreviousTypeConfigurationWarning = hasPendingTypeChange &&
    ((question.options.length > 0 && !supportsOptionsForType(form.type)) ||
      (question.matrixRows.length > 0 && !supportsMatrixRowsForType(form.type)));
  const { optionCount, needsOptions, needsRows, incomplete } = getAnswerSetup(question);

  useEffect(() => {
    if (focusOnUpdate && !disabled) {
      if (open && optionInputRef.current && optionCount === 0) optionInputRef.current.focus();
      else titleRef.current?.focus();
      onFocused();
    }
  }, [disabled, focusOnUpdate, onFocused, open, optionCount]);

  useEffect(() => {
    setForm((current) => ({ ...current, order: String(savedOrder) }));
  }, [savedOrder]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    const request = buildQuestionRequest(form);
    const validationError = validateQuestionRequest(request);

    if (validationError) {
      onError(validationError);
      return;
    }

    await onRunAction('save-question', 'Pregunta actualizada.', 'No fue posible actualizar la pregunta.', async () => {
      await updateSurveyQuestion(surveyId, sectionId, question.id, request, accessToken, authLogout);
      await onRefresh();
    });
  }

  async function handleAddOption(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    const request = buildOptionRequest({
      ...optionForm,
      value: optionForm.value.trim() || optionForm.text.trim().slice(0, 200)
    });
    const validationError = validateOptionRequest(request);

    if (validationError) {
      onError(validationError);
      return;
    }

    const added = await onRunAction('add-option', 'Opción agregada.', 'No fue posible agregar la opción.', async () => {
      const nextSurvey = await addSurveyQuestionOption(surveyId, sectionId, question.id, request, accessToken, authLogout);
      const nextQuestion = nextSurvey.sections.find((section) => section.id === sectionId)?.questions.find((item) => item.id === question.id);
      onSetSurvey(nextSurvey);
      setOptionForm(createEmptyOptionForm(getNextOrder(nextQuestion?.options ?? [...question.options, request])));
    });
    if (added) requestAnimationFrame(() => optionInputRef.current?.focus());
  }

  async function handleAddMatrixRow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    const request = buildMatrixRowRequest(matrixRowForm);
    const validationError = validateMatrixRowRequest(request);

    if (validationError) {
      onError(validationError);
      return;
    }

    const added = await onRunAction('add-row', 'Fila agregada.', 'No fue posible agregar la fila.', async () => {
      const nextSurvey = await addSurveyMatrixRow(surveyId, sectionId, question.id, request, accessToken, authLogout);
      const nextQuestion = nextSurvey.sections.find((section) => section.id === sectionId)?.questions.find((item) => item.id === question.id);
      onSetSurvey(nextSurvey);
      setMatrixRowForm(createEmptyMatrixRowForm(getNextOrder(nextQuestion?.matrixRows ?? [...question.matrixRows, request])));
    });
    if (added) requestAnimationFrame(() => rowInputRef.current?.focus());
  }

  return (
    <article aria-labelledby={editorId + "-title"} className="builder-question">
      <header className="builder-question__header">
        <div className="builder-question__identity">
          {question.isActive ? <span aria-hidden="true" className="builder-question__number">{position}</span> : null}
          <div>
            <h5 ref={titleRef} id={editorId + "-title"} tabIndex={-1}>{question.text}</h5>
            <p className="builder-question__meta">
              <span>{formatQuestionType(question.type)}</span>
              <span>{question.isRequired ? 'Obligatoria' : 'Opcional'}</span>
              {question.isActive && incomplete ? <span className="builder-warning">Respuestas por configurar</span> : null}
            </p>
          </div>
        </div>
        {editable ? (
          <div className="builder-row-actions">
            <IconButton className="builder-icon-button"
              ref={editRef}
              aria-controls={editorId}
              aria-expanded={open}
              disabled={disabled}
              icon={open ? 'close' : 'edit'}
              label={open ? 'Cerrar edición de pregunta' : 'Editar pregunta'}
              onClick={onToggleEditor}
            />
            {question.isActive ? (
              <>
                <IconButton className="builder-icon-button" disabled={disabled} icon="copy" label="Duplicar pregunta" onClick={onDuplicate} />
                <IconButton className="builder-icon-button" disabled={disabled || !onMoveUp} icon="up" label="Subir pregunta" onClick={onMoveUp} />
                <IconButton className="builder-icon-button" disabled={disabled || !onMoveDown} icon="down" label="Bajar pregunta" onClick={onMoveDown} />
              </>
            ) : null}
            <IconButton className="builder-icon-button"
              danger={question.isActive}
              disabled={disabled}
              icon={question.isActive ? 'remove' : 'restore'}
              label={question.isActive ? 'Quitar pregunta' : 'Restaurar pregunta'}
              onClick={onToggle}
            />
          </div>
        ) : null}
      </header>

      <div className="builder-question__body" hidden={editable && !open} id={editorId}>
        {editable && open ? (
          <form aria-label="Editar pregunta" className="builder-fields" onSubmit={handleSave}>
            <fieldset className="builder-fields" disabled={disabled}>
              <QuestionFields autoFocus={!focusOnUpdate} form={form} onChange={setForm} />
            </fieldset>
            {hasPendingTypeChange ? (
              <p className="inline-message">
                Guardá la pregunta para aplicar el nuevo tipo.
                {hasPreviousTypeConfigurationWarning ? ' La configuración anterior quedará guardada para su tipo original.' : ''}
              </p>
            ) : null}
            <div className="form-actions">
              <button className="primary-button" disabled={disabled} type="submit">Guardar pregunta</button>
              <button className="secondary-button" disabled={disabled} onClick={() => { onToggleEditor(); editRef.current?.focus(); }} type="button">
                Cerrar edición
              </button>
            </div>
          </form>
        ) : null}

        {(!editable || open) && !hasPendingTypeChange && canQuestionHaveOptions(question) ? (
          <div className="builder-answer-block">
            <h6>{canQuestionHaveMatrixRows(question) ? 'Opciones para todas las filas' : 'Opciones de respuesta'}</h6>
            {editable && needsOptions ? <p className="builder-hint">Agregá al menos dos opciones activas antes de publicar.</p> : null}
            {question.options.map((option) => (
              <OptionEditor {...actions} key={option.id} option={option} questionId={question.id} sectionId={sectionId} />
            ))}
            {editable ? (
              <form aria-label="Agregar opción" className="builder-fields builder-add-answer" onSubmit={handleAddOption}>
                <fieldset className="builder-fields" disabled={disabled}>
                  <OptionFields autoValue form={optionForm} inputRef={optionInputRef} onChange={setOptionForm} />
                </fieldset>
                <button className="secondary-button" disabled={disabled} type="submit"><Icon name="add" /> Agregar opción</button>
              </form>
            ) : null}
          </div>
        ) : null}

        {(!editable || open) && !hasPendingTypeChange && canQuestionHaveMatrixRows(question) ? (
          <div className="builder-answer-block">
            <h6>Filas de la matriz</h6>
            {editable && needsRows ? <p className="builder-hint">Agregá cada aspecto a evaluar como una fila. Las opciones se repiten en todas las filas.</p> : null}
            {question.matrixRows.map((row) => (
              <MatrixRowEditor {...actions} key={row.id} questionId={question.id} row={row} sectionId={sectionId} />
            ))}
            {editable ? (
              <form aria-label="Agregar fila" className="builder-fields builder-add-answer" onSubmit={handleAddMatrixRow}>
                <fieldset className="builder-fields" disabled={disabled}>
                  <MatrixRowFields form={matrixRowForm} inputRef={rowInputRef} onChange={setMatrixRowForm} />
                </fieldset>
                <button className="secondary-button" disabled={disabled} type="submit"><Icon name="add" /> Agregar fila</button>
              </form>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function OptionEditor({
  option, questionId, sectionId, ...actions
}: BuilderActions & { option: SurveyQuestionOptionDto; questionId: string; sectionId: string }) {
  const { accessToken, authLogout, disabled, editable, onError, onRefresh, onRunAction, onSetSurvey, surveyId } = actions;
  const [form, setForm] = useState(() => createOptionForm(option));

  if (!editable) return <ReadOnlyLine isActive={option.isActive} order={option.order} text={option.text} />;

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    const request = buildOptionRequest(form);
    const validationError = validateOptionRequest(request);
    if (validationError) {
      onError(validationError);
      return;
    }

    await onRunAction('save-option', 'Opción actualizada.', 'No fue posible actualizar la opción.', async () => {
      const nextSurvey = await updateSurveyQuestionOption(surveyId, sectionId, questionId, option.id, request, accessToken, authLogout);
      if (nextSurvey) onSetSurvey(nextSurvey);
      else await onRefresh();
    });
  }

  async function handleToggle() {
    if (!accessToken) return;

    await onRunAction('toggle-option', option.isActive ? 'Opción desactivada.' : 'Opción activada.', 'No fue posible cambiar el estado de la opción.', async () => {
      await setSurveyQuestionOptionActive(surveyId, sectionId, questionId, option.id, !option.isActive, accessToken, authLogout);
      await onRefresh();
    });
  }

  return (
    <AnswerRowEditor
      disabled={disabled}
      isActive={option.isActive}
      onEdit={() => setForm(createOptionForm(option))}
      onSave={handleSave}
      onToggle={() => void handleToggle()}
      text={option.text}
      unit="opción"
    >
      <OptionFields form={form} onChange={setForm} />
    </AnswerRowEditor>
  );
}

function MatrixRowEditor({
  questionId, row, sectionId, ...actions
}: BuilderActions & { questionId: string; row: SurveyMatrixRowDto; sectionId: string }) {
  const { accessToken, authLogout, disabled, editable, onError, onRefresh, onRunAction, onSetSurvey, surveyId } = actions;
  const [form, setForm] = useState(() => createMatrixRowForm(row));

  if (!editable) return <ReadOnlyLine isActive={row.isActive} order={row.order} text={row.text} />;

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;

    const request = buildMatrixRowRequest(form);
    const validationError = validateMatrixRowRequest(request);
    if (validationError) {
      onError(validationError);
      return;
    }

    await onRunAction('save-row', 'Fila actualizada.', 'No fue posible actualizar la fila.', async () => {
      const nextSurvey = await updateSurveyMatrixRow(surveyId, sectionId, questionId, row.id, request, accessToken, authLogout);
      if (nextSurvey) onSetSurvey(nextSurvey);
      else await onRefresh();
    });
  }

  async function handleToggle() {
    if (!accessToken) return;

    await onRunAction('toggle-row', row.isActive ? 'Fila desactivada.' : 'Fila activada.', 'No fue posible cambiar el estado de la fila.', async () => {
      await setSurveyMatrixRowActive(surveyId, sectionId, questionId, row.id, !row.isActive, accessToken, authLogout);
      await onRefresh();
    });
  }

  return (
    <AnswerRowEditor
      disabled={disabled}
      isActive={row.isActive}
      onEdit={() => setForm(createMatrixRowForm(row))}
      onSave={handleSave}
      onToggle={() => void handleToggle()}
      text={row.text}
      unit="fila"
    >
      <MatrixRowFields form={form} onChange={setForm} />
    </AnswerRowEditor>
  );
}

function AnswerRowEditor({
  children, disabled, isActive, onEdit, onSave, onToggle, text, unit
}: {
  children: ReactNode;
  disabled: boolean;
  isActive: boolean;
  onEdit: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onToggle: () => void;
  text: string;
  unit: 'opción' | 'fila';
}) {
  const [editing, setEditing] = useState(false);
  const editorId = useId();
  return (
    <div className="builder-answer-row">
      <div className="builder-answer-row__summary">
        <span>{text}</span>
        <div className="builder-row-actions">
          {!isActive ? <ActivityBadge isActive={false} /> : null}
          <IconButton className="builder-icon-button"
            aria-controls={editorId}
            aria-expanded={editing}
            disabled={disabled}
            icon={editing ? 'close' : 'edit'}
            label={editing ? `Cerrar edición de ${unit}` : `Editar ${unit}`}
            onClick={() => {
              if (!editing) onEdit();
              setEditing(!editing);
            }}
          />
          <IconButton className="builder-icon-button"
            danger={isActive}
            disabled={disabled}
            icon={isActive ? 'remove' : 'restore'}
            label={isActive ? `Desactivar ${unit}` : `Activar ${unit}`}
            onClick={onToggle}
          />
        </div>
      </div>
      <div hidden={!editing} id={editorId}>
        {editing ? (
          <form className="builder-fields" onSubmit={onSave}>
            <fieldset className="builder-fields" disabled={disabled}>{children}</fieldset>
            <div className="form-actions">
              <button className="secondary-button" disabled={disabled} type="submit">Guardar {unit}</button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}

function SectionFields({
  autoFocus, form, onChange
}: {
  autoFocus?: boolean;
  form: SectionFormState;
  onChange: (nextForm: SectionFormState) => void;
}) {
  return (
    <>
      <label>
        <span>Título de la sección</span>
        <input
          autoFocus={autoFocus}
          className="text-input"
          maxLength={200}
          onChange={(event) => onChange({ ...form, title: event.target.value })}
          required
          value={form.title}
        />
      </label>
      <label>
        <span>Descripción <small>(opcional)</small></span>
        <textarea
          className="text-area"
          maxLength={1000}
          onChange={(event) => onChange({ ...form, description: event.target.value })}
          rows={2}
          value={form.description}
        />
      </label>
      <BuilderDisclosure label="Configuración avanzada">
        <OrderField value={form.order} onChange={(order) => onChange({ ...form, order })} />
      </BuilderDisclosure>
    </>
  );
}

const questionTypeHelp: Record<SurveyQuestionType, string> = {
  SingleChoice: 'Se elige una sola opción de una lista.',
  MultipleChoice: 'Se pueden marcar varias opciones.',
  ShortText: 'Para respuestas de una línea, como una palabra o una frase.',
  LongText: 'Para respuestas abiertas que necesitan más espacio.',
  RatingScale: 'Se elige un número entre el mínimo y el máximo que definas.',
  MatrixSingleChoice: 'Se elige una opción por fila. Sirve para evaluar varios aspectos con la misma escala.'
};

function QuestionFields({
  autoFocus, form, onChange
}: {
  autoFocus?: boolean;
  form: QuestionFormState;
  onChange: (nextForm: QuestionFormState) => void;
}) {
  const helpId = useId();
  const supportsOther = supportsOtherForType(form.type);

  function handleTypeChange(type: SurveyQuestionType) {
    onChange({
      ...form,
      type,
      allowsOtherOption: supportsOtherForType(type) ? form.allowsOtherOption : false,
      ratingMin: type === 'RatingScale' ? form.ratingMin || '1' : '',
      ratingMax: type === 'RatingScale' ? form.ratingMax || '5' : ''
    });
  }

  return (
    <>
      <label>
        <span>Texto de la pregunta</span>
        <textarea
          autoFocus={autoFocus}
          className="text-area"
          maxLength={1000}
          onChange={(event) => onChange({ ...form, text: event.target.value })}
          required
          rows={2}
          value={form.text}
        />
      </label>
      <div className="builder-field-with-hint">
        <label>
          <span>Tipo de respuesta</span>
          <select
            aria-describedby={helpId}
            className="text-input"
            onChange={(event) => handleTypeChange(event.target.value as SurveyQuestionType)}
            value={form.type}
          >
            {SURVEY_QUESTION_TYPES.map((type) => <option key={type} value={type}>{formatQuestionType(type)}</option>)}
          </select>
        </label>
        <p className="builder-hint" id={helpId}>{questionTypeHelp[form.type]}</p>
      </div>
      {form.type === 'RatingScale' ? (
        <div className="builder-field-pair">
          <label>
            <span>Mínimo de la escala</span>
            <input className="text-input" onChange={(event) => onChange({ ...form, ratingMin: event.target.value })} required type="number" value={form.ratingMin} />
          </label>
          <label>
            <span>Máximo de la escala</span>
            <input className="text-input" onChange={(event) => onChange({ ...form, ratingMax: event.target.value })} required type="number" value={form.ratingMax} />
          </label>
        </div>
      ) : null}
      <label className="checkbox-field">
        <input checked={form.isRequired} onChange={(event) => onChange({ ...form, isRequired: event.target.checked })} type="checkbox" />
        <span>Respuesta obligatoria</span>
      </label>
      <BuilderDisclosure label="Configuración avanzada">
        <label className="checkbox-field">
          <input checked={form.allowsComment} onChange={(event) => onChange({ ...form, allowsComment: event.target.checked })} type="checkbox" />
          <span>Permitir un comentario adicional</span>
        </label>
        {supportsOther ? (
          <label className="checkbox-field">
            <input checked={form.allowsOtherOption} onChange={(event) => onChange({ ...form, allowsOtherOption: event.target.checked })} type="checkbox" />
            <span>Incluir la opción «Otra»</span>
          </label>
        ) : null}
        <OrderField value={form.order} onChange={(order) => onChange({ ...form, order })} />
      </BuilderDisclosure>
    </>
  );
}

function OptionFields({
  autoValue, form, inputRef, onChange
}: {
  autoValue?: boolean;
  form: OptionFormState;
  inputRef?: RefObject<HTMLInputElement | null>;
  onChange: (nextForm: OptionFormState) => void;
}) {
  return (
    <>
      <label>
        <span>Texto de la opción</span>
        <input
          ref={inputRef}
          className="text-input"
          maxLength={500}
          onChange={(event) => onChange({ ...form, text: event.target.value })}
          required
          value={form.text}
        />
      </label>
      <BuilderDisclosure label="Valor interno y orden">
        <label>
          <span>Valor interno</span>
          <input
            className="text-input"
            maxLength={200}
            onChange={(event) => onChange({ ...form, value: event.target.value })}
            placeholder={autoValue ? 'Se usa el texto de la opción' : undefined}
            value={form.value}
          />
        </label>
        <OrderField value={form.order} onChange={(order) => onChange({ ...form, order })} />
      </BuilderDisclosure>
    </>
  );
}

function MatrixRowFields({
  form, inputRef, onChange
}: {
  form: MatrixRowFormState;
  inputRef?: RefObject<HTMLInputElement | null>;
  onChange: (nextForm: MatrixRowFormState) => void;
}) {
  return (
    <>
      <label>
        <span>Texto de la fila</span>
        <input
          ref={inputRef}
          className="text-input"
          maxLength={500}
          onChange={(event) => onChange({ ...form, text: event.target.value })}
          required
          value={form.text}
        />
      </label>
      <BuilderDisclosure label="Cambiar orden de la fila">
        <OrderField value={form.order} onChange={(order) => onChange({ ...form, order })} />
      </BuilderDisclosure>
    </>
  );
}

function OrderField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="builder-order-field">
      <span>Orden</span>
      <input
        className="text-input"
        min={1}
        onChange={(event) => onChange(event.target.value)}
        onInvalid={(event) => {
          const disclosure = event.currentTarget.closest("details");
          if (disclosure) disclosure.open = true;
        }}
        type="number"
        value={value}
      />
    </label>
  );
}

function ReadOnlyLine({ isActive, order, text }: { isActive: boolean; order: number; text: string }) {
  return (
    <div className="readonly-line">
      <span>{order}. {text}</span>
      <ActivityBadge isActive={isActive} />
    </div>
  );
}

function createSurveyForm(survey: SurveyDetailDto): SurveyFormState {
  return {
    title: survey.title,
    description: survey.description ?? '',
    target: survey.target,
  };
}

function createEmptySectionForm(order: number): SectionFormState {
  return {
    title: '',
    description: '',
    order: String(order)
  };
}

function createSectionForm(section: SurveySectionDto): SectionFormState {
  return {
    title: section.title,
    description: section.description ?? '',
    order: String(section.order)
  };
}

function createEmptyQuestionForm(order: number): QuestionFormState {
  return {
    text: '',
    type: 'SingleChoice',
    isRequired: true,
    allowsComment: false,
    allowsOtherOption: false,
    order: String(order),
    ratingMin: '',
    ratingMax: ''
  };
}

function createQuestionForm(question: SurveyQuestionDto): QuestionFormState {
  return {
    text: question.text,
    type: question.type,
    isRequired: question.isRequired,
    allowsComment: question.allowsComment,
    allowsOtherOption: question.allowsOtherOption,
    order: String(question.order),
    ratingMin: question.ratingMin === null ? '' : String(question.ratingMin),
    ratingMax: question.ratingMax === null ? '' : String(question.ratingMax)
  };
}

function createEmptyOptionForm(order: number): OptionFormState {
  return {
    text: '',
    value: '',
    order: String(order)
  };
}

function createOptionForm(option: SurveyQuestionOptionDto): OptionFormState {
  return {
    text: option.text,
    value: option.value,
    order: String(option.order)
  };
}

function createEmptyMatrixRowForm(order: number): MatrixRowFormState {
  return {
    text: '',
    order: String(order)
  };
}

function createMatrixRowForm(row: SurveyMatrixRowDto): MatrixRowFormState {
  return {
    text: row.text,
    order: String(row.order)
  };
}

function buildSectionRequest(form: SectionFormState): CreateSurveySectionRequest {
  return {
    title: form.title.trim(),
    description: trimmedOrNull(form.description),
    order: Number(form.order)
  };
}

function buildQuestionRequest(form: QuestionFormState): CreateSurveyQuestionRequest {
  const isRating = form.type === 'RatingScale';

  return {
    text: form.text.trim(),
    type: form.type,
    isRequired: form.isRequired,
    allowsComment: form.allowsComment,
    allowsOtherOption: supportsOtherForType(form.type) ? form.allowsOtherOption : false,
    order: Number(form.order),
    ratingMin: isRating && form.ratingMin !== "" ? Number(form.ratingMin) : null,
    ratingMax: isRating && form.ratingMax !== "" ? Number(form.ratingMax) : null
  };
}

function buildOptionRequest(form: OptionFormState): CreateSurveyQuestionOptionRequest {
  return {
    text: form.text.trim(),
    value: form.value.trim(),
    order: Number(form.order)
  };
}

function buildMatrixRowRequest(form: MatrixRowFormState): CreateSurveyMatrixRowRequest {
  return {
    text: form.text.trim(),
    order: Number(form.order)
  };
}

function validateSectionRequest(request: CreateSurveySectionRequest): string | null {
  if (!request.title) {
    return 'Ingresá el título de la sección.';
  }

  return validateOrder(request.order);
}

function validateQuestionRequest(request: CreateSurveyQuestionRequest): string | null {
  if (!request.text) {
    return 'Ingresá el texto de la pregunta.';
  }

  const orderError = validateOrder(request.order);

  if (orderError) {
    return orderError;
  }

  if (request.type === 'RatingScale') {
    if (request.ratingMin === null || request.ratingMax === null || request.ratingMin >= request.ratingMax) {
      return 'Configurá una escala de valoración válida.';
    }
  }

  return null;
}

function validateOptionRequest(request: CreateSurveyQuestionOptionRequest): string | null {
  if (!request.text) {
    return 'Ingresá el texto de la opción.';
  }

  if (!request.value) {
    return 'Ingresá el valor de la opción.';
  }

  return validateOrder(request.order);
}

function validateMatrixRowRequest(request: CreateSurveyMatrixRowRequest): string | null {
  if (!request.text) {
    return 'Ingresá el texto de la fila.';
  }

  return validateOrder(request.order);
}

function validateOrder(order: number): string | null {
  if (!Number.isInteger(order) || order <= 0) {
    return 'Indicá un orden mayor a cero.';
  }

  return null;
}

function supportsOtherForType(type: SurveyQuestionType): boolean {
  return type === 'SingleChoice' || type === 'MultipleChoice';
}

function supportsOptionsForType(type: SurveyQuestionType): boolean {
  return type === 'SingleChoice' || type === 'MultipleChoice' || type === 'MatrixSingleChoice';
}

function supportsMatrixRowsForType(type: SurveyQuestionType): boolean {
  return type === 'MatrixSingleChoice';
}
