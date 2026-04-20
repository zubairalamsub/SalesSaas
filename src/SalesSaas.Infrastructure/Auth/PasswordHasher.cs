using Isopoh.Cryptography.Argon2;
using SalesSaas.Application.Abstractions;

namespace SalesSaas.Infrastructure.Auth;

public sealed class Argon2PasswordHasher : IPasswordHasher
{
    public string Hash(string password) => Argon2.Hash(password);

    public bool Verify(string password, string hash)
    {
        try { return Argon2.Verify(hash, password); }
        catch { return false; }
    }
}
