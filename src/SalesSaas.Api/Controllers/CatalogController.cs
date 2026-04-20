using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Api.Authorization;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Catalog;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/products")]
[Authorize]
public sealed class ProductsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;

    public ProductsController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record ProductDto(Guid Id, string Sku, string Name, string? Description, Guid BaseUomId, Guid? CategoryId, string Status, List<VariantDto> Variants);
    public record VariantDto(Guid Id, string Sku, decimal CostPrice, decimal SellingPrice, string Currency);
    public record CreateProductRequest(string Sku, string Name, Guid BaseUomId, Guid? CategoryId, Guid? BrandId, bool TrackBatch, bool TrackSerial, bool TrackExpiry, decimal CostPrice, decimal SellingPrice, string? Currency);

    [HttpGet]
    [HasPermission("catalog.products.view")]
    public async Task<ActionResult<object>> List([FromQuery] string? q, [FromQuery] int take = 50, CancellationToken ct = default)
    {
        var query = _db.Products.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
            query = query.Where(p => EF.Functions.ILike(p.Name, $"%{q}%") || EF.Functions.ILike(p.Sku, $"%{q}%"));
        var items = await query.Take(take)
            .Select(p => new { p.Id, p.Sku, p.Name, p.Status, Variants = p.Variants.Select(v => new { v.Id, v.Sku, v.CostPrice, v.SellingPrice, v.Currency }) })
            .ToListAsync(ct);
        return new { items };
    }

    [HttpGet("{id:guid}")]
    [HasPermission("catalog.products.view")]
    public async Task<ActionResult<ProductDto>> Get(Guid id, CancellationToken ct)
    {
        var p = await _db.Products.Include(x => x.Variants).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (p is null) return NotFound();
        return new ProductDto(p.Id, p.Sku, p.Name, p.Description, p.BaseUomId, p.CategoryId, p.Status.ToString(),
            p.Variants.Select(v => new VariantDto(v.Id, v.Sku, v.CostPrice, v.SellingPrice, v.Currency)).ToList());
    }

    [HttpPost]
    [HasPermission("catalog.products.manage")]
    public async Task<ActionResult<ProductDto>> Create([FromBody] CreateProductRequest req, CancellationToken ct)
    {
        var product = Product.Create(_tenant.Id, req.Sku, req.Name, req.BaseUomId, req.CategoryId, req.BrandId,
            req.TrackBatch, req.TrackSerial, req.TrackExpiry);
        product.AddVariant(req.Sku, req.CostPrice, req.SellingPrice, req.Currency ?? "USD");
        _db.Products.Add(product);
        await _db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = product.Id }, await Get(product.Id, ct));
    }
}

[ApiController]
[Route("api/v1/warehouses")]
[Authorize]
public sealed class WarehousesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    public WarehousesController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record WarehouseDto(Guid Id, string Code, string Name, bool IsActive);
    public record CreateWarehouseRequest(string Code, string Name);
    public record UpdateWarehouseRequest(string Code, string Name);

    [HttpGet]
    [HasPermission("inventory.stock.view")]
    public async Task<ActionResult<IEnumerable<WarehouseDto>>> List([FromQuery] bool includeInactive = false, CancellationToken ct = default)
    {
        var q = _db.Warehouses.AsNoTracking().AsQueryable();
        if (!includeInactive) q = q.Where(w => w.IsActive);
        return await q.OrderBy(w => w.Code)
            .Select(w => new WarehouseDto(w.Id, w.Code, w.Name, w.IsActive)).ToListAsync(ct);
    }

    [HttpPost]
    [HasPermission("inventory.warehouses.manage")]
    public async Task<ActionResult<WarehouseDto>> Create([FromBody] CreateWarehouseRequest req, CancellationToken ct)
    {
        var wh = Domain.Inventory.Warehouse.Create(_tenant.Id, req.Code, req.Name);
        _db.Warehouses.Add(wh);
        await _db.SaveChangesAsync(ct);
        return new WarehouseDto(wh.Id, wh.Code, wh.Name, wh.IsActive);
    }

    [HttpPut("{id:guid}")]
    [HasPermission("inventory.warehouses.manage")]
    public async Task<ActionResult<WarehouseDto>> Update(Guid id, [FromBody] UpdateWarehouseRequest req, CancellationToken ct)
    {
        var wh = await _db.Warehouses.FirstOrDefaultAsync(w => w.Id == id, ct);
        if (wh is null) return NotFound();
        wh.Update(req.Code, req.Name);
        await _db.SaveChangesAsync(ct);
        return new WarehouseDto(wh.Id, wh.Code, wh.Name, wh.IsActive);
    }

    [HttpPost("{id:guid}/deactivate")]
    [HasPermission("inventory.warehouses.manage")]
    public async Task<IActionResult> Deactivate(Guid id, CancellationToken ct)
    {
        var wh = await _db.Warehouses.FirstOrDefaultAsync(w => w.Id == id, ct);
        if (wh is null) return NotFound();
        wh.Deactivate();
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/activate")]
    [HasPermission("inventory.warehouses.manage")]
    public async Task<IActionResult> Activate(Guid id, CancellationToken ct)
    {
        var wh = await _db.Warehouses.FirstOrDefaultAsync(w => w.Id == id, ct);
        if (wh is null) return NotFound();
        wh.Activate();
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/uoms")]
[Authorize]
public sealed class UomsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    public UomsController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record UomDto(Guid Id, string Code, string Name, string Category, string? Symbol, decimal BaseFactor, bool IsBase, bool IsActive);
    public record UpsertUomRequest(string Code, string Name, string Category, string? Symbol, decimal BaseFactor, bool IsBase);

    [HttpGet]
    [HasPermission("catalog.products.view")]
    public async Task<ActionResult<IEnumerable<UomDto>>> List([FromQuery] bool includeInactive = false, CancellationToken ct = default)
    {
        var q = _db.UnitsOfMeasure.AsNoTracking().AsQueryable();
        if (!includeInactive) q = q.Where(u => u.IsActive);
        return await q.OrderBy(u => u.Category).ThenByDescending(u => u.IsBase).ThenBy(u => u.Code)
            .Select(u => new UomDto(u.Id, u.Code, u.Name, u.Category.ToString(), u.Symbol, u.BaseFactor, u.IsBase, u.IsActive))
            .ToListAsync(ct);
    }

    [HttpPost]
    [HasPermission("catalog.products.manage")]
    public async Task<ActionResult<UomDto>> Create([FromBody] UpsertUomRequest req, CancellationToken ct)
    {
        if (!Enum.TryParse<UomCategory>(req.Category, ignoreCase: true, out var cat))
            return BadRequest(new { code = "INVALID_CATEGORY" });
        if (req.BaseFactor <= 0)
            return BadRequest(new { code = "INVALID_FACTOR", detail = "BaseFactor must be > 0" });

        if (req.IsBase)
        {
            var existingBase = await _db.UnitsOfMeasure
                .FirstOrDefaultAsync(u => u.Category == cat && u.IsBase, ct);
            if (existingBase is not null)
                return Conflict(new { code = "BASE_EXISTS", detail = $"{cat} already has a base unit: {existingBase.Code}" });
        }

        var uom = UnitOfMeasure.Create(_tenant.Id, req.Code.Trim().ToUpperInvariant(), req.Name.Trim(),
            cat, req.BaseFactor, req.IsBase, req.Symbol?.Trim());
        _db.UnitsOfMeasure.Add(uom);
        await _db.SaveChangesAsync(ct);
        return new UomDto(uom.Id, uom.Code, uom.Name, uom.Category.ToString(), uom.Symbol, uom.BaseFactor, uom.IsBase, uom.IsActive);
    }

    [HttpPut("{id:guid}")]
    [HasPermission("catalog.products.manage")]
    public async Task<ActionResult<UomDto>> Update(Guid id, [FromBody] UpsertUomRequest req, CancellationToken ct)
    {
        var uom = await _db.UnitsOfMeasure.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (uom is null) return NotFound();
        if (!Enum.TryParse<UomCategory>(req.Category, ignoreCase: true, out var cat))
            return BadRequest(new { code = "INVALID_CATEGORY" });

        if (req.IsBase && !uom.IsBase)
        {
            var existingBase = await _db.UnitsOfMeasure
                .FirstOrDefaultAsync(u => u.Category == cat && u.IsBase && u.Id != id, ct);
            if (existingBase is not null)
                return Conflict(new { code = "BASE_EXISTS", detail = $"{cat} already has a base unit: {existingBase.Code}" });
        }

        uom.Update(req.Code.Trim().ToUpperInvariant(), req.Name.Trim(), cat, req.BaseFactor, req.IsBase, req.Symbol?.Trim());
        await _db.SaveChangesAsync(ct);
        return new UomDto(uom.Id, uom.Code, uom.Name, uom.Category.ToString(), uom.Symbol, uom.BaseFactor, uom.IsBase, uom.IsActive);
    }

    [HttpPost("{id:guid}/deactivate")]
    [HasPermission("catalog.products.manage")]
    public async Task<IActionResult> Deactivate(Guid id, CancellationToken ct)
    {
        var uom = await _db.UnitsOfMeasure.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (uom is null) return NotFound();
        var inUse = await _db.Products.AnyAsync(p => p.BaseUomId == id, ct);
        if (inUse) return Conflict(new { code = "UOM_IN_USE", detail = "UoM is the base unit of one or more products" });
        uom.Deactivate();
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/activate")]
    [HasPermission("catalog.products.manage")]
    public async Task<IActionResult> Activate(Guid id, CancellationToken ct)
    {
        var uom = await _db.UnitsOfMeasure.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (uom is null) return NotFound();
        uom.Activate();
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("categories")]
    public ActionResult<IEnumerable<string>> Categories()
        => Enum.GetNames<UomCategory>();

    [HttpPost("import-defaults")]
    [HasPermission("catalog.products.manage")]
    public async Task<IActionResult> ImportDefaults(CancellationToken ct)
    {
        await SalesSaas.Api.Seeding.UomSeed.SeedTenantDefaultsAsync(_db, _tenant.Id, ct);
        return NoContent();
    }
}
