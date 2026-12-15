using AcademicSurveySystem.Infrastructure;
using AcademicSurveySystem.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace AcademicSurveySystem.UnitTests;

public sealed class InfrastructureConfigurationTests
{
    public static TheoryData<string?> InvalidConnectionStrings => new()
    {
        null,
        string.Empty,
        "   "
    };

    [Theory]
    [MemberData(nameof(InvalidConnectionStrings))]
    public void AddInfrastructure_ThrowsClearException_WhenDefaultConnectionIsInvalid(
        string? connectionString)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = connectionString
            })
            .Build();

        var services = new ServiceCollection();

        void Act() => services.AddInfrastructure(configuration);

        var exception = Assert.Throws<InvalidOperationException>((Action)Act);

        Assert.Contains("DefaultConnection", exception.Message);
    }

    [Fact]
    public void AddInfrastructure_UsesRenderPostgresUrl()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] =
                    "postgresql://demo:local%3Bp%40ss@db.example.test:5433/encuestas?sslmode=require"
            })
            .Build();

        var services = new ServiceCollection();
        services.AddInfrastructure(configuration, requireJwtOptions: false);

        using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(context.Database.GetConnectionString());

        Assert.Equal("db.example.test", connection.Host);
        Assert.Equal(5433, connection.Port);
        Assert.Equal("encuestas", connection.Database);
        Assert.Equal("demo", connection.Username);
        Assert.Equal("local;p@ss", connection.Password);
        Assert.Equal(SslMode.Require, connection.SslMode);
    }

    [Fact]
    public void AddInfrastructure_RejectsUnsupportedUrlWithoutDisclosingCredentials()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] =
                    "postgresql://demo:sample-secret@db.example.test/encuestas?sslmode=unknown"
            })
            .Build();

        var services = new ServiceCollection();
        var exception = Assert.Throws<InvalidOperationException>(() =>
            services.AddInfrastructure(configuration, requireJwtOptions: false));

        Assert.Contains("DefaultConnection", exception.Message);
        Assert.DoesNotContain("sample-secret", exception.Message);
    }
}
