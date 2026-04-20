namespace SalesSaas.Domain.Common;

public abstract class Entity
{
    public Guid Id { get; protected set; } = Guid.NewGuid();
    public DateTime CreatedAt { get; protected set; } = DateTime.UtcNow;
    public Guid CreatedBy { get; protected set; }
    public DateTime? UpdatedAt { get; protected set; }
    public Guid? UpdatedBy { get; protected set; }

    public void SetAudit(Guid userId, bool isCreate)
    {
        if (isCreate) { CreatedBy = userId; CreatedAt = DateTime.UtcNow; }
        else { UpdatedBy = userId; UpdatedAt = DateTime.UtcNow; }
    }
}

public abstract class TenantEntity : Entity
{
    public Guid TenantId { get; protected set; }
}

public abstract class AggregateRoot : TenantEntity
{
    private readonly List<IDomainEvent> _domainEvents = [];
    public IReadOnlyList<IDomainEvent> DomainEvents => _domainEvents;
    protected void Raise(IDomainEvent e) => _domainEvents.Add(e);
    public void ClearEvents() => _domainEvents.Clear();
}

public interface IDomainEvent
{
    DateTime OccurredAt { get; }
}

public interface ISoftDelete
{
    DateTime? DeletedAt { get; }
}
