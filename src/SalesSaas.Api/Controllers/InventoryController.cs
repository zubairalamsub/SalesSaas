using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Api.Authorization;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Inventory;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/inventory")]
[Authorize]
public sealed class InventoryController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IUserContext _user;

    public InventoryController(AppDbContext db, ITenantContext tenant, IUserContext user)
    {
        _db = db; _tenant = tenant; _user = user;
    }

    public record StockRowDto(
        Guid WarehouseId,
        string WarehouseCode,
        string WarehouseName,
        Guid ProductVariantId,
        string Sku,
        string ProductName,
        Guid UomId,
        string UomCode,
        decimal OnHand,
        decimal Reserved,
        decimal Available,
        decimal MovingAverageCost);

    public record AdjustRequest(Guid WarehouseId, Guid ProductVariantId, decimal Delta, decimal UnitCost, string Reason);
    public record TransferRequest(Guid FromWarehouseId, Guid ToWarehouseId, Guid ProductVariantId, decimal Qty, decimal? UnitCost);
    public record ReserveRequest(Guid WarehouseId, Guid ProductVariantId, decimal Qty, Guid? SalesOrderLineId);

    public record MovementDto(
        Guid Id,
        DateTime OccurredAt,
        Guid WarehouseId,
        string WarehouseCode,
        Guid ProductVariantId,
        string Sku,
        string ProductName,
        string UomCode,
        string MovementType,
        decimal Qty,
        decimal UnitCost,
        string? ReferenceType,
        Guid? ReferenceId);

    [HttpGet("stock")]
    [HasPermission("inventory.stock.view")]
    public async Task<ActionResult<IEnumerable<StockRowDto>>> GetStock([FromQuery] Guid? warehouseId, [FromQuery] Guid? variantId, CancellationToken ct)
    {
        var q =
            from s in _db.StockLevels.AsNoTracking()
            join w in _db.Warehouses on s.WarehouseId equals w.Id
            join pv in _db.ProductVariants on s.ProductVariantId equals pv.Id
            join p in _db.Products on pv.ProductId equals p.Id
            join u in _db.UnitsOfMeasure on p.BaseUomId equals u.Id
            where (warehouseId == null || s.WarehouseId == warehouseId)
               && (variantId == null || s.ProductVariantId == variantId)
            orderby w.Code, pv.Sku
            select new StockRowDto(
                w.Id, w.Code, w.Name,
                pv.Id, pv.Sku, p.Name,
                u.Id, u.Code,
                s.OnHandQty, s.ReservedQty, s.OnHandQty - s.ReservedQty,
                s.MovingAverageCost);

        return await q.ToListAsync(ct);
    }

    [HttpPost("adjustments")]
    [HasPermission("inventory.stock.adjust")]
    public async Task<IActionResult> Adjust([FromBody] AdjustRequest req, CancellationToken ct)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var level = await GetOrCreateLevelAsync(req.WarehouseId, req.ProductVariantId, ct);
        if (req.Delta > 0)
            level.Receive(req.Delta, req.UnitCost);
        else
            level.Adjust(req.Delta);

        _db.StockMovements.Add(StockMovement.Create(_tenant.Id, req.WarehouseId, req.ProductVariantId,
            MovementType.Adjustment, Math.Abs(req.Delta), req.UnitCost, req.Reason ?? "adjustment", null));
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { level.OnHandQty, level.ReservedQty, Available = level.Available });
    }

    [HttpPost("transfers")]
    [HasPermission("inventory.transfers.create")]
    public async Task<IActionResult> Transfer([FromBody] TransferRequest req, CancellationToken ct)
    {
        if (req.FromWarehouseId == req.ToWarehouseId)
            return BadRequest(new { code = "INVALID_TRANSFER", detail = "Source and destination must differ" });
        if (req.Qty <= 0)
            return BadRequest(new { code = "INVALID_QTY", detail = "Qty must be > 0" });

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var source = await _db.StockLevels.FirstOrDefaultAsync(s => s.WarehouseId == req.FromWarehouseId && s.ProductVariantId == req.ProductVariantId, ct);
        if (source is null)
            return BadRequest(new { code = "NO_SOURCE_STOCK", detail = "No stock at source warehouse" });

        var cost = req.UnitCost ?? source.MovingAverageCost;
        source.Issue(req.Qty);
        var target = await GetOrCreateLevelAsync(req.ToWarehouseId, req.ProductVariantId, ct);
        target.Receive(req.Qty, cost);

        var refId = Guid.NewGuid();
        _db.StockMovements.Add(StockMovement.Create(_tenant.Id, req.FromWarehouseId, req.ProductVariantId,
            MovementType.Transfer, req.Qty, cost, "transfer-out", refId));
        _db.StockMovements.Add(StockMovement.Create(_tenant.Id, req.ToWarehouseId, req.ProductVariantId,
            MovementType.Transfer, req.Qty, cost, "transfer-in", refId));

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { transferId = refId });
    }

    [HttpGet("movements")]
    [HasPermission("inventory.stock.view")]
    public async Task<ActionResult<IEnumerable<MovementDto>>> GetMovements(
        [FromQuery] Guid? warehouseId,
        [FromQuery] Guid? variantId,
        [FromQuery] int take = 100,
        CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, 500);
        var q =
            from m in _db.StockMovements.AsNoTracking()
            join w in _db.Warehouses on m.WarehouseId equals w.Id
            join pv in _db.ProductVariants on m.ProductVariantId equals pv.Id
            join p in _db.Products on pv.ProductId equals p.Id
            join u in _db.UnitsOfMeasure on p.BaseUomId equals u.Id
            where (warehouseId == null || m.WarehouseId == warehouseId)
               && (variantId == null || m.ProductVariantId == variantId)
            orderby m.OccurredAt descending
            select new MovementDto(
                m.Id, m.OccurredAt,
                w.Id, w.Code,
                pv.Id, pv.Sku, p.Name, u.Code,
                m.MovementType.ToString(),
                m.Qty, m.UnitCost,
                m.ReferenceType, m.ReferenceId);

        return await q.Take(take).ToListAsync(ct);
    }

    [HttpPost("reservations")]
    [HasPermission("sales.orders.confirm")]
    public async Task<IActionResult> Reserve([FromBody] ReserveRequest req, CancellationToken ct)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var lockKey = $"{req.WarehouseId}:{req.ProductVariantId}";
        await _db.Database.ExecuteSqlRawAsync(
            "SELECT pg_advisory_xact_lock(hashtextextended({0}, 0))", new object[] { lockKey }, ct);

        var level = await _db.StockLevels.FirstOrDefaultAsync(s => s.WarehouseId == req.WarehouseId && s.ProductVariantId == req.ProductVariantId, ct)
            ?? throw new InvalidOperationException("No stock level row; cannot reserve against zero stock");

        level.Reserve(req.Qty);
        _db.StockReservations.Add(StockReservation.Create(_tenant.Id, req.WarehouseId, req.ProductVariantId, req.Qty, req.SalesOrderLineId));
        _db.StockMovements.Add(StockMovement.Create(_tenant.Id, req.WarehouseId, req.ProductVariantId,
            MovementType.Reservation, req.Qty, level.MovingAverageCost, "reservation", req.SalesOrderLineId));

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { reserved = req.Qty, available = level.Available });
    }

    private async Task<StockLevel> GetOrCreateLevelAsync(Guid warehouseId, Guid variantId, CancellationToken ct)
    {
        var level = await _db.StockLevels.FirstOrDefaultAsync(s => s.WarehouseId == warehouseId && s.ProductVariantId == variantId, ct);
        if (level is null)
        {
            level = StockLevel.Create(_tenant.Id, warehouseId, variantId);
            _db.StockLevels.Add(level);
        }
        return level;
    }
}
