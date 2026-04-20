using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Api.Authorization;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Sales;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/customers")]
[Authorize]
public sealed class CustomersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    public CustomersController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record CustomerDto(Guid Id, string Code, string Name, string? Email);
    public record CreateCustomerRequest(string Code, string Name, string? Email, int? PaymentTermDays);

    [HttpGet]
    [HasPermission("sales.customers.view")]
    public async Task<ActionResult<IEnumerable<CustomerDto>>> List(CancellationToken ct)
        => await _db.Customers.AsNoTracking().Where(c => c.IsActive)
            .Select(c => new CustomerDto(c.Id, c.Code, c.Name, c.Email)).ToListAsync(ct);

    [HttpPost]
    [HasPermission("sales.customers.manage")]
    public async Task<ActionResult<CustomerDto>> Create([FromBody] CreateCustomerRequest req, CancellationToken ct)
    {
        var c = Customer.Create(_tenant.Id, req.Code, req.Name, req.Email);
        _db.Customers.Add(c);
        await _db.SaveChangesAsync(ct);
        return new CustomerDto(c.Id, c.Code, c.Name, c.Email);
    }
}

[ApiController]
[Route("api/v1/sales-orders")]
[Authorize]
public sealed class SalesOrdersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    public SalesOrdersController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record LineRequest(Guid ProductVariantId, decimal Qty, decimal UnitPrice, decimal? DiscountPct, decimal? TaxPct);
    public record CreateSalesOrderRequest(Guid CustomerId, Guid WarehouseId, string? Currency, List<LineRequest> Lines);
    public record SalesOrderDto(Guid Id, string OrderNo, string Status, decimal TotalAmount, string Currency,
        DateTime OrderDate, string CustomerName, string CustomerCode, string WarehouseCode);
    public record SalesOrderLineDto(Guid Id, Guid ProductVariantId, string Sku, string ProductName, string UomCode,
        decimal Qty, decimal UnitPrice, decimal DiscountPct, decimal TaxPct, decimal LineTotal);
    public record SalesOrderDetailDto(Guid Id, string OrderNo, string Status, string Currency,
        DateTime OrderDate, Guid CustomerId, string CustomerName, string CustomerCode,
        Guid WarehouseId, string WarehouseCode, string WarehouseName,
        decimal SubTotal, decimal DiscountTotal, decimal TaxTotal, decimal TotalAmount,
        List<SalesOrderLineDto> Lines);

    [HttpGet]
    [HasPermission("sales.orders.view")]
    public async Task<ActionResult<IEnumerable<SalesOrderDto>>> List(
        [FromQuery] string? status, [FromQuery] string? q, [FromQuery] int take = 100, CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, 500);
        var query =
            from o in _db.SalesOrders.AsNoTracking()
            join c in _db.Customers on o.CustomerId equals c.Id
            join w in _db.Warehouses on o.WarehouseId equals w.Id
            select new { o, c, w };

        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<SalesOrderStatus>(status, true, out var s))
            query = query.Where(x => x.o.Status == s);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(x => x.o.OrderNo.ToLower().Contains(term)
                || x.c.Name.ToLower().Contains(term)
                || x.c.Code.ToLower().Contains(term));
        }

        return await query.OrderByDescending(x => x.o.OrderDate).Take(take)
            .Select(x => new SalesOrderDto(
                x.o.Id, x.o.OrderNo, x.o.Status.ToString(), x.o.TotalAmount, x.o.Currency,
                x.o.OrderDate, x.c.Name, x.c.Code, x.w.Code))
            .ToListAsync(ct);
    }

    [HttpGet("{id:guid}")]
    [HasPermission("sales.orders.view")]
    public async Task<ActionResult<SalesOrderDetailDto>> GetDetail(Guid id, CancellationToken ct)
    {
        var head = await (
            from o in _db.SalesOrders.AsNoTracking()
            join c in _db.Customers on o.CustomerId equals c.Id
            join w in _db.Warehouses on o.WarehouseId equals w.Id
            where o.Id == id
            select new { o, c, w }).FirstOrDefaultAsync(ct);
        if (head is null) return NotFound();

        var lines = await (
            from l in _db.SalesOrderLines.AsNoTracking()
            join pv in _db.ProductVariants on l.ProductVariantId equals pv.Id
            join p in _db.Products on pv.ProductId equals p.Id
            join u in _db.UnitsOfMeasure on p.BaseUomId equals u.Id
            where l.SalesOrderId == id
            select new SalesOrderLineDto(
                l.Id, pv.Id, pv.Sku, p.Name, u.Code,
                l.Qty, l.UnitPrice, l.DiscountPct, l.TaxPct, l.LineTotal)).ToListAsync(ct);

        return new SalesOrderDetailDto(
            head.o.Id, head.o.OrderNo, head.o.Status.ToString(), head.o.Currency, head.o.OrderDate,
            head.c.Id, head.c.Name, head.c.Code,
            head.w.Id, head.w.Code, head.w.Name,
            head.o.SubTotal, head.o.DiscountTotal, head.o.TaxTotal, head.o.TotalAmount,
            lines);
    }

    [HttpPost]
    [HasPermission("sales.orders.create")]
    public async Task<ActionResult<SalesOrderDto>> Create([FromBody] CreateSalesOrderRequest req,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey, CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(idempotencyKey))
        {
            var existing = await _db.SalesOrders.FirstOrDefaultAsync(o => o.IdempotencyKey == idempotencyKey, ct);
            if (existing is not null) return Ok(await ProjectDtoAsync(existing.Id, ct));
        }

        var orderNo = $"SO-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}";
        var order = SalesOrder.Create(_tenant.Id, orderNo, req.CustomerId, req.WarehouseId, req.Currency ?? "USD", idempotencyKey);
        foreach (var l in req.Lines)
            order.AddLine(l.ProductVariantId, l.Qty, l.UnitPrice, l.DiscountPct ?? 0, l.TaxPct ?? 0);

        _db.SalesOrders.Add(order);
        await _db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(List), null, await ProjectDtoAsync(order.Id, ct));
    }

    private async Task<SalesOrderDto> ProjectDtoAsync(Guid id, CancellationToken ct)
    {
        return await (
            from o in _db.SalesOrders.AsNoTracking()
            join c in _db.Customers on o.CustomerId equals c.Id
            join w in _db.Warehouses on o.WarehouseId equals w.Id
            where o.Id == id
            select new SalesOrderDto(
                o.Id, o.OrderNo, o.Status.ToString(), o.TotalAmount, o.Currency,
                o.OrderDate, c.Name, c.Code, w.Code)).FirstAsync(ct);
    }

    [HttpPost("{id:guid}/confirm")]
    [HasPermission("sales.orders.confirm")]
    public async Task<IActionResult> Confirm(Guid id, CancellationToken ct)
    {
        var order = await _db.SalesOrders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == id, ct);
        if (order is null) return NotFound();
        order.Confirm();
        await _db.SaveChangesAsync(ct);
        return Ok(new { order.Id, status = order.Status.ToString() });
    }

    [HttpPost("{id:guid}/cancel")]
    [HasPermission("sales.orders.cancel")]
    public async Task<IActionResult> Cancel(Guid id, CancellationToken ct)
    {
        var order = await _db.SalesOrders.FirstOrDefaultAsync(o => o.Id == id, ct);
        if (order is null) return NotFound();
        order.Cancel();
        await _db.SaveChangesAsync(ct);
        return Ok(new { order.Id, status = order.Status.ToString() });
    }
}

[ApiController]
[Route("api/v1/invoices")]
[Authorize]
public sealed class InvoicesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    public InvoicesController(AppDbContext db, ITenantContext tenant) { _db = db; _tenant = tenant; }

    public record InvoiceDto(Guid Id, string InvoiceNo, string Status, decimal Total, decimal Paid, decimal Balance,
        DateTime InvoiceDate, DateTime DueDate, string Currency, string CustomerName, string CustomerCode, string? OrderNo);
    public record InvoiceLineDto(Guid Id, Guid ProductVariantId, string Sku, string ProductName, string UomCode,
        decimal Qty, decimal UnitPrice, decimal DiscountPct, decimal TaxPct, decimal LineTotal);
    public record InvoiceDetailDto(Guid Id, string InvoiceNo, string Status, string Currency,
        DateTime InvoiceDate, DateTime DueDate,
        Guid CustomerId, string CustomerName, string CustomerCode,
        Guid? SalesOrderId, string? OrderNo,
        decimal TotalAmount, decimal AmountPaid, decimal Balance,
        List<InvoiceLineDto> Lines);
    public record RecordPaymentRequest(decimal Amount, string Method);
    public record CreateFromOrderRequest(int? TermDays);

    [HttpGet]
    [HasPermission("billing.invoices.view")]
    public async Task<ActionResult<IEnumerable<InvoiceDto>>> List(
        [FromQuery] string? status, [FromQuery] string? q, [FromQuery] int take = 100, CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, 500);
        var query =
            from i in _db.Invoices.AsNoTracking()
            join c in _db.Customers on i.CustomerId equals c.Id
            join so in _db.SalesOrders.AsNoTracking() on i.SalesOrderId equals so.Id into soj
            from so in soj.DefaultIfEmpty()
            select new { i, c, so };

        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<InvoiceStatus>(status, true, out var s))
            query = query.Where(x => x.i.Status == s);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(x => x.i.InvoiceNo.ToLower().Contains(term)
                || x.c.Name.ToLower().Contains(term)
                || x.c.Code.ToLower().Contains(term));
        }

        return await query.OrderByDescending(x => x.i.InvoiceDate).Take(take)
            .Select(x => new InvoiceDto(
                x.i.Id, x.i.InvoiceNo, x.i.Status.ToString(), x.i.TotalAmount, x.i.AmountPaid,
                x.i.TotalAmount - x.i.AmountPaid,
                x.i.InvoiceDate, x.i.DueDate, x.i.Currency,
                x.c.Name, x.c.Code, x.so != null ? x.so.OrderNo : null))
            .ToListAsync(ct);
    }

    [HttpGet("{id:guid}")]
    [HasPermission("billing.invoices.view")]
    public async Task<ActionResult<InvoiceDetailDto>> GetDetail(Guid id, CancellationToken ct)
    {
        var head = await (
            from i in _db.Invoices.AsNoTracking()
            join c in _db.Customers on i.CustomerId equals c.Id
            join so in _db.SalesOrders.AsNoTracking() on i.SalesOrderId equals so.Id into soj
            from so in soj.DefaultIfEmpty()
            where i.Id == id
            select new { i, c, so }).FirstOrDefaultAsync(ct);
        if (head is null) return NotFound();

        var lines = await (
            from l in _db.InvoiceLines.AsNoTracking()
            join pv in _db.ProductVariants on l.ProductVariantId equals pv.Id
            join p in _db.Products on pv.ProductId equals p.Id
            join u in _db.UnitsOfMeasure on p.BaseUomId equals u.Id
            where l.InvoiceId == id
            select new InvoiceLineDto(
                l.Id, pv.Id, pv.Sku, p.Name, u.Code,
                l.Qty, l.UnitPrice, l.DiscountPct, l.TaxPct, l.LineTotal)).ToListAsync(ct);

        return new InvoiceDetailDto(
            head.i.Id, head.i.InvoiceNo, head.i.Status.ToString(), head.i.Currency,
            head.i.InvoiceDate, head.i.DueDate,
            head.c.Id, head.c.Name, head.c.Code,
            head.i.SalesOrderId, head.so != null ? head.so.OrderNo : null,
            head.i.TotalAmount, head.i.AmountPaid, head.i.TotalAmount - head.i.AmountPaid,
            lines);
    }

    [HttpPost("from-order/{orderId:guid}")]
    [HasPermission("billing.invoices.create")]
    public async Task<ActionResult<InvoiceDetailDto>> CreateFromOrder(Guid orderId, [FromBody] CreateFromOrderRequest? req, CancellationToken ct)
    {
        var order = await _db.SalesOrders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == orderId, ct);
        if (order is null) return NotFound(new { code = "ORDER_NOT_FOUND" });
        if (order.Status is SalesOrderStatus.Draft or SalesOrderStatus.Cancelled)
            return BadRequest(new { code = "ORDER_NOT_CONFIRMED", detail = "Order must be confirmed before invoicing" });

        var existing = await _db.Invoices.FirstOrDefaultAsync(i => i.SalesOrderId == orderId && i.Status != InvoiceStatus.Void, ct);
        if (existing is not null)
            return Conflict(new { code = "ALREADY_INVOICED", detail = $"Order already has invoice {existing.InvoiceNo}", invoiceId = existing.Id });

        var customer = await _db.Customers.FirstAsync(c => c.Id == order.CustomerId, ct);
        var termDays = req?.TermDays ?? customer.PaymentTermDays;

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var invoiceNo = $"INV-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}";
        var invoice = Invoice.Create(_tenant.Id, invoiceNo, order.CustomerId, order.Id, termDays, order.Currency);
        foreach (var l in order.Lines)
            invoice.AddLine(l.ProductVariantId, l.Qty, l.UnitPrice, l.DiscountPct, l.TaxPct);

        _db.Invoices.Add(invoice);
        order.MarkInvoiced();
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return await GetDetail(invoice.Id, ct);
    }

    [HttpPost("{id:guid}/post")]
    [HasPermission("billing.invoices.create")]
    public async Task<IActionResult> Post(Guid id, CancellationToken ct)
    {
        var invoice = await _db.Invoices.Include(i => i.Lines).FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invoice is null) return NotFound();
        invoice.Post();
        await _db.SaveChangesAsync(ct);
        return Ok(new { invoice.Id, status = invoice.Status.ToString() });
    }

    [HttpPost("{id:guid}/void")]
    [HasPermission("billing.invoices.void")]
    public async Task<IActionResult> VoidInvoice(Guid id, CancellationToken ct)
    {
        var invoice = await _db.Invoices.FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invoice is null) return NotFound();
        invoice.Void();
        await _db.SaveChangesAsync(ct);
        return Ok(new { invoice.Id, status = invoice.Status.ToString() });
    }

    [HttpPost("{id:guid}/payments")]
    [HasPermission("billing.payments.record")]
    public async Task<IActionResult> RecordPayment(Guid id, [FromBody] RecordPaymentRequest req,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey, CancellationToken ct)
    {
        var invoice = await _db.Invoices.FirstOrDefaultAsync(i => i.Id == id, ct);
        if (invoice is null) return NotFound();
        if (!Enum.TryParse<PaymentMethod>(req.Method, true, out var method))
            return BadRequest(new { code = "UNKNOWN_METHOD" });

        if (!string.IsNullOrEmpty(idempotencyKey))
        {
            var existing = await _db.Payments.FirstOrDefaultAsync(p => p.IdempotencyKey == idempotencyKey, ct);
            if (existing is not null) return Ok(new { paymentId = existing.Id });
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        invoice.RecordPayment(req.Amount);
        var payment = Payment.Create(_tenant.Id, invoice.CustomerId, req.Amount, method, invoice.Currency, idempotencyKey);
        payment.AllocateTo(invoice.Id, req.Amount);
        _db.Payments.Add(payment);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { paymentId = payment.Id, invoiceStatus = invoice.Status.ToString(), balance = invoice.Balance });
    }
}
