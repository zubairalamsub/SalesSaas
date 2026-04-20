using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;
using SalesSaas.Application.Abstractions;

namespace SalesSaas.Infrastructure.Persistence;

public sealed class TenantConnectionInterceptor : DbConnectionInterceptor
{
    private readonly ITenantContext _tenant;

    public TenantConnectionInterceptor(ITenantContext tenant) => _tenant = tenant;

    public override async Task ConnectionOpenedAsync(DbConnection connection, ConnectionEndEventData eventData, CancellationToken ct = default)
    {
        await ApplyTenantAsync(connection, ct);
        await base.ConnectionOpenedAsync(connection, eventData, ct);
    }

    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData eventData)
    {
        ApplyTenantAsync(connection, CancellationToken.None).GetAwaiter().GetResult();
        base.ConnectionOpened(connection, eventData);
    }

    private async Task ApplyTenantAsync(DbConnection connection, CancellationToken ct)
    {
        if (!_tenant.IsSet || connection is not NpgsqlConnection npg) return;
        await using var cmd = npg.CreateCommand();
        cmd.CommandText = "SELECT set_config('app.tenant_id', @tid, false)";
        cmd.Parameters.AddWithValue("tid", _tenant.Id.ToString());
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
