using AcademicSurveySystem.Domain.Academic.Entities;
using AcademicSurveySystem.Domain.Academic.Enums;
using AcademicSurveySystem.Infrastructure.Academic.Seeding;
using AcademicSurveySystem.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AcademicSurveySystem.UnitTests.Academic;

public sealed class UccuyoSubjectSeederTests
{
    [Fact]
    public async Task SeedAsync_AssignsPlansByCareerAndCanBeRunAgain()
    {
        await using var context = CreateContext();
        await new UccuyoAcademicCatalogSeeder(context).SeedAsync();

        var software = await context.Careers.SingleAsync(career => career.Code == "tuds");
        var manual = new Subject(
            Guid.NewGuid(), software.Id, "manual-matematica", "Matemática Aplicada",
            2, SubjectPeriod.Semester, DateTimeOffset.UtcNow);
        manual.Deactivate(DateTimeOffset.UtcNow);
        context.Subjects.Add(manual);
        await context.SaveChangesAsync();

        var seeder = new UccuyoSubjectSeeder(context);
        var first = await seeder.SeedAsync();
        var second = await seeder.SeedAsync();

        Assert.Equal((60, 1800, 1), first);
        Assert.Equal((60, 0, 1801), second);
        Assert.Equal(1801, await context.Subjects.CountAsync());
        Assert.False((await context.Subjects.SingleAsync(subject => subject.Id == manual.Id)).IsActive);
        Assert.Equal(35, await context.Subjects.CountAsync(subject => subject.Career.Code == "isf-prof-educacion-primaria-sm"));
        Assert.Equal(37, await context.Subjects.CountAsync(subject => subject.Career.Code == "isf-prof-educacion-primaria-sb"));
        Assert.True(await context.Subjects.AnyAsync(subject => subject.Year == 0));
        Assert.True(await context.Subjects.AnyAsync(subject => subject.Period == SubjectPeriod.Unspecified));
    }

    [Fact]
    public async Task SeedAsync_LeavesSubjectsEmptyWhenCareersAreMissing()
    {
        await using var context = CreateContext();

        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => new UccuyoSubjectSeeder(context).SeedAsync());

        Assert.Contains("--seed-uccuyo-academic-catalog", error.Message);
        Assert.Empty(await context.Subjects.ToArrayAsync());
    }

    private static ApplicationDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new ApplicationDbContext(options);
    }
}
