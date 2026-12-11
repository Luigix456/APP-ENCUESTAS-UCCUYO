using AcademicSurveySystem.Application.Identity.Authentication;
using AcademicSurveySystem.Domain.Identity;
using AcademicSurveySystem.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AcademicSurveySystem.Infrastructure.Identity.Authentication;

public sealed class EfAuthenticationUserStore : IAuthenticationUserStore
{
    private readonly ApplicationDbContext _dbContext;

    public EfAuthenticationUserStore(ApplicationDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<AuthenticationUserSnapshot?> FindByNormalizedEmailAsync(
        string normalizedEmail,
        CancellationToken cancellationToken)
    {
        var user = await _dbContext.Users
            .Where(user => user.NormalizedEmail == normalizedEmail)
            .Select(user => new
            {
                user.Id,
                user.FirstName,
                user.LastName,
                user.Email,
                user.PasswordHash,
                user.Status,
                user.CustomPermissionCodes,
                Roles = user.UserRoles.Select(userRole => userRole.Role.Code).ToArray(),
                Permissions = user.UserRoles
                    .SelectMany(userRole => userRole.Role.RolePermissions)
                    .Select(rolePermission => rolePermission.Permission.Code)
                    .ToArray()
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (user is null)
        {
            return null;
        }

        var permissionCodes = user.CustomPermissionCodes is null
            ? user.Permissions
            : user.Permissions.Except(IdentityCatalog.CustomizablePermissions, StringComparer.Ordinal)
                .Union(user.CustomPermissionCodes.Where(code =>
                    code != "results.read_all" || user.Permissions.Contains(code)), StringComparer.Ordinal)
                .ToArray();

        return new AuthenticationUserSnapshot(
            user.Id, user.FirstName, user.LastName, user.Email, user.PasswordHash, user.Status,
            user.Roles, permissionCodes);
    }

    public async Task UpdatePasswordHashAsync(
        Guid userId,
        string passwordHash,
        DateTimeOffset updatedAtUtc,
        CancellationToken cancellationToken)
    {
        var user = await _dbContext.Users
            .SingleAsync(item => item.Id == userId, cancellationToken);

        user.ChangePasswordHash(passwordHash, updatedAtUtc);

        await _dbContext.SaveChangesAsync(cancellationToken);
    }
}
