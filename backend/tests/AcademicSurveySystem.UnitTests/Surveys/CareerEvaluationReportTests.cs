using AcademicSurveySystem.Application.Surveys.Reports;
using AcademicSurveySystem.Application.Surveys.Results;
using AcademicSurveySystem.Infrastructure.Reports;

namespace AcademicSurveySystem.UnitTests.Surveys;

public sealed class CareerEvaluationReportTests
{
    [Fact]
    public void ScoresNumericAndQualitativeValuesOnSameScale()
    {
        var rating = new SurveyRatingResultsDto(5, 4, 2, 5,
            [new(5, 3, 60), new(2, 2, 40)], 1, 5);
        var result = CareerEvaluationReportService.ScoreAssignment(
            [Question("RatingScale", rating: rating), Question("SingleChoice", choice: Choices(5, 0))],
            minimum: 5);

        Assert.Equal((850m, 10L), result);
    }

    [Fact]
    public void ExcludesSmallSamplesUnscoredOptionsAndUnrelatedChoices()
    {
        var validOptions = Choices(3, 2).Options;
        var rows = new SurveyMatrixResultsDto(
        [
            new(Guid.NewGuid(), "Con suficientes respuestas", 5, validOptions),
            new(Guid.NewGuid(), "Con pocas respuestas", 4, Choices(4, 0).Options)
        ]);
        var unrelated = new SurveyChoiceResultsDto(
            [new(Guid.NewGuid(), "Presencial", "p", 5, 100), new(Guid.NewGuid(), "Virtual", "v", 0, 0)]);
        var exempted = new SurveyChoiceResultsDto(
            [..Choices(0, 4).Options, new(Guid.NewGuid(), "No aplica", "na", 1, 20)]);

        var result = CareerEvaluationReportService.ScoreAssignment(
        [
            Question("MatrixSingleChoice", matrix: rows),
            Question("SingleChoice", choice: unrelated),
            Question("SingleChoice", choice: exempted),
            Question("MultipleChoice", choice: Choices(5, 0)),
            Question("SingleChoice", choice: Choices(5, 0), responseCount: 4)
        ], minimum: 5);
        Assert.Equal((300m, 5L), result);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task CreatesCareerEvaluationPdfWithAndWithoutRankings(bool populated)
    {
        var report = new CareerEvaluationReportDto(
            new ReportInstitutionDto("Universidad Católica de Cuyo", "Sistema de Encuestas", "Ciencias Sociales"),
            "Abogacía", "2026 · Anual", 5, populated ? 2 : 0,
            populated ? [new CareerEvaluationRankDto("Derecho Civil", 92.5m, 12, 1)] : [],
            populated ? [new CareerEvaluationRankDto("Derecho Público", 60, 8, 1)] : [],
            populated ? [new CareerEvaluationRankDto("Ana Núñez", 92.5m, 12, 1)] : []);

        var result = await new QuestPdfReportGenerator().GenerateCareerEvaluationReportAsync(report, CancellationToken.None);

        Assert.True(result.Succeeded, string.Join(", ", result.Errors.Select(error => error.Message)));
        Assert.NotNull(result.Value);
        Assert.Equal("application/pdf", result.Value.ContentType);
        Assert.StartsWith("Resumen_Abogacía_", result.Value.FileName);
        Assert.True(result.Value.Content.AsSpan().StartsWith("%PDF-"u8));
    }

    private static SurveyChoiceResultsDto Choices(int excellent, int insufficient) =>
        new([new(Guid.NewGuid(), "Excelente", "excellent", excellent, 0),
            new(Guid.NewGuid(), "Insuficiente", "insufficient", insufficient, 0)]);

    private static SurveyQuestionResultsDto Question(
        string type,
        SurveyChoiceResultsDto? choice = null,
        SurveyRatingResultsDto? rating = null,
        SurveyMatrixResultsDto? matrix = null,
        int responseCount = 5) =>
        new(Guid.NewGuid(), "Evaluación", type, 1, responseCount, choice, null, rating, matrix, []);
}
