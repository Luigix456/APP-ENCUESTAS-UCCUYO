using System.Text.Json.Serialization;

namespace AcademicSurveySystem.Application.Identity.UserManagement;

public sealed record UpdateUserPermissionsRequest(
    [property: JsonRequired] IReadOnlyCollection<string>? PermissionCodes);
