using System.Text.Json;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Audit;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Infrastructure.Audit;

public sealed class AuditService : IAuditService
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IUserContext _user;

    public AuditService(AppDbContext db, ITenantContext tenant, IUserContext user)
    {
        _db = db;
        _tenant = tenant;
        _user = user;
    }

    public Task LogAsync(string action, string entityType, string? entityId = null, object? before = null, object? after = null, CancellationToken ct = default)
    {
        var log = AuditLog.Create(
            _tenant.IsSet ? _tenant.Id : null,
            _user.IsAuthenticated ? _user.Id : null,
            action, entityType, entityId,
            before is null ? null : JsonSerializer.Serialize(before),
            after is null ? null : JsonSerializer.Serialize(after));
        _db.AuditLogs.Add(log);
        return _db.SaveChangesAsync(ct);
    }
}
