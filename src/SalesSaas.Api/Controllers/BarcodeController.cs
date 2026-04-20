using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Api.Authorization;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Barcodes;
using SalesSaas.Infrastructure.Barcodes;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/barcodes")]
[Authorize]
public sealed class BarcodeController : ControllerBase
{
    private readonly IBarcodeRenderer _renderer;
    private readonly IDistributedCache _cache;

    public BarcodeController(IBarcodeRenderer renderer, IDistributedCache cache)
    {
        _renderer = renderer;
        _cache = cache;
    }

    [HttpGet("render")]
    [AllowAnonymous]
    public async Task<IActionResult> Render([FromQuery] string code, [FromQuery] string symbology = "CODE128",
        [FromQuery] string format = "PNG", [FromQuery] int width = 300, [FromQuery] int height = 100, [FromQuery] bool includeText = true, CancellationToken ct = default)
    {
        if (!Enum.TryParse<BarcodeSymbology>(symbology, ignoreCase: true, out var sym))
            return BadRequest(new { code = "UNKNOWN_SYMBOLOGY" });
        if (!Enum.TryParse<BarcodeOutputFormat>(format, ignoreCase: true, out var fmt))
            return BadRequest(new { code = "UNKNOWN_FORMAT" });

        var cacheKey = $"bc:{sym}:{fmt}:{width}x{height}:{includeText}:{code}";
        var cached = await _cache.GetAsync(cacheKey, ct);
        byte[] bytes;
        if (cached is not null) bytes = Convert.FromBase64String(cached);
        else
        {
            try { bytes = _renderer.Render(code, sym, fmt, width, height, includeText); }
            catch (Domain.Common.InvalidBarcodeException ex) { return BadRequest(new { code = ex.Code, message = ex.Message }); }
            await _cache.SetAsync(cacheKey, Convert.ToBase64String(bytes), TimeSpan.FromHours(24), ct);
        }

        Response.Headers.CacheControl = "public, max-age=86400, immutable";
        return fmt == BarcodeOutputFormat.Svg ? File(bytes, "image/svg+xml") : File(bytes, "image/png");
    }
}

[ApiController]
[Route("api/v1/scan")]
[Authorize]
public sealed class ScanController : ControllerBase
{
    private readonly AppDbContext _db;

    public ScanController(AppDbContext db) { _db = db; }

    public record ScanResult(string Kind, Guid? ProductVariantId = null, string? ProductName = null, string? Barcode = null,
        string? Symbology = null, int PackSize = 1, decimal? SellingPrice = null, string? Currency = null,
        Guid? EntityId = null, string? EntityType = null, string? Code = null);

    [HttpGet("resolve")]
    [HasPermission("inventory.scan.resolve")]
    public async Task<ActionResult<ScanResult>> Resolve([FromQuery] string code, CancellationToken ct)
    {
        var barcode = await _db.ProductBarcodes.AsNoTracking()
            .Where(b => b.Code == code && b.IsActive)
            .FirstOrDefaultAsync(ct);

        if (barcode is not null)
        {
            var variant = await _db.ProductVariants.AsNoTracking()
                .Where(v => v.Id == barcode.ProductVariantId)
                .Join(_db.Products.AsNoTracking(), v => v.ProductId, p => p.Id, (v, p) => new { v, p.Name })
                .FirstOrDefaultAsync(ct);
            if (variant is not null)
                return new ScanResult("product", variant.v.Id, variant.Name, barcode.Code, barcode.Symbology.ToString(),
                    barcode.PackSize, variant.v.SellingPrice, variant.v.Currency);
        }

        var scanEntity = await _db.ScanEntities.AsNoTracking().FirstOrDefaultAsync(s => s.Code == code, ct);
        if (scanEntity is not null)
            return new ScanResult(scanEntity.Type.ToString().ToLowerInvariant(), EntityId: scanEntity.EntityId, EntityType: scanEntity.Type.ToString(), Code: code);

        return new ScanResult("unknown", Code: code);
    }
}

[ApiController]
[Route("api/v1/products/{variantId:guid}/barcodes")]
[Authorize]
public sealed class ProductBarcodeController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;

    public ProductBarcodeController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record BarcodeDto(Guid Id, string Code, string Symbology, bool IsPrimary, int PackSize, bool IsActive);
    public record CreateBarcodeRequest(string Code, string Symbology, bool IsPrimary, int PackSize, string? Source);

    [HttpGet]
    [HasPermission("catalog.barcodes.view")]
    public async Task<ActionResult<IEnumerable<BarcodeDto>>> List(Guid variantId, CancellationToken ct)
        => await _db.ProductBarcodes.AsNoTracking()
            .Where(b => b.ProductVariantId == variantId)
            .Select(b => new BarcodeDto(b.Id, b.Code, b.Symbology.ToString(), b.IsPrimary, b.PackSize, b.IsActive))
            .ToListAsync(ct);

    [HttpPost]
    [HasPermission("catalog.barcodes.manage")]
    public async Task<ActionResult<BarcodeDto>> Create(Guid variantId, [FromBody] CreateBarcodeRequest req, CancellationToken ct)
    {
        if (!Enum.TryParse<BarcodeSymbology>(req.Symbology, ignoreCase: true, out var sym))
            return BadRequest(new { code = "UNKNOWN_SYMBOLOGY" });
        var source = Enum.TryParse<BarcodeSource>(req.Source, true, out var s) ? s : BarcodeSource.Internal;
        var bc = ProductBarcode.Create(_tenant.Id, variantId, req.Code, sym, source, req.PackSize, req.IsPrimary);
        _db.ProductBarcodes.Add(bc);
        await _db.SaveChangesAsync(ct);
        return new BarcodeDto(bc.Id, bc.Code, bc.Symbology.ToString(), bc.IsPrimary, bc.PackSize, bc.IsActive);
    }
}
