using AcademicSurveySystem.Application.Common.Results;
using AcademicSurveySystem.Application.Surveys.Reports;
using AcademicSurveySystem.Application.Surveys.Results;
using AcademicSurveySystem.Domain.Surveys.Enums;
using AcademicSurveySystem.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace AcademicSurveySystem.Infrastructure.Reports;

public sealed class CareerEvaluationReportService(
    ApplicationDbContext dbContext,
    ISurveyResultsService resultsService,
    IOptions<ReportOptions> reportOptions,
    IOptions<ResultsPrivacyOptions> privacyOptions) : ICareerEvaluationReportService
{
    private const int RankingLimit = 5;
    private static readonly IReadOnlyDictionary<string, int> QualitativeScores =
        new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
        {
            ["Insuficiente"] = 0,
            ["Regular"] = 25,
            ["Bueno"] = 50,
            ["Buena"] = 50,
            ["Muy bueno"] = 75,
            ["Muy buena"] = 75,
            ["Excelente"] = 100
        };

    private static readonly HashSet<string> UnscoredOptions = new(StringComparer.OrdinalIgnoreCase)
    {
        "No aplica", "No corresponde", "N/A"
    };

    public async Task<ApplicationResult<CareerEvaluationReportDto>> BuildAsync(
        Guid careerId,
        Guid academicCycleId,
        ResultsAccessScope accessScope,
        CancellationToken cancellationToken)
    {
        if (accessScope.Type != ResultsAccessScopeType.All &&
            (accessScope.Type != ResultsAccessScopeType.Career || !accessScope.CareerIds.Contains(careerId)))
        {
            return ApplicationResult<CareerEvaluationReportDto>.Validation([
                new ApplicationError("Results.Forbidden", "Results access is not allowed.")
            ]);
        }

        var career = await dbContext.Careers.AsNoTracking()
            .Where(career => career.Id == careerId)
            .Select(career => new { career.Name, Faculty = career.AcademicUnit.Name })
            .SingleOrDefaultAsync(cancellationToken);
        var cycle = await dbContext.AcademicCycles.AsNoTracking()
            .Where(cycle => cycle.Id == academicCycleId)
            .Select(cycle => new { cycle.Year, cycle.Period })
            .SingleOrDefaultAsync(cancellationToken);

        if (career is null || cycle is null)
        {
            return ApplicationResult<CareerEvaluationReportDto>.NotFound("Career or academic cycle was not found.");
        }

        var studentSurveyIds = await dbContext.SurveyAssignments.AsNoTracking()
            .Where(assignment => assignment.CareerId == careerId && assignment.AcademicCycleId == academicCycleId
                && assignment.Survey.Target == SurveyTarget.Student)
            .Select(assignment => assignment.SurveyId)
            .Distinct()
            .ToListAsync(cancellationToken);

        var minimum = privacyOptions.Value.MinimumResponsesForDetailedResults;
        List<ScoredAssignment> scored = [];
        if (studentSurveyIds.Count > 0)
        {
            var assignments = await resultsService.GetSurveyAssignmentResultsAsync(
                accessScope,
                new SurveyAssignmentResultsFilter(null, careerId, null, academicCycleId, null),
                cancellationToken);

            if (!assignments.Succeeded || assignments.Value is null)
            {
                return new ApplicationResult<CareerEvaluationReportDto>(assignments.Status, null, assignments.Errors);
            }

            var studentIds = studentSurveyIds.ToHashSet();
            foreach (var assignment in assignments.Value.Where(item =>
                item.TotalResponses >= minimum && studentIds.Contains(item.SurveyId)))
            {
                cancellationToken.ThrowIfCancellationRequested();
                var questions = await resultsService.GetSurveyAssignmentQuestionResultsAsync(
                    assignment.SurveyAssignmentId, cancellationToken);

                if (!questions.Succeeded || questions.Value is null)
                {
                    if (questions.Status == ApplicationResultStatus.NotFound ||
                        questions.Errors.Any(error => error.Code == "Results.PrivacyThresholdNotReached"))
                    {
                        continue;
                    }

                    return new ApplicationResult<CareerEvaluationReportDto>(questions.Status, null, questions.Errors);
                }

                var score = ScoreAssignment(questions.Value, minimum);
                if (score.Count > 0)
                {
                    scored.Add(new ScoredAssignment(assignment, score));
                }
            }
        }

        var subjects = BuildRanking(scored, item => item.SubjectId, item => item.SubjectName);
        var teachers = BuildRanking(scored, item => item.TeacherId, item => item.TeacherFullName);
        var topSize = Math.Min(RankingLimit, (subjects.Length + 1) / 2);
        var bestSubjects = subjects.Take(topSize).ToArray();
        var lowestSubjects = subjects.Skip(topSize)
            .OrderBy(item => item.Score)
            .ThenByDescending(item => item.EvaluationCount)
            .ThenBy(item => item.Name, StringComparer.OrdinalIgnoreCase)
            .Take(RankingLimit)
            .ToArray();

        var period = cycle.Period.ToString() switch
        {
            "Annual" => "Anual",
            "FirstSemester" => "Primer semestre",
            "SecondSemester" => "Segundo semestre",
            var other => other
        };

        return ApplicationResult<CareerEvaluationReportDto>.Success(new CareerEvaluationReportDto(
            new ReportInstitutionDto(reportOptions.Value.InstitutionName, reportOptions.Value.SystemName, career.Faculty),
            career.Name, $"{cycle.Year} · {period}", minimum, scored.Count,
            bestSubjects, lowestSubjects, teachers.Take(RankingLimit).ToArray()));
    }

    internal static (decimal Total, long Count) ScoreAssignment(
        IReadOnlyCollection<SurveyQuestionResultsDto> questions,
        int minimum)
    {
        decimal total = 0;
        long count = 0;

        foreach (var question in questions.Where(question => question.ResponseCount >= minimum))
        {
            var score = question switch
            {
                { Type: nameof(SurveyQuestionType.RatingScale), Rating: { } rating } => ScoreRating(rating, minimum),
                { Type: nameof(SurveyQuestionType.SingleChoice), Choice: { } choice } => ScoreOptions(choice.Options, minimum),
                { Type: nameof(SurveyQuestionType.MatrixSingleChoice), Matrix: { } matrix } => ScoreMatrix(matrix, minimum),
                _ => (0m, 0L)
            };
            total += score.Item1;
            count += score.Item2;
        }

        return (total, count);
    }

    private static (decimal, long) ScoreRating(SurveyRatingResultsDto rating, int minimum)
    {
        if (rating.ConfiguredMinimum is not int lower || rating.ConfiguredMaximum is not int upper || upper <= lower)
        {
            return (0, 0);
        }

        var values = rating.Distribution.Where(item => item.Value >= lower && item.Value <= upper).ToArray();
        long count = values.Sum(item => (long)item.Count);
        if (count < minimum) return (0, 0);

        var total = values.Sum(item => 100m * ((decimal)item.Value - lower) * item.Count / ((decimal)upper - lower));
        return (total, count);
    }

    private static (decimal, long) ScoreOptions(IReadOnlyCollection<SurveyOptionDistributionDto> options, int minimum)
    {
        long count = 0;
        long total = 0;
        var supportedScores = new HashSet<int>();

        foreach (var option in options)
        {
            var label = option.Text.Trim();
            if (UnscoredOptions.Contains(label)) continue;
            if (!QualitativeScores.TryGetValue(label, out var score)) return (0, 0);

            supportedScores.Add(score);
            count += option.Count;
            total += (long)score * option.Count;
        }

        return count >= minimum && supportedScores.Count >= 2 ? (total, count) : (0, 0);
    }

    private static (decimal, long) ScoreMatrix(SurveyMatrixResultsDto matrix, int minimum)
    {
        decimal total = 0;
        long count = 0;

        foreach (var row in matrix.Rows)
        {
            var (rowTotal, rowCount) = ScoreOptions(row.Options, minimum);
            total += rowTotal;
            count += rowCount;
        }

        return (total, count);
    }

    private static CareerEvaluationRankDto[] BuildRanking(
        IEnumerable<ScoredAssignment> assignments,
        Func<SurveyAssignmentResultListItemDto, Guid> id,
        Func<SurveyAssignmentResultListItemDto, string> name) =>
        assignments.GroupBy(item => id(item.Assignment))
            .Select(group =>
            {
                var count = group.Sum(item => item.Score.Count);
                var score = Math.Round(group.Sum(item => item.Score.Total) / count, 2);
                return new CareerEvaluationRankDto(name(group.First().Assignment), score, count, group.Count());
            })
            .OrderByDescending(entry => entry.Score)
            .ThenByDescending(entry => entry.EvaluationCount)
            .ThenBy(entry => entry.Name, StringComparer.OrdinalIgnoreCase)
            .ToArray();

    private sealed record ScoredAssignment(
        SurveyAssignmentResultListItemDto Assignment,
        (decimal Total, long Count) Score);
}
