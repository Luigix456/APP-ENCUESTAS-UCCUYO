using System.IdentityModel.Tokens.Jwt;
using System.Reflection;
using System.Text;
using System.Text.Json;
using AcademicSurveySystem.Api.Authorization;
using AcademicSurveySystem.Api.Hubs;
using AcademicSurveySystem.Api.Maintenance;
using AcademicSurveySystem.Api.OpenApi;
using AcademicSurveySystem.Application.Audit;
using AcademicSurveySystem.Application.Identity.AdminPasswordReset;
using AcademicSurveySystem.Application.Identity.InitialAdministrator;
using AcademicSurveySystem.Application.Surveys.Responses;
using AcademicSurveySystem.Infrastructure;
using AcademicSurveySystem.Infrastructure.Academic.Seeding;
using AcademicSurveySystem.Infrastructure.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var maintenanceCommandLine = MaintenanceCommandLine.Parse(args);
var bootstrapAdmin = maintenanceCommandLine.BootstrapAdmin;
var resetAdminPassword = maintenanceCommandLine.ResetAdminPassword;
var resetUserPassword = maintenanceCommandLine.ResetUserPassword;
var seedUccuyoAcademicCatalog = maintenanceCommandLine.SeedUccuyoAcademicCatalog;
var maintenanceCommand = maintenanceCommandLine.IsMaintenanceCommand;

if (maintenanceCommandLine.HasConflictingCommands)
{
    Console.WriteLine("Use only one maintenance command at a time.");
    return 1;
}

var builder = WebApplication.CreateBuilder(args);

builder.Logging.ClearProviders();
builder.Logging.AddConsole();
builder.Logging.AddDebug();

builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Sistema Web de Gestión de Encuestas Académicas API",
        Version = "v1",
        Description = "API para autenticación, catálogo académico, plantillas de encuestas, asignaciones académicas y sesiones temporales de encuestas."
    });

    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.ApiKey,
        Scheme = "Bearer",
        BearerFormat = "JWT",
        Description = "Escriba el token JWT con el formato: Bearer TOKEN_JWT"
    });

    options.OperationFilter<AuthorizeOperationFilter>();
    options.DocumentFilter<HealthCheckDocumentFilter>();
    options.TagActionsBy(apiDescription =>
    {
        var path = apiDescription.RelativePath ?? string.Empty;

        if (path.StartsWith("api/auth", StringComparison.OrdinalIgnoreCase))
        {
            return ["Auth"];
        }

        if (path.StartsWith("api/identity", StringComparison.OrdinalIgnoreCase))
        {
            return ["Identity"];
        }

        if (path.StartsWith("api/academic", StringComparison.OrdinalIgnoreCase))
        {
            return ["Academic Catalog"];
        }

        if (path.StartsWith("api/survey-assignments", StringComparison.OrdinalIgnoreCase))
        {
            return ["Survey Assignments"];
        }

        if (path.StartsWith("api/survey-sessions", StringComparison.OrdinalIgnoreCase))
        {
            return ["Survey Sessions"];
        }

        if (path.StartsWith("api/public/survey-sessions", StringComparison.OrdinalIgnoreCase))
        {
            return ["Public Survey Sessions"];
        }

        if (path.StartsWith("api/results", StringComparison.OrdinalIgnoreCase))
        {
            return ["Results"];
        }

        if (path.StartsWith("api/audit", StringComparison.OrdinalIgnoreCase))
        {
            return ["Audit"];
        }

        if (path.StartsWith("api/surveys", StringComparison.OrdinalIgnoreCase))
        {
            return ["Survey Templates"];
        }

        if (path.StartsWith("api/health", StringComparison.OrdinalIgnoreCase))
        {
            return ["Health"];
        }

        return [apiDescription.ActionDescriptor.RouteValues["controller"] ?? "General"];
    });

    IncludeXmlCommentsIfPresent(options, Assembly.GetExecutingAssembly().GetName().Name);
    IncludeXmlCommentsIfPresent(options, "AcademicSurveySystem.Application");
});
builder.Services.AddInfrastructure(builder.Configuration, requireJwtOptions: !maintenanceCommand);

if (!maintenanceCommand)
{
    JwtSecurityTokenHandler.DefaultMapInboundClaims = false;

    builder.Services
        .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
        .AddJwtBearer(options =>
        {
            var jwtOptions = GetJwtOptions(builder.Configuration);

            options.MapInboundClaims = false;
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = jwtOptions.Issuer,
                ValidateAudience = true,
                ValidAudience = jwtOptions.Audience,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(
                    Encoding.UTF8.GetBytes(jwtOptions.SigningKey)),
                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromMinutes(1),
                NameClaimType = JwtTokenGenerator.NameIdentifierClaimType,
                RoleClaimType = JwtTokenGenerator.RoleClaimType
            };
            options.Events = new JwtBearerEvents
            {
                OnMessageReceived = context =>
                {
                    var accessToken = context.Request.Query["access_token"];
                    var path = context.HttpContext.Request.Path;

                    if (!string.IsNullOrWhiteSpace(accessToken)
                        && path.StartsWithSegments(SurveySessionHub.Route))
                    {
                        context.Token = accessToken;
                    }

                    return Task.CompletedTask;
                }
            };
        });

    builder.Services.AddAuthorization(options => options.AddPermissionPolicies());
    builder.Services.AddSingleton<IAuthorizationHandler, PermissionAuthorizationHandler>();
    builder.Services.AddScoped<ISurveyResponseProgressPublisher, SignalRSurveyResponseProgressPublisher>();
}

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/swagger/v1/swagger.json", "Sistema Web de Gestión de Encuestas Académicas API v1");
    });
}

if (!app.Configuration.GetValue<bool>("Hosting:BehindHttpsProxy"))
{
    app.UseHttpsRedirection();
}

var serveFrontend = !maintenanceCommand && app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists;
if (serveFrontend)
{
    app.UseStaticFiles();
}

if (!maintenanceCommand)
{
    app.UseAuthentication();
    app.Use(async (context, next) =>
    {
        var actorAccessor = context.RequestServices.GetRequiredService<IAuditActorAccessor>();

        if (context.User.Identity?.IsAuthenticated == true)
        {
            var userIdValue = context.User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value
                ?? context.User.FindFirst(JwtTokenGenerator.NameIdentifierClaimType)?.Value;
            var firstName = context.User.FindFirst(JwtRegisteredClaimNames.GivenName)?.Value;
            var lastName = context.User.FindFirst(JwtRegisteredClaimNames.FamilyName)?.Value;
            var email = context.User.FindFirst(JwtRegisteredClaimNames.Email)?.Value;
            var displayName = string.Join(
                " ",
                new[] { firstName, lastName }.Where(value => !string.IsNullOrWhiteSpace(value)));

            if (string.IsNullOrWhiteSpace(displayName))
            {
                displayName = email ?? userIdValue ?? "Usuario autenticado";
            }

            actorAccessor.SetCurrent(new AuditActor(
                Guid.TryParse(userIdValue, out var userId) ? userId : null,
                displayName));
        }

        try
        {
            await next();
        }
        finally
        {
            actorAccessor.Clear();
        }
    });
    app.UseAuthorization();
}

app.MapControllers();
if (!maintenanceCommand)
{
    app.MapHub<SurveySessionHub>(SurveySessionHub.Route);
}
app.MapHealthChecks("/api/health", new HealthCheckOptions
{
    ResponseWriter = async (context, healthReport) =>
    {
        context.Response.ContentType = "application/json";

        var response = new
        {
            status = healthReport.Status.ToString(),
            service = "AcademicSurveySystem.Api",
            checks = healthReport.Entries.Select(entry => new
            {
                name = entry.Key,
                status = entry.Value.Status.ToString()
            })
        };

        await context.Response.WriteAsync(JsonSerializer.Serialize(response));
    }
});

if (serveFrontend)
{
    app.MapFallbackToFile("/", "index.html");
    app.MapFallbackToFile("/login", "index.html");
    app.MapFallbackToFile("/app/{*path:nonfile}", "index.html");
    app.MapFallbackToFile("/survey/{*path:nonfile}", "index.html");
}

if (bootstrapAdmin)
{
    using var scope = app.Services.CreateScope();
    var bootstrapper = scope.ServiceProvider.GetRequiredService<IInitialAdministratorBootstrapper>();
    var result = await bootstrapper.BootstrapAsync();

    Console.WriteLine(result.Status switch
    {
        InitialAdministratorBootstrapStatus.Created =>
            "Initial administrator bootstrap completed: created.",
        InitialAdministratorBootstrapStatus.AlreadyExists =>
            "Initial administrator bootstrap completed: already exists.",
        _ =>
            "Initial administrator bootstrap failed."
    });

    return result.Succeeded ? 0 : 1;
}

if (resetAdminPassword)
{
    using var scope = app.Services.CreateScope();
    var passwordResetService = scope.ServiceProvider.GetRequiredService<IAdminPasswordResetService>();
    var result = await passwordResetService.ResetAsync();

    Console.WriteLine(result.Message);

    return result.Succeeded ? 0 : 1;
}

if (resetUserPassword)
{
    using var scope = app.Services.CreateScope();
    var command = ActivatorUtilities.CreateInstance<UserPasswordResetCommand>(scope.ServiceProvider);

    return await command.RunAsync();
}

if (seedUccuyoAcademicCatalog)
{
    using var scope = app.Services.CreateScope();
    var seeder = scope.ServiceProvider.GetRequiredService<UccuyoAcademicCatalogSeeder>();

    try
    {
        var result = await seeder.SeedAsync();

        Console.WriteLine("UCCuyo academic catalog seed completed.");
        Console.WriteLine($"Academic units created: {result.AcademicUnitsCreated}");
        Console.WriteLine($"Academic units existing: {result.AcademicUnitsExisting}");
        Console.WriteLine($"Careers created: {result.CareersCreated}");
        Console.WriteLine($"Careers existing: {result.CareersExisting}");
        Console.WriteLine($"Warnings: {result.Warnings.Count}");

        foreach (var warning in result.Warnings)
        {
            Console.WriteLine($"- {warning}");
        }

        return 0;
    }
    catch (InvalidOperationException exception)
    {
        Console.WriteLine($"UCCuyo academic catalog seed failed: {exception.Message}");
        return 1;
    }
    catch (DbUpdateException)
    {
        Console.WriteLine("UCCuyo academic catalog seed failed: database update conflict. No catalog changes were committed.");
        return 1;
    }
}

if (maintenanceCommandLine.SeedUccuyoSubjectPlans)
{
    using var scope = app.Services.CreateScope();
    var seeder = scope.ServiceProvider.GetRequiredService<UccuyoSubjectSeeder>();

    try
    {
        var result = await seeder.SeedAsync();
        Console.WriteLine($"Planes UCCuyo cargados. Carreras: {result.Careers}. Materias agregadas: {result.Created}. Materias existentes: {result.Existing}.");
        return 0;
    }
    catch (InvalidOperationException exception)
    {
        Console.WriteLine($"La carga de materias UCCuyo se detuvo: {exception.Message}");
        return 1;
    }
    catch (DbUpdateException)
    {
        Console.WriteLine("La carga de materias UCCuyo se detuvo por un conflicto de base de datos. No se guardó el lote.");
        return 1;
    }
}

app.Run();

return 0;

static JwtOptions GetJwtOptions(IConfiguration configuration)
{
    var jwtOptions = new JwtOptions
    {
        Issuer = configuration["Jwt:Issuer"] ?? "AcademicSurveySystem",
        Audience = configuration["Jwt:Audience"] ?? "AcademicSurveySystem.Web",
        SigningKey = configuration["Jwt:SigningKey"] ?? string.Empty,
        AccessTokenExpirationMinutes = int.TryParse(
            configuration["Jwt:AccessTokenExpirationMinutes"],
            out var expirationMinutes)
            ? expirationMinutes
            : 60
    };

    jwtOptions.Validate();

    return jwtOptions;
}

static void IncludeXmlCommentsIfPresent(
    Swashbuckle.AspNetCore.SwaggerGen.SwaggerGenOptions options,
    string? assemblyName)
{
    if (string.IsNullOrWhiteSpace(assemblyName))
    {
        return;
    }

    var xmlPath = Path.Combine(AppContext.BaseDirectory, $"{assemblyName}.xml");

    if (File.Exists(xmlPath))
    {
        options.IncludeXmlComments(xmlPath);
    }
}

public partial class Program
{
}
