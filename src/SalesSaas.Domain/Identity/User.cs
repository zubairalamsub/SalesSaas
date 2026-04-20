using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Identity;

public enum UserStatus { Pending = 0, Active = 1, Disabled = 2, Locked = 3 }

public sealed class User : Entity
{
    public string Email { get; private set; } = null!;
    public string PasswordHash { get; private set; } = null!;
    public string? DisplayName { get; private set; }
    public bool MfaEnabled { get; private set; }
    public string? MfaSecret { get; private set; }
    public bool IsPlatformAdmin { get; private set; }
    public UserStatus Status { get; private set; }
    public DateTime? LastLoginAt { get; private set; }
    public int FailedLoginAttempts { get; private set; }

    private User() { }

    public static User Create(string email, string passwordHash, string? displayName = null)
        => new()
        {
            Id = Guid.NewGuid(),
            Email = email.Trim().ToLowerInvariant(),
            PasswordHash = passwordHash,
            DisplayName = displayName,
            Status = UserStatus.Active
        };

    public void RecordLogin() { LastLoginAt = DateTime.UtcNow; FailedLoginAttempts = 0; }
    public void RecordFailedLogin()
    {
        FailedLoginAttempts++;
        if (FailedLoginAttempts >= 10) Status = UserStatus.Locked;
    }

    public void ChangePassword(string newHash) => PasswordHash = newHash;
    public void EnableMfa(string secret) { MfaEnabled = true; MfaSecret = secret; }
    public void DisableMfa() { MfaEnabled = false; MfaSecret = null; }
    public void PromoteToPlatformAdmin() => IsPlatformAdmin = true;
}

public sealed class TenantUser : Entity
{
    public Guid TenantId { get; private set; }
    public Guid UserId { get; private set; }
    public string Status { get; private set; } = "active";
    public DateTime? InvitedAt { get; private set; }
    public DateTime? AcceptedAt { get; private set; }

    private TenantUser() { }

    public static TenantUser Create(Guid tenantId, Guid userId)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, UserId = userId, AcceptedAt = DateTime.UtcNow };
}

public sealed class RefreshToken : Entity
{
    public Guid UserId { get; private set; }
    public Guid TenantId { get; private set; }
    public string TokenHash { get; private set; } = null!;
    public DateTime ExpiresAt { get; private set; }
    public DateTime? RevokedAt { get; private set; }
    public Guid? ReplacedByTokenId { get; private set; }
    public string? DeviceInfo { get; private set; }

    private RefreshToken() { }

    public static RefreshToken Issue(Guid userId, Guid tenantId, string tokenHash, TimeSpan lifetime, string? device = null)
        => new()
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            TenantId = tenantId,
            TokenHash = tokenHash,
            ExpiresAt = DateTime.UtcNow.Add(lifetime),
            DeviceInfo = device
        };

    public bool IsActive => RevokedAt is null && DateTime.UtcNow < ExpiresAt;
    public void Revoke(Guid? replacedById = null) { RevokedAt = DateTime.UtcNow; ReplacedByTokenId = replacedById; }
}
