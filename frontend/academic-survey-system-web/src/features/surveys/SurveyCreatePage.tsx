import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createSurvey } from '../../api/surveysApi';
import { useAuth } from '../../auth/AuthProvider';
import type { SurveyTarget } from '../../types/surveys';
import { SURVEY_TARGETS } from '../../types/surveys';
import {
  formatSurveyTarget,
  getFriendlySurveyError,
  MANAGE_SURVEY_TEMPLATES_PERMISSION,
  PermissionDeniedPanel,
  trimmedOrNull
} from './surveyUi';

import { Icon } from '../../components/ui/Icon';
import './SurveyBuilder.css';

interface SurveyCreateFormState {
  title: string;
  description: string;
  target: SurveyTarget;
}

const initialForm: SurveyCreateFormState = {
  title: '',
  description: '',
  target: 'Student',
};

export function SurveyCreatePage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const titleInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<SurveyCreateFormState>(initialForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const accessToken = auth.accessToken;
  const canManageTemplates = auth.hasPermission(MANAGE_SURVEY_TEMPLATES_PERMISSION);

  if (!canManageTemplates) {
    return <PermissionDeniedPanel />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!accessToken) {
      return;
    }

    if (!form.title.trim()) {
      setFormError('Ingresá un título para identificar la plantilla.');
      titleInput.current?.focus();
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const createdSurvey = await createSurvey(
        {
          title: form.title.trim(),
          description: trimmedOrNull(form.description),
          target: form.target,
          isAnonymous: true
        },
        accessToken,
        auth.logout
      );

      navigate(`/app/surveys/${createdSurvey.id}/edit`, { replace: true, state: { editableVersionMessage: 'Borrador creado. Ya podés agregar secciones y preguntas.' } });
    } catch (error) {
      setFormError(getFriendlySurveyError(error, 'No fue posible crear la encuesta.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="app-content survey-builder survey-create-page">
      <Link className="builder-back-link" to="/app/surveys"><Icon name="back" /> Plantillas de encuesta</Link>
      <header className="surveys-header">
        <div>
          <h2>Nueva plantilla de encuesta</h2>
          <p>Ingresá los datos básicos para guardar un borrador y empezar a agregar preguntas.</p>
        </div>
      </header>

      <ol className="builder-stages" aria-label="Pasos de creación" role="list">
        <li aria-current="step"><strong>1</strong> Datos de la plantilla</li>
        <li><strong>2</strong> Secciones y preguntas</li>
        <li><strong>3</strong> Revisar y publicar</li>
      </ol>

      <form aria-busy={isSubmitting} className="survey-admin-form builder-create-form" onSubmit={handleSubmit}>
        <label>
          <span>Título de la plantilla</span>
          <input
            ref={titleInput}
            autoFocus
            aria-describedby={formError ? "survey-create-error" : undefined}
            aria-invalid={formError && !form.title.trim() ? true : undefined}
            disabled={isSubmitting}
            className="text-input"
            maxLength={200}
            onChange={(event) => {
              setForm((current) => ({ ...current, title: event.target.value }));
              setFormError(null);
            }}
            required
            type="text"
            value={form.title}
          />
        </label>

        <label>
          <span>Descripción <small>(opcional)</small></span>
          <textarea
            disabled={isSubmitting}
            className="text-area"
            maxLength={1000}
            onChange={(event) => {
              setForm((current) => ({ ...current, description: event.target.value }));
              setFormError(null);
            }}
            rows={4}
            value={form.description}
          />
        </label>

        <label>
          <span>¿Quién responderá?</span>
          <select
            disabled={isSubmitting}
            className="text-input"
            onChange={(event) =>
              setForm((current) => ({ ...current, target: event.target.value as SurveyTarget }))
            }
            value={form.target}
          >
            {SURVEY_TARGETS.map((target) => (
              <option key={target} value={target}>
                {formatSurveyTarget(target)}
              </option>
            ))}
          </select>
        </label>

        <p className="inline-message">Las respuestas se reciben de forma anónima.</p>

        {formError ? (
          <p className="submit-error" id="survey-create-error" role="alert">
            {formError}
          </p>
        ) : null}

        <div className="form-actions">
          <button className="primary-button" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Guardando borrador…' : 'Guardar borrador y continuar'}
          </button>
          <Link className="secondary-link-button" to="/app/surveys">Cancelar</Link>
        </div>
      </form>
    </section>
  );
}
