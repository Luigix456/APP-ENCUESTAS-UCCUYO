
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using AcademicSurveySystem.Domain.Academic.Entities;
using AcademicSurveySystem.Domain.Academic.Enums;
using AcademicSurveySystem.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AcademicSurveySystem.Infrastructure.Academic.Seeding;

public sealed class UccuyoSubjectSeeder(ApplicationDbContext dbContext)
{
    private const string ResourceName = "AcademicSurveySystem.UccuyoSubjectPlans.json";
    private const string CodePrefix = "uccuyo-plan-";

    public async Task<(int Careers, int Created, int Existing)> SeedAsync(
        CancellationToken cancellationToken = default)
    {
        using var stream = typeof(UccuyoSubjectSeeder).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException("No se encontró el catálogo de materias integrado.");
        var plans = await JsonSerializer.DeserializeAsync<Plan[]>(
            stream,
            new JsonSerializerOptions(JsonSerializerDefaults.Web),
            cancellationToken) ?? throw new InvalidOperationException("El catálogo de materias está vacío.");

        var careerCodes = plans.Select(plan => plan.CareerCode).ToArray();
        var careers = await dbContext.Careers
            .Where(career => careerCodes.Contains(career.Code))
            .ToDictionaryAsync(career => career.Code, cancellationToken);
        var missing = careerCodes.Except(careers.Keys, StringComparer.Ordinal).ToArray();
        if (missing.Length != 0)
        {
            throw new InvalidOperationException(
                $"Faltan carreras del catálogo UCCuyo: {string.Join(", ", missing)}. Ejecutá primero --seed-uccuyo-academic-catalog.");
        }

        var careerIds = careers.Values.Select(career => career.Id).ToArray();
        var currentSubjects = (await dbContext.Subjects
            .Where(subject => careerIds.Contains(subject.CareerId))
            .AsNoTracking()
            .ToArrayAsync(cancellationToken)).ToLookup(subject => subject.CareerId);

        var now = DateTimeOffset.UtcNow;
        var additions = new List<Subject>();
        var existing = 0;
        foreach (var plan in plans)
        {
            var career = careers[plan.CareerCode];
            var current = currentSubjects[career.Id];
            var usedCodes = current.Select(subject => subject.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var manualCounts = current
                .Where(subject => !subject.Code.StartsWith(CodePrefix, StringComparison.OrdinalIgnoreCase))
                .GroupBy(subject => Identity(subject.Name, subject.Year, subject.Period))
                .ToDictionary(group => group.Key, group => group.Count(), StringComparer.Ordinal);

            foreach (var group in plan.Subjects.GroupBy(subject =>
                Identity(subject.Name, subject.Year, Enum.Parse<SubjectPeriod>(subject.Period))))
            {
                var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(group.Key)))[..20]
                    .ToLowerInvariant();
                var index = 0;
                foreach (var subject in group)
                {
                    var code = $"{CodePrefix}{hash}-{++index}";
                    if (usedCodes.Contains(code))
                    {
                        existing++;
                        continue;
                    }

                    if (manualCounts.TryGetValue(group.Key, out var count) && count > 0)
                    {
                        manualCounts[group.Key] = count - 1;
                        existing++;
                        continue;
                    }

                    additions.Add(new Subject(
                        Guid.NewGuid(), career.Id, code, subject.Name, subject.Year,
                        Enum.Parse<SubjectPeriod>(subject.Period), now));
                }
            }
        }

        // SaveChanges commits this batch atomically. The unique subject code also guards concurrent runs.
        dbContext.Subjects.AddRange(additions);
        await dbContext.SaveChangesAsync(cancellationToken);
        return (plans.Length, additions.Count, existing);
    }

    private static string Identity(string name, int year, SubjectPeriod period)
    {
        var normalized = new string(name.Normalize(NormalizationForm.FormD)
            .Where(character => char.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark)
            .Select(character => char.IsLetterOrDigit(character) ? char.ToLowerInvariant(character) : ' ')
            .ToArray());
        var words = normalized.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return $"{year}:{period}:{string.Join(' ', words)}";
    }

    private sealed record Plan(string CareerCode, string Source, CurriculumSubject[] Subjects);
    private sealed record CurriculumSubject(string Name, int Year, string Period, int Page, string Kind);
}
