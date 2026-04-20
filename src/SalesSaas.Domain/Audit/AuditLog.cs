using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Audit;

public sealed class AuditLog
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid? TenantId { get; private set; }
    public Guid? UserId { get; private set; }
    public string Action { get; private set; } = null!;
    public string EntityType { get; private set; } = null!;
    public string? EntityId { get; private set; }
    public string? BeforeJson { get; private set; }
    public string? AfterJson { get; private set; }
    public DateTime OccurredAt { get; private set; } = DateTime.UtcNow;
    public string? TraceId { get; private set; }

    private AuditLog() { }

    public static AuditLog Create(Guid? tenantId, Guid? userId, string action, string entityType,
        string? entityId = null, string? before = null, string? after = null, string? traceId = null)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            UserId = userId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            BeforeJson = before,
            AfterJson = after,
            TraceId = traceId
        };
}
