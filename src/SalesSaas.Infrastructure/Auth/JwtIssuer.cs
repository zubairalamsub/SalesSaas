using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using SalesSaas.Application.Abstractions;

namespace SalesSaas.Infrastructure.Auth;

public sealed class JwtOptions
{
    public string Issuer { get; set; } = "salessaas";
    public string Audience { get; set; } = "salessaas-api";
    public string SigningKey { get; set; } = "dev-only-change-me-please-dev-only-change-me-please";
    public int AccessMinutes { get; set; } = 15;
    public int RefreshDays { get; set; } = 30;
}

public sealed class JwtIssuer : IJwtIssuer
{
    private readonly JwtOptions _opts;
    public JwtIssuer(IOptions<JwtOptions> opts) => _opts = opts.Value;

    public AuthTokens Issue(Guid userId, Guid? tenantId, string email, bool isPlatformAdmin, string permHash)
    {
        var handler = new JwtSecurityTokenHandler();
        var now = DateTime.UtcNow;
        var expires = now.AddMinutes(_opts.AccessMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, userId.ToString()),
            new(JwtRegisteredClaimNames.Email, email),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new("perm_hash", permHash),
            new("platform_admin", isPlatformAdmin ? "1" : "0")
        };
        if (tenantId is { } tid) claims.Add(new Claim("tenant_id", tid.ToString()));

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_opts.SigningKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(_opts.Issuer, _opts.Audience, claims, now, expires, creds);
        var access = handler.WriteToken(token);

        var refreshBytes = RandomNumberGenerator.GetBytes(48);
        var refresh = Convert.ToBase64String(refreshBytes);
        return new AuthTokens(access, refresh, expires);
    }

    public static string HashRefreshToken(string token)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
