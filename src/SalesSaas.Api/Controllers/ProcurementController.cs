using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Api.Authorization;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Inventory;
using SalesSaas.Domain.Procurement;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/suppliers")]
[Authorize]
public sealed class SuppliersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    public SuppliersController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record SupplierDto(Guid Id, string Code, string Name, string? Email, int PaymentTermDays, int LeadTimeDays);
    public record CreateSupplierRequest(string Code, string Name, string? Email, int? PaymentTermDays, int? LeadDays);

    [HttpGet]
    [HasPermission("procurement.suppliers.view")]
    public async Task<ActionResult<IEnumerable<SupplierDto>>> List(CancellationToken ct)
        => await _db.Suppliers.AsNoTracking().Where(s => s.IsActive)
            .Select(s => new SupplierDto(s.Id, s.Code, s.Name, s.Email, s.PaymentTermDays, s.LeadTimeDays))
            .ToListAsync(ct);

    [HttpPost]
    [HasPermission("procurement.suppliers.manage")]
    public async Task<ActionResult<SupplierDto>> Create([FromBody] CreateSupplierRequest req, CancellationToken ct)
    {
        var s = Supplier.Create(_tenant.Id, req.Code, req.Name, req.Email, req.PaymentTermDays ?? 30, req.LeadDays ?? 7);
        _db.Suppliers.Add(s);
        await _db.SaveChangesAsync(ct);
        return new SupplierDto(s.Id, s.Code, s.Name, s.Email, s.PaymentTermDays, s.LeadTimeDays);
    }
}

[ApiController]
[Route("api/v1/purchase-orders")]
[Authorize]
public sealed class PurchaseOrdersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    public PurchaseOrdersController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record PoLineRequest(Guid ProductVariantId, decimal Qty, decimal UnitCost);
    public record CreatePoRequest(Guid SupplierId, DateTime? ExpectedDate, string? Currency, List<PoLineRequest> Lines);
    public record ReceiveLineRequest(Guid PoLineId, decimal Qty, string? BatchNo, DateTime? ExpiryDate);
    public record ReceiveRequest(Guid WarehouseId, List<ReceiveLineRequest> Lines);

    [HttpGet]
    [HasPermission("procurement.po.view")]
    public async Task<ActionResult<object>> List(CancellationToken ct)
    {
        var items = await _db.PurchaseOrders.AsNoTracking()
            .OrderByDescending(p => p.OrderDate).Take(100)
            .Select(p => new { p.Id, p.PoNo, p.SupplierId, p.OrderDate, Status = p.Status.ToString(), p.TotalAmount })
            .ToListAsync(ct);
        return new { items };
    }

    [HttpPost]
    [HasPermission("procurement.po.create")]
    public async Task<IActionResult> Create([FromBody] CreatePoRequest req, CancellationToken ct)
    {
        var poNo = $"PO-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}";
        var po = PurchaseOrder.Create(_tenant.Id, poNo, req.SupplierId, req.ExpectedDate, req.Currency ?? "USD");
        foreach (var l in req.Lines) po.AddLine(l.ProductVariantId, l.Qty, l.UnitCost);
        _db.PurchaseOrders.Add(po);
        await _db.SaveChangesAsync(ct);
        return Created($"/api/v1/purchase-orders/{po.Id}", new { po.Id, po.PoNo, po.TotalAmount });
    }

    [HttpPost("{id:guid}/receipts")]
    [HasPermission("procurement.grn.create")]
    public async Task<IActionResult> Receive(Guid id, [FromBody] ReceiveRequest req, CancellationToken ct)
    {
        var po = await _db.PurchaseOrders.Include(p => p.Lines).FirstOrDefaultAsync(p => p.Id == id, ct);
        if (po is null) return NotFound();

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var grn = GoodsReceipt.Create(_tenant.Id, po.Id, req.WarehouseId);
        foreach (var line in req.Lines)
        {
            var poLine = po.Lines.FirstOrDefault(x => x.Id == line.PoLineId);
            if (poLine is null) return BadRequest(new { code = "PO_LINE_NOT_FOUND", id = line.PoLineId });
            poLine.Receive(line.Qty);
            grn.AddLine(poLine.Id, line.Qty, line.BatchNo, line.ExpiryDate);

            var level = await _db.StockLevels.FirstOrDefaultAsync(s => s.WarehouseId == req.WarehouseId && s.ProductVariantId == poLine.ProductVariantId, ct);
            if (level is null)
            {
                level = StockLevel.Create(_tenant.Id, req.WarehouseId, poLine.ProductVariantId);
                _db.StockLevels.Add(level);
            }
            level.Receive(line.Qty, poLine.UnitCost);
            _db.StockMovements.Add(StockMovement.Create(_tenant.Id, req.WarehouseId, poLine.ProductVariantId,
                MovementType.Receipt, line.Qty, poLine.UnitCost, "grn", grn.Id, line.BatchNo, null, line.ExpiryDate));
        }
        _db.GoodsReceipts.Add(grn);
        po.MarkReceivedState();
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { grnId = grn.Id, status = po.Status.ToString() });
    }
}
