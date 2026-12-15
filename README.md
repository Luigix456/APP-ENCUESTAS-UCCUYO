# Sistema Web de Gestión de Encuestas Académicas

Aplicación web para la gestión de encuestas académicas. El backend usa Clean Architecture y cuenta con infraestructura inicial de persistencia configurada con Entity Framework Core y PostgreSQL.

## Tecnologías iniciales

- .NET 8
- ASP.NET Core Web API
- C#
- Clean Architecture
- Entity Framework Core 8
- PostgreSQL
- Npgsql.EntityFrameworkCore.PostgreSQL
- BCrypt.Net-Next 4.2.0
- Microsoft.AspNetCore.Authentication.JwtBearer 8.0.30
- System.IdentityModel.Tokens.Jwt 8.22.0
- QuestPDF 2026.9.1
- React
- Vite
- TypeScript
- xUnit

## Estructura del repositorio

```text
/
|-- backend/
|   |-- AcademicSurveySystem.sln
|   |-- src/
|   |   |-- AcademicSurveySystem.Domain/
|   |   |-- AcademicSurveySystem.Application/
|   |   |-- AcademicSurveySystem.Infrastructure/
|   |   `-- AcademicSurveySystem.Api/
|   `-- tests/
|       |-- AcademicSurveySystem.UnitTests/
|       `-- AcademicSurveySystem.IntegrationTests/
|-- frontend/
|   `-- academic-survey-system-web/
|-- .gitignore
`-- README.md
```

## Requisitos previos

- .NET SDK 8 o superior con soporte para `net8.0`
- Node.js y npm
- PostgreSQL local para probar la conexión real
- Herramienta `dotnet-ef` para ejecutar comandos de migración

## PostgreSQL

Base local esperada:

```text
academic_survey_db
```

La cadena de conexión se lee desde `ConnectionStrings:DefaultConnection` y puede sobrescribirse con la variable de entorno `ConnectionStrings__DefaultConnection`.

Las credenciales reales deben proporcionarse mediante variable de entorno. No se deben almacenar secretos reales ni credenciales de producción en el repositorio.

PowerShell:

```powershell
$env:ConnectionStrings__DefaultConnection="Host=localhost;Port=5432;Database=academic_survey_db;Username=postgres;Password=TU_PASSWORD"
```

Bash:

```bash
export ConnectionStrings__DefaultConnection="Host=localhost;Port=5432;Database=academic_survey_db;Username=postgres;Password=TU_PASSWORD"
```

`appsettings.Development.json` contiene una cadena local de ejemplo para desarrollo.

## Seguridad de Contraseñas

Las contraseñas no se almacenan en texto plano. La infraestructura usa `BCrypt.Net-Next` 4.2.0 y guarda únicamente hashes BCrypt.

La configuración no sensible del factor de trabajo se encuentra en `Security:PasswordHashing:WorkFactor`. El valor predeterminado es `12` y el rango permitido es de `10` a `16`.

Política mínima para la contraseña del administrador inicial:

- Mínimo 12 caracteres
- Máximo 64 caracteres
- Máximo 72 bytes en UTF-8
- Al menos una letra mayúscula
- Al menos una letra minúscula
- Al menos un número
- Al menos un carácter no alfanumérico

## Ejecutar Backend

```bash
cd backend
dotnet restore AcademicSurveySystem.sln
dotnet run --project src/AcademicSurveySystem.Api/AcademicSurveySystem.Api.csproj
```

## Health Check

Endpoint:

```text
GET /api/health
```

PowerShell:

```powershell
Invoke-RestMethod http://localhost:5047/api/health
```

Bash:

```bash
curl http://localhost:5047/api/health
```

El endpoint valida que la API esté activa y que `ApplicationDbContext` pueda conectarse a PostgreSQL.

Resultado esperado cuando PostgreSQL está disponible y la cadena de conexión es válida:

```text
HTTP 200
```

```json
{
  "status": "Healthy",
  "service": "AcademicSurveySystem.Api",
  "checks": [
    {
      "name": "ApplicationDbContext",
      "status": "Healthy"
    }
  ]
}
```

Si PostgreSQL no está disponible o la cadena de conexión no es válida, el health check debe reflejar el estado real y devolver `HTTP 503`.

## Entity Framework Core

La migración `InitialInfrastructure` inicializa el historial de Entity Framework Core. Las migraciones posteriores crean las entidades del sistema.

La migración `AddIdentityCore` agrega el núcleo persistente de identidad y autorización. Esa migración no inserta usuarios ni contraseñas y no modifica la configuración de autenticación.

La migración `SeedIdentityCatalog` agrega un catálogo inicial determinista de cuatro roles institucionales y catorce permisos. Los estudiantes no poseen rol porque responderán encuestas públicas y anónimas mediante sesiones QR.

Tablas creadas por el núcleo de identidad:

- `users`: usuarios internos del sistema. Almacena datos básicos, estado y `password_hash`; no almacena contraseñas en texto plano.
- `roles`: roles asignables a usuarios.
- `permissions`: permisos del sistema agrupados por módulo.
- `user_roles`: relación muchos a muchos entre usuarios y roles.
- `role_permissions`: relación muchos a muchos entre roles y permisos.

Roles institucionales iniciales:

| Rol | Finalidad |
| --- | --- |
| Administrador | Administración completa |
| Encuestadora | Gestión de sesiones de encuesta |
| Decana | Consulta institucional |
| Director de carrera | Consulta limitada a su carrera |

Crear una migración:

```bash
dotnet ef migrations add NombreMigracion \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api \
  --output-dir Persistence/Migrations
```

Crear la migración del núcleo de identidad:

```bash
dotnet ef migrations add AddIdentityCore \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api \
  --output-dir Persistence/Migrations
```

Crear la migración del catálogo inicial de identidad:

```bash
dotnet ef migrations add SeedIdentityCatalog \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api \
  --output-dir Persistence/Migrations
```

Listar migraciones:

```bash
dotnet ef migrations list \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api
```

Aplicar migraciones:

```bash
dotnet ef database update \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api
```

## Bootstrap del Administrador Inicial

El primer administrador se crea únicamente mediante el comando explícito `--bootstrap-admin`. El inicio normal de la API no crea usuarios, no exige `InitialAdmin` y no ejecuta migraciones automáticamente.

Orden recomendado:

1. Configurar `ConnectionStrings__DefaultConnection`.
2. Aplicar las migraciones con `dotnet ef database update`.
3. Configurar las variables `InitialAdmin`.
4. Ejecutar `--bootstrap-admin`.
5. Eliminar las variables sensibles `InitialAdmin`.

Variables requeridas:

- `InitialAdmin__FirstName`
- `InitialAdmin__LastName`
- `InitialAdmin__Email`
- `InitialAdmin__Password`

PowerShell:

```powershell
$env:InitialAdmin__FirstName="Nombre"
$env:InitialAdmin__LastName="Apellido"
$env:InitialAdmin__Email="admin@institucion.edu.ar"
$env:InitialAdmin__Password="REEMPLAZAR_CON_PASSWORD_SEGURA"

dotnet run `
  --project src/AcademicSurveySystem.Api `
  -- --bootstrap-admin

Remove-Item Env:InitialAdmin__Password
Remove-Item Env:InitialAdmin__FirstName
Remove-Item Env:InitialAdmin__LastName
Remove-Item Env:InitialAdmin__Email
```

Bash:

```bash
export InitialAdmin__FirstName="Nombre"
export InitialAdmin__LastName="Apellido"
export InitialAdmin__Email="admin@institucion.edu.ar"
export InitialAdmin__Password="REEMPLAZAR_CON_PASSWORD_SEGURA"

dotnet run \
  --project src/AcademicSurveySystem.Api \
  -- --bootstrap-admin

unset InitialAdmin__Password
unset InitialAdmin__FirstName
unset InitialAdmin__LastName
unset InitialAdmin__Email
```

El comando es idempotente: si ya existe un usuario con rol `administrator`, finaliza correctamente sin crear otro administrador y sin restablecer contraseñas. Si el email configurado ya pertenece a un usuario que no es administrador, el comando falla y no eleva privilegios silenciosamente.

## Seed catálogo académico UCCuyo

El catálogo institucional de UCCuyo se carga con un comando explícito e idempotente. Inserta únicamente unidades académicas y carreras/trayectos académicos faltantes: no crea materias, docentes, ciclos lectivos ni matrículas.

El total esperado del catálogo estático es:

- 9 unidades académicas.
- 62 carreras/trayectos académicos.

El seeder busca primero por `Code` normalizado y luego evita duplicados por nombre cuando corresponde. No borra registros existentes, no reemplaza IDs, no renombra carreras existentes y preserva datos ya vinculados, como la carrera `tuds` si ya existe.

PowerShell:

```powershell
dotnet run `
  --project src/AcademicSurveySystem.Api `
  -- --seed-uccuyo-academic-catalog
```

Bash:

```bash
dotnet run \
  --project src/AcademicSurveySystem.Api \
  -- --seed-uccuyo-academic-catalog
```

Antes de ejecutarlo, configurar `ConnectionStrings__DefaultConnection` y aplicar las migraciones existentes. El comando no ejecuta migraciones automáticamente y no requiere credenciales JWT.

## Carga de materias de los planes UCCuyo

Después de aplicar las migraciones y cargar las unidades y carreras, ejecutar desde la carpeta del proyecto con la conexión habitual de PostgreSQL configurada.

```powershell
dotnet run --project backend/src/AcademicSurveySystem.Api -- --seed-uccuyo-subject-plans
```

El comando relaciona las materias con el código de carrera, conserva las materias existentes y puede repetirse. El catálogo integrado reúne 1.801 materias y actividades curriculares de 60 PDF. Se excluyeron siete requisitos que no son materias ni actividades de cursado. Las opciones de optativa, los módulos, las prácticas y los trabajos finales se conservan.

Los planes sin año usan el valor 0, que se muestra como «Año sin especificar». Si el plan indica «Semestral» sin numerarlo, se mantiene esa etiqueta. Los otros períodos se conservan según el PDF. El archivo integrado registra el PDF y la página de cada entrada. Las maestrías en Gestión de Nuevas Tecnologías en Comunicación y en Evaluación Psicológica con Mención en TCC quedan sin materias porque el conjunto no contiene sus PDF.

## Reset de contraseña de administrador

El comando `--reset-admin-password` permite restablecer la contraseña de un usuario administrador existente. No crea usuarios nuevos, no asigna roles, no modifica permisos, no emite JWT y no ejecuta migraciones automáticamente.

Variables requeridas:

- `AdminPasswordReset__Email`: email del usuario administrador existente.
- `AdminPasswordReset__NewPassword`: nueva contraseña, validada con la misma política usada para el administrador inicial.

PowerShell:

```powershell
$env:AdminPasswordReset__Email="admin@institucion.edu.ar"
$env:AdminPasswordReset__NewPassword="REEMPLAZAR_CON_PASSWORD_SEGURA"

dotnet run `
  --project src/AcademicSurveySystem.Api `
  -- --reset-admin-password

Remove-Item Env:AdminPasswordReset__NewPassword
Remove-Item Env:AdminPasswordReset__Email
```

Bash:

```bash
export AdminPasswordReset__Email="admin@institucion.edu.ar"
export AdminPasswordReset__NewPassword="REEMPLAZAR_CON_PASSWORD_SEGURA"

dotnet run \
  --project src/AcademicSurveySystem.Api \
  -- --reset-admin-password

unset AdminPasswordReset__NewPassword
unset AdminPasswordReset__Email
```

Advertencias de seguridad:

- Ejecutar el comando sólo desde un entorno administrativo confiable.
- No escribir contraseñas reales en documentación, commits, tickets, capturas ni historial compartido.
- El comando no imprime la contraseña ni el hash.
- Si el usuario no existe o no tiene rol `administrator`, falla sin modificar la contraseña.
- El comando es independiente de `--bootstrap-admin`; no deben ejecutarse ambos flags en la misma invocación.

## Autenticación JWT

La API emite JWT firmados con HMAC SHA-256. La clave de firma no debe almacenarse en `appsettings.json`; debe configurarse mediante variable de entorno o secretos locales.

Configuración base:

```json
{
  "Jwt": {
    "Issuer": "AcademicSurveySystem",
    "Audience": "AcademicSurveySystem.Web",
    "SigningKey": "",
    "AccessTokenExpirationMinutes": 60
  }
}
```

Variables soportadas:

- `Jwt__SigningKey`: obligatoria en el inicio normal de la API; mínimo 32 caracteres.
- `Jwt__Issuer`: opcional.
- `Jwt__Audience`: opcional.
- `Jwt__AccessTokenExpirationMinutes`: opcional; mínimo 5 y máximo 1440.

PowerShell:

```powershell
$env:Jwt__SigningKey="REEMPLAZAR_CON_CLAVE_SEGURA_DE_AL_MENOS_32_CARACTERES"
```

Bash:

```bash
export Jwt__SigningKey="REEMPLAZAR_CON_CLAVE_SEGURA_DE_AL_MENOS_32_CARACTERES"
```

El modo `--bootstrap-admin` no requiere `Jwt__SigningKey`, porque no inicia el servidor web ni emite tokens.

### Login

Endpoint:

```text
POST /api/auth/login
```

Request:

```json
{
  "email": "admin@institucion.edu.ar",
  "password": "REEMPLAZAR_CON_PASSWORD_DEL_ADMINISTRADOR"
}
```

Respuesta exitosa de ejemplo, sin token real:

```json
{
  "accessToken": "TOKEN_JWT_EMITIDO",
  "tokenType": "Bearer",
  "expiresAtUtc": "2026-09-03T18:00:00Z",
  "user": {
    "id": "00000000-0000-0000-0000-000000000000",
    "firstName": "Nombre",
    "lastName": "Apellido",
    "email": "admin@institucion.edu.ar",
    "roles": ["administrator"],
    "permissions": ["identity.users.read"]
  }
}
```

Los errores de credenciales usan mensajes genéricos. Usuarios `Inactive` o `Blocked` reciben `HTTP 403` y no pueden iniciar sesión.

Si BCrypt indica `SuccessRehashNeeded`, la API actualiza el `password_hash` con el factor de trabajo vigente sin exponer el hash anterior ni el nuevo.

### Usuario Actual

Endpoint:

```text
GET /api/auth/me
```

Requiere header:

```text
Authorization: Bearer TOKEN_JWT_EMITIDO
```

Este endpoint devuelve los datos del usuario desde claims del token y no consulta la base de datos en esta etapa.

La API autoriza las operaciones mediante claims `permission`, con atributos como `[RequirePermission("identity.users.read")]` y políticas como `Permission:identity.users.read`.

Todavía no existen refresh tokens, recuperación de contraseña, cambio de contraseña, registro público ni frontend de login.

## Administración de Usuarios

La API permite administrar usuarios internos desde endpoints protegidos. La creación usa la misma política de contraseña del administrador inicial, almacena únicamente hash BCrypt y nunca devuelve contraseñas ni hashes en los DTOs.

Ruta base de usuarios:

```text
/api/identity/users
```

Endpoints:

- `GET /api/identity/users?includeInactive=false`
- `GET /api/identity/users/{userId}`
- `POST /api/identity/users`
- `PUT /api/identity/users/{userId}`
- `PATCH /api/identity/users/{userId}/activate`
- `PATCH /api/identity/users/{userId}/deactivate`
- `PUT /api/identity/users/{userId}/roles`

Permisos requeridos:

- Listar y consultar usuarios: `identity.users.read`
- Crear usuarios: `identity.users.create`
- Actualizar datos básicos y activar/desactivar: `identity.users.update`
- Reemplazar roles: `identity.users.assign_roles`

Ejemplo de creación:

```json
{
  "firstName": "Maria",
  "lastName": "Gomez",
  "email": "director.tuds@institucion.edu.ar",
  "password": "REEMPLAZAR_CON_PASSWORD_SEGURA",
  "roleIds": [
    "44444444-4444-4444-4444-444444444444"
  ]
}
```

El endpoint de actualización básica sólo modifica `firstName`, `lastName` y `email`; no modifica contraseña ni roles. La asignación de roles se realiza con reemplazo completo:

```json
{
  "roleIds": [
    "44444444-4444-4444-4444-444444444444"
  ]
}
```

Un usuario desactivado no puede iniciar sesión, pero conserva historial, roles y asociaciones `UserCareer`. No existe eliminación física de usuarios.

## Roles de Identidad

Ruta:

```text
/api/identity/roles
```

Endpoint:

- `GET /api/identity/roles`

Permiso requerido:

- `identity.roles.read`

La respuesta incluye roles activos y sus permisos asociados. Los roles son los definidos por seed; no existen roles dinámicos ni edición administrativa de permisos en esta etapa.

## Asociación de Usuarios y Carreras

El backend permite asociar usuarios existentes con carreras existentes mediante una relación explícita muchos-a-muchos.

Tabla configurada:

- `user_careers`

Campos principales:

- `user_id`
- `career_id`
- `assigned_at_utc`

La clave primaria es compuesta por `user_id` y `career_id`. Las relaciones hacia `users` y `careers` usan eliminación restringida: eliminar una asociación no elimina el usuario ni la carrera, y desactivar una carrera no elimina la asociación.

La asignación valida que el usuario exista y esté activo, que cada carrera exista y esté activa, y que no haya carreras duplicadas en el request. Esta relación no está acoplada al rol ni a la idea de `career_director`, pero puede combinarse con el rol `career_director` para probar alcance `results.read_career`.

Ruta base:

```text
/api/identity/users/{userId}/careers
```

Permisos requeridos:

- Lectura: `identity.users.read`
- Escritura: `identity.users.update`

Endpoints:

- `GET /api/identity/users/{userId}/careers`
- `PUT /api/identity/users/{userId}/careers`

Ejemplo de actualización:

```json
{
  "careerIds": [
    "22222222-2222-2222-2222-222222222222",
    "33333333-3333-3333-3333-333333333333"
  ]
}
```

## Documentación Swagger/OpenAPI

Swagger está habilitado para desarrollo y pruebas en el entorno `Development`.

URL local esperada:

```text
/swagger
```

Para probar endpoints protegidos desde Swagger:

1. Ejecutar `POST /api/auth/login`.
2. Copiar el valor `accessToken` de la respuesta.
3. Usar el botón `Authorize` en Swagger.
4. Escribir el token con el formato `Bearer TOKEN_JWT`.

No se deben pegar tokens reales, credenciales ni secretos en documentación, commits, issues o capturas compartidas. Swagger está orientado a validación local y pruebas de desarrollo.

## Catálogo Académico

El backend incluye el núcleo de dominio y persistencia del catálogo académico. Ya existen endpoints protegidos, controladores y DTOs para `Career`, `AcademicCycle`, `Subject`, `Teacher` y `TeacherSubjectAssignment`. Todavía no existe frontend académico.

Entidades académicas implementadas:

- `Career`: carrera, curso o trayecto académico.
- `Subject`: materia perteneciente a una carrera.
- `Teacher`: docente con email opcional.
- `AcademicCycle`: ciclo lectivo anual o semestral.
- `TeacherSubjectAssignment`: asignación de un docente a una materia durante un ciclo lectivo.

Tablas creadas por la migración `AddAcademicCatalog`:

- `careers`: almacena código, nombre, tipo y estado activo de carreras.
- `subjects`: almacena materias por carrera, año y período.
- `teachers`: almacena docentes y email opcional normalizado.
- `academic_cycles`: almacena año, período y fechas de inicio/fin del ciclo.
- `teacher_subject_assignments`: relaciona docente, materia y ciclo lectivo con una función docente.

Las entidades usan `Guid` como identificador, `DateTimeOffset` en UTC para auditoría básica, `DateOnly` para fechas académicas del ciclo lectivo e `IsActive` para desactivación lógica. No se agregan filtros globales todavía.

Crear la migración del catálogo académico:

```bash
dotnet ef migrations add AddAcademicCatalog \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api \
  --output-dir Persistence/Migrations
```

Aplicar migraciones:

```bash
dotnet ef database update \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api
```

No existe seed académico: la migración no inserta carreras, materias, docentes, ciclos ni asignaciones reales.

## Endpoints del Catálogo Académico

Los endpoints académicos disponibles cubren `Career`, `AcademicCycle`, `Subject`, `Teacher` y `TeacherSubjectAssignment`. Todos requieren JWT válido y autorización por permisos.

Permisos requeridos:

- Lectura: `academic.catalog.read`
- Escritura: `academic.catalog.manage`

### Carreras

Ruta base:

```text
/api/academic/careers
```

Endpoints:

- `GET /api/academic/careers?includeInactive=false`
- `GET /api/academic/careers/{id}`
- `POST /api/academic/careers`
- `PUT /api/academic/careers/{id}`
- `PATCH /api/academic/careers/{id}/activate`
- `PATCH /api/academic/careers/{id}/deactivate`

Crear carrera:

```json
{
  "code": "tuds",
  "name": "Tecnicatura Universitaria en Desarrollo de Software",
  "type": "Undergraduate"
}
```

Actualizar carrera:

```json
{
  "name": "Tecnicatura Universitaria en Desarrollo de Software",
  "type": "Undergraduate"
}
```

### Ciclos Lectivos

Ruta base:

```text
/api/academic/academic-cycles
```

Endpoints:

- `GET /api/academic/academic-cycles?includeInactive=false`
- `GET /api/academic/academic-cycles/{id}`
- `POST /api/academic/academic-cycles`
- `PUT /api/academic/academic-cycles/{id}`
- `PATCH /api/academic/academic-cycles/{id}/activate`
- `PATCH /api/academic/academic-cycles/{id}/deactivate`

Crear ciclo lectivo:

```json
{
  "year": 2026,
  "period": "Annual",
  "startDate": "2026-03-01",
  "endDate": "2026-12-15"
}
```

Actualizar ciclo lectivo:

```json
{
  "period": "Annual",
  "startDate": "2026-03-01",
  "endDate": "2026-12-15"
}
```

### Materias

Ruta base:

```text
/api/academic/subjects
```

Endpoints:

- `GET /api/academic/subjects?includeInactive=false&careerId=`
- `GET /api/academic/subjects/{id}`
- `POST /api/academic/subjects`
- `PUT /api/academic/subjects/{id}`
- `PATCH /api/academic/subjects/{id}/activate`
- `PATCH /api/academic/subjects/{id}/deactivate`

Crear materia:

```json
{
  "careerId": "00000000-0000-0000-0000-000000000000",
  "code": "programacion-i",
  "name": "Programación I",
  "year": 1,
  "period": "FirstSemester"
}
```

Actualizar materia:

```json
{
  "name": "Programación I",
  "year": 1,
  "period": "FirstSemester"
}
```

### Docentes

Ruta base:

```text
/api/academic/teachers
```

Endpoints:

- `GET /api/academic/teachers?includeInactive=false`
- `GET /api/academic/teachers/{id}`
- `POST /api/academic/teachers`
- `PUT /api/academic/teachers/{id}`
- `PATCH /api/academic/teachers/{id}/activate`
- `PATCH /api/academic/teachers/{id}/deactivate`

Crear docente:

```json
{
  "firstName": "Juan",
  "lastName": "Pérez",
  "email": "juan.perez@institucion.edu.ar"
}
```

Actualizar docente:

```json
{
  "firstName": "Juan",
  "lastName": "Pérez",
  "email": "juan.perez@institucion.edu.ar"
}
```

El email es opcional. Para quitarlo, enviar `null` o un string vacío.

### Asignaciones Docente-Materia-Ciclo

Ruta base:

```text
/api/academic/teacher-subject-assignments
```

Endpoints:

- `GET /api/academic/teacher-subject-assignments?includeInactive=false&teacherId=&subjectId=&academicCycleId=`
- `GET /api/academic/teacher-subject-assignments/{id}`
- `POST /api/academic/teacher-subject-assignments`
- `PUT /api/academic/teacher-subject-assignments/{id}`
- `PATCH /api/academic/teacher-subject-assignments/{id}/activate`
- `PATCH /api/academic/teacher-subject-assignments/{id}/deactivate`

Crear asignación:

```json
{
  "teacherId": "00000000-0000-0000-0000-000000000000",
  "subjectId": "00000000-0000-0000-0000-000000000000",
  "academicCycleId": "00000000-0000-0000-0000-000000000000",
  "teachingRole": "Titular"
}
```

Actualizar asignación:

```json
{
  "teachingRole": "Adjunto"
}
```

Los endpoints devuelven `400` para errores de validación, `404` si el recurso no existe, `409` ante conflictos de unicidad y `500` para fallos no esperados sin exponer stack traces.

Todavía no existe frontend académico.

Consultar información del DbContext:

```bash
dotnet ef dbcontext info \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api
```

## Encuestas Dinámicas

El backend incluye el núcleo de dominio y persistencia para encuestas dinámicas. Ya existen endpoints protegidos, controladores, DTOs y servicios de aplicación para administrar plantillas de encuestas, sus secciones, preguntas, opciones y filas de matriz. También existe la estructura backend para asignar encuestas publicadas a contextos académicos y crear sesiones temporales con `accessCode` para acceso público. Todavía no existen respuestas públicas, resultados ni reportes de encuestas.

Entidades implementadas:

- `Survey`: plantilla principal de encuesta.
- `SurveySection`: sección ordenada dentro de una encuesta.
- `SurveyQuestion`: pregunta dinámica dentro de una sección.
- `SurveyQuestionOption`: opción manual para preguntas de selección.
- `SurveyMatrixRow`: fila para preguntas de matriz.
- `SurveyAssignment`: asignación de una plantilla publicada a carrera, materia, ciclo académico y asignación docente-materia.
- `SurveySession`: sesión temporal asociada a una asignación de encuesta.

Enumeraciones implementadas:

- `SurveyStatus`: `Draft`, `Published`, `Archived`.
- `SurveyTarget`: `Student`, `Teacher`, `Institutional`.
- `SurveyQuestionType`: `SingleChoice`, `MultipleChoice`, `ShortText`, `LongText`, `RatingScale`, `MatrixSingleChoice`.
- `SurveySessionStatus`: `Created`, `Open`, `Closed`, `Cancelled`, `Expired`.

Tablas creadas por la migración `AddSurveyCore`:

- `surveys`
- `survey_sections`
- `survey_questions`
- `survey_question_options`
- `survey_matrix_rows`

Crear la migración del núcleo de encuestas:

```bash
dotnet ef migrations add AddSurveyCore \
  --project src/AcademicSurveySystem.Infrastructure \
  --startup-project src/AcademicSurveySystem.Api \
  --output-dir Persistence/Migrations
```

La migración no inserta seed de encuestas y no crea respuestas ni reportes.

## Endpoints de Plantillas de Encuestas

Ruta base:

```text
/api/surveys
```

Todos los endpoints requieren JWT válido y autorización por permisos.

Permisos requeridos:

- Lectura: `surveys.templates.read`
- Escritura: `surveys.templates.manage`

Endpoints de encuesta:

- `GET /api/surveys?includeInactive=false&status=&target=`
- `GET /api/surveys/{id}`
- `POST /api/surveys`
- `PUT /api/surveys/{id}`
- `PATCH /api/surveys/{id}/publish`
- `PATCH /api/surveys/{id}/archive`
- `PATCH /api/surveys/{id}/activate`
- `PATCH /api/surveys/{id}/deactivate`

Endpoints de secciones:

- `POST /api/surveys/{surveyId}/sections`
- `PUT /api/surveys/{surveyId}/sections/{sectionId}`
- `PATCH /api/surveys/{surveyId}/sections/{sectionId}/activate`
- `PATCH /api/surveys/{surveyId}/sections/{sectionId}/deactivate`

Endpoints de preguntas:

- `POST /api/surveys/{surveyId}/sections/{sectionId}/questions`
- `PUT /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}`
- `PATCH /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}/activate`
- `PATCH /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}/deactivate`

Endpoints de opciones:

- `POST /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}/options`
- `PATCH /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}/options/{optionId}/activate`
- `PATCH /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}/options/{optionId}/deactivate`

Endpoints de filas de matriz:

- `POST /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}/matrix-rows`
- `PATCH /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}/matrix-rows/{rowId}/activate`
- `PATCH /api/surveys/{surveyId}/sections/{sectionId}/questions/{questionId}/matrix-rows/{rowId}/deactivate`

La publicación valida que la encuesta no esté archivada, tenga al menos una sección activa, que cada sección activa tenga al menos una pregunta activa y que las preguntas de selección o matriz tengan las opciones y filas activas mínimas requeridas.

## Asignaciones de Encuestas

Las asignaciones permiten asociar una plantilla de encuesta publicada y activa a un contexto académico específico compuesto por carrera, materia, ciclo académico y asignación docente-materia-ciclo.

Tabla configurada:

- `survey_assignments`

Relaciones configuradas con eliminación restringida:

- `survey_id` -> `surveys`
- `career_id` -> `careers`
- `subject_id` -> `subjects`
- `academic_cycle_id` -> `academic_cycles`
- `teacher_subject_assignment_id` -> `teacher_subject_assignments`

La combinación `survey_id`, `career_id`, `subject_id`, `academic_cycle_id` y `teacher_subject_assignment_id` es única.

Ruta base:

```text
/api/survey-assignments
```

Todos los endpoints requieren JWT válido y autorización por permisos existentes.

Permisos requeridos:

- Lectura: `surveys.templates.read`
- Escritura: `surveys.templates.manage`

Endpoints:

- `GET /api/survey-assignments?includeInactive=false&surveyId=&careerId=&subjectId=&academicCycleId=&teacherId=`
- `GET /api/survey-assignments/{id}`
- `POST /api/survey-assignments`
- `PATCH /api/survey-assignments/{id}/activate`
- `PATCH /api/survey-assignments/{id}/deactivate`

Ejemplo de creación:

```json
{
  "surveyId": "11111111-1111-1111-1111-111111111111",
  "careerId": "22222222-2222-2222-2222-222222222222",
  "subjectId": "33333333-3333-3333-3333-333333333333",
  "academicCycleId": "44444444-4444-4444-4444-444444444444",
  "teacherSubjectAssignmentId": "55555555-5555-5555-5555-555555555555"
}
```

El frontend permite gestionar las asignaciones desde el contexto académico y abrir la sesión correspondiente.

## Sesiones de Encuesta y QR Temporal

`SurveySession` representa una sesión temporal para responder una encuesta publicada dentro de un contexto académico previamente definido por `SurveyAssignment`.

Cada sesión genera un `accessCode` único y URL-safe. Ese código se usa para construir:

- `publicPath`: ruta pública relativa.
- `publicUrl`: URL pública completa, opcional si el entorno permite construirla.

El frontend genera un QR a partir de la URL pública de la sesión. Usa `publicPath` con el origen público del frontend cuando la API devuelve una ruta relativa.

El acceso público sólo es válido cuando la sesión está `Open`, activa y no vencida. Cerrar, cancelar, desactivar o vencer la sesión invalida el QR.

Tabla configurada:

- `survey_sessions`

Relaciones configuradas con eliminación restringida:

- `survey_assignment_id` -> `survey_assignments`
- `created_by_user_id` -> `users`

Índices configurados:

- único por `access_code`
- por `survey_assignment_id`
- por `created_by_user_id`
- por `status`
- por `expires_at_utc`

Permiso requerido para gestión:

- `surveys.sessions.manage`

Endpoints protegidos:

- `GET /api/survey-sessions?includeInactive=false&status=&surveyAssignmentId=&accessCode=`
- `GET /api/survey-sessions/{id}`
- `POST /api/survey-sessions`
- `PUT /api/survey-sessions/{id}`
- `PATCH /api/survey-sessions/{id}/open`
- `PATCH /api/survey-sessions/{id}/close`
- `PATCH /api/survey-sessions/{id}/cancel`
- `PATCH /api/survey-sessions/{id}/activate`
- `PATCH /api/survey-sessions/{id}/deactivate`

Endpoint público:

- `GET /api/public/survey-sessions/{accessCode}`

Ejemplo de creación:

```json
{
  "surveyAssignmentId": "66666666-6666-6666-6666-666666666666",
  "title": "Evaluación Programación I - Aula 3",
  "location": "Aula 3",
  "expiresAtUtc": "2026-09-07T22:00:00Z"
}
```

Ejemplo de respuesta administrativa:

```json
{
  "id": "77777777-7777-7777-7777-777777777777",
  "surveyAssignmentId": "66666666-6666-6666-6666-666666666666",
  "accessCode": "codigo-url-safe",
  "publicPath": "/api/public/survey-sessions/codigo-url-safe",
  "publicUrl": null,
  "title": "Evaluación Programación I - Aula 3",
  "location": "Aula 3",
  "status": "Created",
  "expiresAtUtc": "2026-09-07T22:00:00Z",
  "isActive": true
}
```

Ejemplo de respuesta pública:

```json
{
  "sessionId": "77777777-7777-7777-7777-777777777777",
  "accessCode": "codigo-url-safe",
  "expiresAtUtc": "2026-09-07T22:00:00Z",
  "surveyId": "11111111-1111-1111-1111-111111111111",
  "surveyTitle": "Encuesta de cursada",
  "surveyDescription": "Encuesta anónima para estudiantes",
  "surveyTarget": "Student",
  "careerName": "Tecnicatura Superior en Desarrollo de Software",
  "subjectName": "Programación I",
  "academicCycleYear": 2026,
  "academicCyclePeriod": "Annual",
  "teacherFullName": "Ada Lovelace",
  "teachingRole": "Titular",
  "sections": []
}
```

## Alcance de resultados por carrera

Los endpoints protegidos de resultados respetan el alcance del usuario autenticado:

- `results.read_all`: permite consultar resultados de todas las carreras.
- `results.read_career`: permite consultar sólo resultados cuyo `SurveyAssignment.CareerId` esté asociado al usuario autenticado en `user_careers`.

La autorización usa el identificador del usuario desde el JWT y valida el acceso antes de consultar el resultado agregado. Si el usuario tiene `results.read_career` pero no tiene asociación con la carrera de la asignación o sesión consultada, la API responde `HTTP 403`.

Este alcance aplica a resultados por `SurveyAssignment`, por `SurveySession` y a la vista previa de reportes. No modifica roles, permisos, JWT, plantillas de encuesta, asignaciones académicas ni lógica de publicación.

## Reportes de Resultados

El backend expone reportes institucionales de resultados a partir de los datos agregados existentes. La capa de reportes compone:

- metadata institucional;
- metadata académica de la asignación;
- versión real de la encuesta (`Survey.VersionNumber`);
- resumen de respuestas/sesiones;
- resultados por pregunta ya calculados por el módulo de resultados.

Endpoints:

- `GET /api/reports/survey-assignments/{surveyAssignmentId}`
- `GET /api/reports/survey-assignments/{surveyAssignmentId}/pdf`

Permisos de preview JSON:

- `results.read_all`, o
- `results.read_career` dentro del alcance de carreras asociado al usuario en `user_careers`.

Permisos de exportación PDF:

- `reports.export`, y además
- `results.read_all`, o
- `results.read_career` dentro del alcance de carreras asociado al usuario en `user_careers`.

`reports.export` por sí solo no permite acceder a resultados ni exportar reportes fuera del scope de carrera. La autorización reutiliza `ResultsAccessService` y se valida antes de construir el reporte.

El preview devuelve `SurveyReportDto` en JSON e incluye institución, encuesta, versión, carrera, materia, docente, rol docente, ciclo lectivo, totales, fechas de primera/última respuesta y preguntas con resultados agregados.

El PDF se genera server-side on-demand con QuestPDF. No se guarda en PostgreSQL, no se guarda en disco y no crea tablas nuevas. El PDF usa formato A4 vertical, encabezado institucional, resumen, gráficos vectoriales simples, respuestas abiertas, comentarios anónimos, footer con fecha UTC y paginación.

La configuración no sensible de institución se lee desde:

```json
{
  "Reports": {
    "InstitutionName": "Universidad Católica de Cuyo",
    "SystemName": "Sistema Web de Gestión de Encuestas Académicas",
    "FacultyName": "Facultad de Ciencias Económicas y Empresariales"
  }
}
```

Las respuestas HTTP de reportes usan `Cache-Control: private, no-store` porque pueden contener información académica sensible. El DTO y el PDF no incluyen estudiantes, identidad de respondentes, emails de respondentes, IP, fingerprint, accessCode, JWT, contraseñas ni hashes.

QuestPDF se configura explícitamente con `LicenseType.Community`. La licencia Community es gratuita sólo para los casos permitidos por QuestPDF, incluyendo individuos, organizaciones sin fines de lucro, proyectos FOSS y organizaciones bajo el umbral de ingresos indicado por la licencia vigente. Si el despliegue no califica, debe adquirirse una licencia comercial antes de usarlo en producción.

## Auditoría de Cambios

El sistema registra eventos administrativos relevantes en la tabla append-only `audit_entries`. No existen endpoints `PUT`, `PATCH` ni `DELETE` para modificar o borrar auditoría.

Eventos auditados:

- Identidad: creación/actualización de usuarios, activación/desactivación, restablecimiento de contraseña, cambios de roles y carreras asociadas.
- Catálogo académico: creación/actualización/activación/desactivación de unidades, carreras, ciclos, materias, docentes, asignaciones docente-materia y matrícula.
- Encuestas: creación, actualización, publicación, archivo, activación/desactivación y creación de nuevas versiones de plantillas.
- Asignaciones y sesiones: creación/activación/desactivación de asignaciones, creación/apertura/cierre/cancelación/activación/desactivación de sesiones.
- Reportes: exportación PDF de informes.

No se auditan respuestas públicas de estudiantes ni contenido sensible como respuestas, comentarios, `OtherText`, contraseñas, hashes, JWT, headers `Authorization`, `accessCode`, payloads QR, IP/fingerprint de estudiantes, cadenas de conexión, secretos, tokens de reset ni claves internas.

Endpoint:

```text
GET /api/audit
```

Permiso requerido:

- `audit.read`

Filtros soportados:

- `fromUtc`
- `toUtc`
- `actorUserId`
- `module`
- `action`
- `entityType`
- `search`
- `page`
- `pageSize`

La consulta devuelve eventos ordenados por `occurredAtUtc` descendente e `id` descendente, con paginación server-side. `audit.read` permite auditoría institucional completa; no aplica alcance por `UserCareer`.

## Ejecutar Frontend

```bash
cd frontend/academic-survey-system-web
npm install
npm run dev
```

## Desplegar en Render Hobby

El Blueprint [render.yaml](render.yaml) crea un Web Service Docker y una base Render Postgres en Ohio, ambos con instancias Free. El [Dockerfile](Dockerfile) compila React y ASP.NET Core y sirve la aplicación, `/api` y `/hubs` en el mismo dominio. El frontend usa ese dominio para los QR. Render asigna la cadena interna de PostgreSQL, genera la clave JWT y comprueba `/api/health`.

### Crear los recursos

1. Subí los cambios del proyecto a la rama que conectarás a Render. En Render, elegí **New → Blueprint**, autorizá el repositorio y seleccioná el archivo `render.yaml`.
2. Revisá que los dos recursos muestren el plan **Free** y aplicá el Blueprint. La URL pública aparecerá en el Web Service. La base empieza vacía y bloquea conexiones externas de forma predeterminada.
3. En la base de Render, agregá temporalmente la IP pública de tu PC como regla `/32` en **Networking → Inbound IP Rules**. Desde **Connect**, obtené la **External Database URL**. Usá solamente una base y una cuenta de demostración para una presentación pública.

### Inicializar una base vacía

Desde la raíz del proyecto, en PowerShell con `dotnet-ef` 8.x instalado, ingresá la URL externa completa de Render. La conexión externa debe incluir `sslmode=require` o `sslmode=verify-full`.

```powershell
$url = Read-Host 'External Database URL de Render' -AsSecureString
$env:ConnectionStrings__DefaultConnection = [System.Net.NetworkCredential]::new('', $url).Password

dotnet ef database update --project backend/src/AcademicSurveySystem.Infrastructure --startup-project backend/src/AcademicSurveySystem.Api
```

Cuando las migraciones terminen correctamente, creá la cuenta de demostración y cargá el catálogo. Usá una contraseña propia para esta instancia.

```powershell
$env:InitialAdmin__FirstName = 'Admin'
$env:InitialAdmin__LastName = 'Demo'
$env:InitialAdmin__Email = Read-Host 'Correo del administrador de demo'
$password = Read-Host 'Contraseña nueva' -AsSecureString
$env:InitialAdmin__Password = [System.Net.NetworkCredential]::new('', $password).Password
dotnet run --project backend/src/AcademicSurveySystem.Api -- --bootstrap-admin
Remove-Item Env:InitialAdmin__Password,Env:InitialAdmin__FirstName,Env:InitialAdmin__LastName,Env:InitialAdmin__Email

dotnet run --project backend/src/AcademicSurveySystem.Api -- --seed-uccuyo-academic-catalog
dotnet run --project backend/src/AcademicSurveySystem.Api -- --seed-uccuyo-subject-plans
Remove-Item Env:ConnectionStrings__DefaultConnection
```

Si ya tenés un respaldo autorizado de una base de demostración, podés restaurarlo en la base nueva en lugar de crear los datos iniciales. Aplicá después las migraciones pendientes. Al terminar, quitá la regla de IP externa. Para futuras versiones con migraciones nuevas, repetí el comando de actualización antes de desplegar la versión que las requiere.

### Verificar la publicación

- Abrí `/api/health` en la URL del Web Service y comprobá que PostgreSQL figure como `Healthy`. Este chequeo verifica la conexión. El inicio de sesión comprueba que el esquema y la cuenta ya estén disponibles.
- Iniciá sesión, recargá una pantalla interna y verificá que abra directamente. Creá o seleccioná un ciclo lectivo para probar el seguimiento académico.
- Abrí una sesión, comprobá que el QR apunte al dominio HTTPS publicado y enviá una respuesta desde el celular. Confirmá el contador en vivo, cerrá la sesión y descargá el PDF del ciclo.
- En el plan gratuito, el Web Service se pone en reposo y Postgres caduca a los 30 días. Conservá un respaldo propio de la base de demostración. [Límites de Render Free](https://render.com/docs/free)

## Manual de las operaciones del MVP

1. **Ajustar permisos de una cuenta.** Ingresar a **Usuarios**, abrir el detalle de la cuenta y editar **Permisos de encuestas**. Se pueden heredar los permisos de los roles o elegir permisos de plantillas, sesiones, resultados e informes para esa cuenta. La consulta de resultados institucionales requiere un rol de Administración o Decana. El alcance por carrera se configura en **Carreras asociadas**. Los cambios se incorporan al JWT del próximo inicio de sesión. Los JWT ya emitidos conservan sus permisos hasta vencer.
2. **Cargar una carrera.** Elegir el tipo en el catálogo académico. El sistema admite Pregrado, Grado, Posgrado, Maestría y Diplomatura, además de Curso y Otro. Los registros clasificados anteriormente como «Grado / pregrado» se conservan y pueden reclasificarse desde su ficha.
3. **Crear o duplicar una encuesta.** En **Encuestas**, se puede iniciar una plantilla nueva o abrir la vista previa de una versión y pulsar **Duplicar encuesta**. La copia tiene su propio historial y queda como borrador con las preguntas, opciones y filas de la original. Tras revisar la copia, publicarla antes de asignarla. El formulario por QR recibe respuestas anónimas.
4. **Asignar y aplicar.** Elegir la plantilla publicada y el contexto de carrera, materia y ciclo lectivo. Al seleccionar varios docentes, el sistema crea una asignación por docente. En **Sesiones**, abrir la sesión de la asignación correspondiente, mostrar el QR y cerrar la sesión al finalizar la toma.
5. **Consultar y exportar.** En **Resultados**, filtrar por encuesta, carrera, materia, docente o ciclo y abrir una asignación. Las preguntas cerradas muestran cantidades, porcentajes y gráficos circulares. En las preguntas de opción múltiple, el tamaño de cada sector representa su proporción de selecciones y la leyenda muestra el porcentaje de personas que eligió esa opción.
6. **Detectar áreas de mejora.** Para una escala cualitativa, usar las etiquetas «Excelente», «Muy bueno», «Bueno», «Regular» e «Insuficiente» como opciones de una pregunta cerrada o de matriz. El indicador combina «Regular» e «Insuficiente» y muestra **Requiere atención** cuando supera el 30 %. En las preguntas de opción múltiple se cuenta una sola vez a quien elige ambas categorías. En las matrices se calcula sobre las filas respondidas. El porcentaje y el indicador aparecen en resultados, en la vista imprimible y en el PDF.
7. **Consultar actividad.** En **Auditoría**, filtrar por módulo y acción. Los resultados del inicio de sesión se registran como `identity.login.succeeded` o `identity.login.failed`. La auditoría del intento no incluye las credenciales ingresadas.

La personalización de permisos requiere aplicar la migración `AddUserPermissionCustomization` con el procedimiento de Entity Framework Core indicado arriba. El endpoint `PUT /api/identity/users/{id}/permissions` recibe `permissionCodes` como lista, o como `null` para volver a heredar los permisos del rol. El endpoint `POST /api/surveys/{id}/duplicate` devuelve la nueva encuesta en estado borrador.

## Diagrama entidad-relación

El esquema resume las relaciones principales de PostgreSQL. Las claves de las entidades usan UUID. Los eventos de auditoría pueden conservar el identificador del actor mediante una referencia lógica.

```mermaid
erDiagram
    USERS {
        uuid id PK
        string_array custom_permission_codes
    }
    SURVEYS {
        uuid id PK
        uuid version_group_id
        int version_number
        uuid based_on_survey_id FK
    }
    USERS ||--o{ USER_ROLES : tiene
    ROLES ||--o{ USER_ROLES : asignado
    ROLES ||--o{ ROLE_PERMISSIONS : define
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : incluye
    USERS ||--o{ USER_CAREERS : consulta
    CAREERS ||--o{ USER_CAREERS : delimita
    ACADEMIC_UNITS ||--o{ CAREERS : organiza
    CAREERS ||--o{ SUBJECTS : contiene
    SUBJECTS ||--o{ SUBJECT_ENROLLMENTS : registra
    ACADEMIC_CYCLES ||--o{ SUBJECT_ENROLLMENTS : periodiza
    SUBJECTS ||--o{ TEACHER_SUBJECT_ASSIGNMENTS : vincula
    TEACHERS ||--o{ TEACHER_SUBJECT_ASSIGNMENTS : dicta
    ACADEMIC_CYCLES ||--o{ TEACHER_SUBJECT_ASSIGNMENTS : periodiza
    USERS ||--o{ SURVEYS : crea
    SURVEYS |o--o{ SURVEYS : origina_version
    SURVEYS ||--o{ SURVEY_SECTIONS : contiene
    SURVEY_SECTIONS ||--o{ SURVEY_QUESTIONS : contiene
    SURVEY_QUESTIONS ||--o{ SURVEY_QUESTION_OPTIONS : ofrece
    SURVEY_QUESTIONS ||--o{ SURVEY_MATRIX_ROWS : contiene
    SURVEYS ||--o{ SURVEY_ASSIGNMENTS : aplica
    TEACHER_SUBJECT_ASSIGNMENTS ||--o{ SURVEY_ASSIGNMENTS : contextualiza
    SURVEY_ASSIGNMENTS ||--o{ SURVEY_SESSIONS : programa
    SURVEYS ||--o{ SURVEY_RESPONSES : recibe
    SURVEY_SESSIONS ||--o{ SURVEY_RESPONSES : recibe
    SURVEY_RESPONSES ||--o{ SURVEY_ANSWERS : contiene
    SURVEY_QUESTIONS ||--o{ SURVEY_ANSWERS : respondida
    SURVEY_ANSWERS ||--o{ SURVEY_ANSWER_OPTIONS : selecciona
    SURVEY_QUESTION_OPTIONS ||--o{ SURVEY_ANSWER_OPTIONS : seleccionada
    SURVEY_ANSWERS ||--o{ SURVEY_MATRIX_ANSWERS : detalla
    SURVEY_MATRIX_ROWS ||--o{ SURVEY_MATRIX_ANSWERS : respondida
    SURVEY_QUESTION_OPTIONS ||--o{ SURVEY_MATRIX_ANSWERS : seleccionada
    USERS |o--o{ AUDIT_ENTRIES : realiza
```

## Diagrama de clases

```mermaid
classDiagram
    SurveyTemplateService ..> Survey : crea, duplica y versiona
    Survey "1" *-- "0..*" SurveySection
    SurveySection "1" *-- "0..*" SurveyQuestion
    SurveyQuestion "1" *-- "0..*" SurveyQuestionOption
    SurveyQuestion "1" *-- "0..*" SurveyMatrixRow
    SurveyAssignment "*" --> "1" Survey
    SurveyAssignment "*" --> "1" TeacherSubjectAssignment
    TeacherSubjectAssignment "*" --> "1" Teacher
    TeacherSubjectAssignment "*" --> "1" Subject
    TeacherSubjectAssignment "*" --> "1" AcademicCycle
    SurveySessionService ..> SurveySession : administra
    SurveySession "*" --> "1" SurveyAssignment
    SurveyResponseService ..> SurveySession : valida
    SurveyResponseService ..> SurveyResponse : registra
    SurveyResponse "*" --> "1" SurveySession
    SurveyResponse "1" *-- "0..*" SurveyAnswer
    SurveyAnswer "1" *-- "0..*" SurveyAnswerOption
    SurveyAnswer "1" *-- "0..*" SurveyMatrixAnswer
    SurveyResultsService ..> SurveyResultsCalculator : agrega
    SurveyResultsCalculator ..> SurveyQuestionResultsDto : calcula
    SurveyQuestionResultsDto --> SurveyImprovementIndicatorDto
    QuestPdfReportGenerator ..> SurveyQuestionResultsDto : presenta
    UserManagementService ..> User : ajusta permisos
    AuthenticationService ..> EfAuthenticationUserStore : carga identidad
    EfAuthenticationUserStore ..> User : resuelve permisos
    AuditWriter ..> AuditEntry : registra
```
