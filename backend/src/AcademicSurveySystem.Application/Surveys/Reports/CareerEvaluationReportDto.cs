using AcademicSurveySystem.Application.Common.Results;
using AcademicSurveySystem.Application.Surveys.Results;

namespace AcademicSurveySystem.Application.Surveys.Reports;

public sealed record CareerEvaluationReportDto(
    ReportInstitutionDto Institution,
    string CareerName,
    string AcademicCycleLabel,
    int MinimumResponsesRequired,
    int IncludedAssignments,
    IReadOnlyList<CareerEvaluationRankDto> BestSubjects,
    IReadOnlyList<CareerEvaluationRankDto> LowestSubjects,
    IReadOnlyList<CareerEvaluationRankDto> BestTeachers);

public sealed record CareerEvaluationRankDto(
    string Name,
    decimal Score,
    long EvaluationCount,
    int AssignmentCount);

public interface ICareerEvaluationReportService
{
    Task<ApplicationResult<CareerEvaluationReportDto>> BuildAsync(
        Guid careerId,
        Guid academicCycleId,
        ResultsAccessScope accessScope,
        CancellationToken cancellationToken);
}
