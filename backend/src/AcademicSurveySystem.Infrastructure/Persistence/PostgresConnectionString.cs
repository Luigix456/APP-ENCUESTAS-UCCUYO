using Npgsql;

namespace AcademicSurveySystem.Infrastructure.Persistence;

internal static class PostgresConnectionString
{
    public static string Normalize(string value)
    {
        if (!value.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
            && !value.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return value;
        }

        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri)
            || string.IsNullOrEmpty(uri.Host)
            || uri.AbsolutePath.Length <= 1
            || !string.IsNullOrEmpty(uri.Fragment))
        {
            throw InvalidUrl();
        }

        var credentials = uri.UserInfo.Split(':', 2);
        if (credentials.Length != 2 || credentials[0].Length == 0 || credentials[1].Length == 0)
        {
            throw InvalidUrl();
        }

        var connection = new NpgsqlConnectionStringBuilder
        {
            Host = uri.IdnHost,
            Port = uri.IsDefaultPort ? 5432 : uri.Port,
            Database = Uri.UnescapeDataString(uri.AbsolutePath[1..]),
            Username = Uri.UnescapeDataString(credentials[0]),
            Password = Uri.UnescapeDataString(credentials[1])
        };

        if (uri.Query.Length > 0)
        {
            connection.SslMode = uri.Query.ToLowerInvariant() switch
            {
                "?sslmode=disable" => SslMode.Disable,
                "?sslmode=allow" => SslMode.Allow,
                "?sslmode=prefer" => SslMode.Prefer,
                "?sslmode=require" => SslMode.Require,
                "?sslmode=verify-ca" => SslMode.VerifyCA,
                "?sslmode=verify-full" => SslMode.VerifyFull,
                _ => throw InvalidUrl()
            };
        }

        return connection.ConnectionString;
    }

    private static InvalidOperationException InvalidUrl() =>
        new("Connection string 'DefaultConnection' contains an invalid or unsupported PostgreSQL URL.");
}
