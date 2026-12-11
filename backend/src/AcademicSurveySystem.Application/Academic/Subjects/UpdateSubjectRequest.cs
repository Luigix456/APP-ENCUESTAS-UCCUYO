using AcademicSurveySystem.Application.Common.Results;
using AcademicSurveySystem.Domain.Academic.Enums;

namespace AcademicSurveySystem.Application.Academic.Subjects;

/// <summary>
/// Datos para actualizar una materia.
/// </summary>
/// <param name="Name">Nombre visible de la materia.</param>
/// <param name="Year">Año académico al que pertenece.</param>
/// <param name="Period">Período académico de dictado.</param>
public sealed record UpdateSubjectRequest(
    string? Name,
    int? Year,
    string? Period)
{
    public IReadOnlyCollection<ApplicationError> Validate()
    {
        var errors = new List<ApplicationError>();

        if (string.IsNullOrWhiteSpace(Name))
        {
            errors.Add(new ApplicationError("Subject.NameRequired", "Name is required."));
        }

        if (Year is null)
        {
            errors.Add(new ApplicationError("Subject.YearRequired", "Year is required."));
        }
        else if (Year is < 0 or > 10)
        {
            errors.Add(new ApplicationError("Subject.YearInvalid", "Year must be zero (unspecified) or between 1 and 10."));
        }

        if (string.IsNullOrWhiteSpace(Period))
        {
            errors.Add(new ApplicationError("Subject.PeriodRequired", "Period is required."));
        }
        else if (!Enum.TryParse<SubjectPeriod>(Period.Trim(), ignoreCase: true, out _))
        {
            errors.Add(new ApplicationError("Subject.PeriodInvalid", "Period is invalid."));
        }

        return errors;
    }
}
