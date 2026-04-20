using Microsoft.EntityFrameworkCore;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Identity;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Seeding;

public static class PlatformAdminSeed
{
    public const string DefaultEmail = "superadmin@salessaas.local";
    public const string DefaultPassword = "Sup3rAdm!n2026";

    public static async Task SeedAsync(
        AppDbContext db,
        IPasswordHasher hasher,
        IConfiguration config,
        CancellationToken ct = default)
    {
        var email = (config["PlatformAdmin:Email"] ?? DefaultEmail).Trim().ToLowerInvariant();
        var password = config["PlatformAdmin:Password"] ?? DefaultPassword;
        var displayName = config["PlatformAdmin:DisplayName"] ?? "Platform Admin";

        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
        if (user is null)
        {
            user = User.Create(email, hasher.Hash(password), displayName);
            user.PromoteToPlatformAdmin();
            db.Users.Add(user);
            await db.SaveChangesAsync(ct);
            return;
        }

        if (!user.IsPlatformAdmin)
        {
            user.PromoteToPlatformAdmin();
            await db.SaveChangesAsync(ct);
        }
    }
}
