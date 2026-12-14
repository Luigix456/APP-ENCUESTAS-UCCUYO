import type { CreateTeacherRequest } from '../../types/academicCatalog';

export const emptyTeacherForm: CreateTeacherRequest = {
  firstName: '',
  lastName: '',
  email: null
};

const nameMaxLength = 100;
const emailMaxLength = 320;

export function normalizeNewTeacher(form: CreateTeacherRequest): CreateTeacherRequest {
  return {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    email: form.email?.trim() || null
  };
}

export function validateNewTeacher(teacher: CreateTeacherRequest): string | null {
  if (!teacher.firstName) return 'Ingresá el nombre del docente.';
  if (!teacher.lastName) return 'Ingresá el apellido del docente.';

  if (teacher.firstName.length > nameMaxLength || teacher.lastName.length > nameMaxLength) {
    return 'El nombre y el apellido admiten hasta 100 caracteres cada uno.';
  }

  if (teacher.email && teacher.email.length > emailMaxLength) {
    return 'El correo electrónico admite hasta 320 caracteres.';
  }

  return null;
}

export function CreateTeacherFields({
  disabled,
  form,
  onChange
}: {
  disabled: boolean;
  form: CreateTeacherRequest;
  onChange: (form: CreateTeacherRequest) => void;
}) {
  return (
    <>
      <div className="modal-form-grid">
        <label>
          <span>Nombre</span>
          <input
            autoComplete="off"
            autoFocus
            className="text-input"
            disabled={disabled}
            maxLength={nameMaxLength}
            onChange={(event) => onChange({ ...form, firstName: event.target.value })}
            required
            value={form.firstName}
          />
        </label>
        <label>
          <span>Apellido</span>
          <input
            autoComplete="off"
            className="text-input"
            disabled={disabled}
            maxLength={nameMaxLength}
            onChange={(event) => onChange({ ...form, lastName: event.target.value })}
            required
            value={form.lastName}
          />
        </label>
      </div>
      <label>
        <span>Correo electrónico <small>(opcional)</small></span>
        <input
          autoComplete="off"
          className="text-input"
          disabled={disabled}
          maxLength={emailMaxLength}
          onChange={(event) => onChange({ ...form, email: event.target.value || null })}
          type="email"
          value={form.email ?? ''}
        />
      </label>
    </>
  );
}
