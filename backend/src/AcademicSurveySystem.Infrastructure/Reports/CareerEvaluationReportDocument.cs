using System.Globalization;
using AcademicSurveySystem.Application.Surveys.Reports;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace AcademicSurveySystem.Infrastructure.Reports;

internal sealed class CareerEvaluationReportDocument(CareerEvaluationReportDto report) : IDocument
{
    private const string Green = "#245B46";
    private const string Dark = "#1F2B26";
    private const string Muted = "#575F59";
    private const string Line = "#DFE6E0";
    private static readonly CultureInfo Culture = CultureInfo.GetCultureInfo("es-AR");

    public void Compose(IDocumentContainer container)
    {
        container.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(34);
            page.DefaultTextStyle(text => text.FontSize(9).FontColor(Dark));

            page.Header().BorderBottom(1).BorderColor(Line).PaddingBottom(9).Column(header =>
            {
                header.Item().Text(report.Institution.InstitutionName).FontSize(12).Bold().FontColor(Green);
                header.Item().Text(report.Institution.SystemName).FontColor(Muted);
            });

            page.Content().PaddingVertical(14).Column(content =>
            {
                content.Spacing(13);
                content.Item().Column(title =>
                {
                    title.Spacing(4);
                    title.Item().Text("Resumen de valoraciones").FontSize(22).Bold().FontColor(Green);
                    title.Item().Text(report.CareerName).FontSize(14).SemiBold();
                    title.Item().Text($"{report.Institution.FacultyName} · {report.AcademicCycleLabel}").FontColor(Muted);
                    title.Item().Text($"Asignaciones incluidas: {report.IncludedAssignments}").FontColor(Muted);
                });

                content.Item().Element(box => ComposeRanking(box, "Materias mejor valoradas", report.BestSubjects,
                    "El ciclo no tiene materias con suficientes valoraciones comparables."));
                content.Item().Element(box => ComposeRanking(box, "Materias con menor valoración", report.LowestSubjects,
                    "El ciclo no tiene suficientes materias para mostrar un grupo separado."));
                content.Item().Element(box => ComposeRanking(box, "Docentes con mejores resultados", report.BestTeachers,
                    "El ciclo no tiene docentes con suficientes valoraciones comparables."));

                content.Item().Background("#F3F6F2").Padding(10).Column(method =>
                {
                    method.Spacing(4);
                    method.Item().Text("Cómo se calcula").SemiBold().FontColor(Green);
                    method.Item().Text($"Puntaje de 0 a 100 en encuestas a estudiantes del ciclo. Cada valoración válida pesa lo mismo. Se exige un mínimo de {report.MinimumResponsesRequired} por asignación y por pregunta o fila incluida.")
                        .FontColor(Muted);
                    method.Item().Text("En las escalas numéricas, el mínimo vale 0 y el máximo 100. Las opciones reconocidas valen 0, 25, 50, 75 y 100 para Insuficiente, Regular, Bueno/a, Muy bueno/a y Excelente. Se excluyen textos libres, opciones «No aplica» y preguntas con alternativas ajenas a esa escala.")
                        .FontColor(Muted);
                    method.Item().Text("Cada tabla muestra hasta cinco filas. Los grupos de materias son distintos. En los empates, se ordena primero por cantidad de valoraciones y luego por nombre. Las valoraciones corresponden a las encuestas asociadas al docente.")
                        .FontColor(Muted);
                });
            });

            page.Footer().AlignRight().Text(text =>
            {
                text.Span("Página ");
                text.CurrentPageNumber();
                text.Span(" de ");
                text.TotalPages();
            });
        });
    }

    private static void ComposeRanking(
        IContainer container,
        string title,
        IReadOnlyList<CareerEvaluationRankDto> ranks,
        string emptyMessage)
    {
        container.EnsureSpace(65).Column(column =>
        {
            column.Spacing(5);
            column.Item().Text(title).FontSize(12).SemiBold().FontColor(Green);
            if (ranks.Count == 0)
            {
                column.Item().Text(emptyMessage).FontColor(Muted);
                return;
            }

            column.Item().Table(table =>
            {
                table.ColumnsDefinition(columns =>
                {
                    columns.RelativeColumn();
                    columns.ConstantColumn(65);
                    columns.ConstantColumn(73);
                    columns.ConstantColumn(65);
                });

                table.Header(header =>
                {
                    header.Cell().Element(HeaderCell).Text("Nombre").SemiBold();
                    header.Cell().Element(HeaderCell).AlignRight().Text("Puntaje / 100").SemiBold();
                    header.Cell().Element(HeaderCell).AlignRight().Text("Valoraciones").SemiBold();
                    header.Cell().Element(HeaderCell).AlignRight().Text("Encuestas").SemiBold();
                });

                foreach (var row in ranks)
                {
                    table.Cell().Element(BodyCell).Text(row.Name);
                    table.Cell().Element(BodyCell).AlignRight().Text(row.Score.ToString("0.##", Culture));
                    table.Cell().Element(BodyCell).AlignRight().Text(row.EvaluationCount.ToString("N0", Culture));
                    table.Cell().Element(BodyCell).AlignRight().Text(row.AssignmentCount.ToString("N0", Culture));
                }
            });
        });
    }

    private static IContainer HeaderCell(IContainer cell) => cell.Background("#EAF2ED").Padding(5);

    private static IContainer BodyCell(IContainer cell) =>
        cell.BorderBottom(0.6f).BorderColor(Line).Padding(5);
}
