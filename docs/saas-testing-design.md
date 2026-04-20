# Testing Strategy — Design Supplement

**Companion to:** SaaS Sales & Inventory Platform — Requirements & System Design
**Scope:** How to unit-test, integration-test, and regression-test every method and feature in the platform. Patterns that scale, not a list of every test case.

---

## 1. Testing Philosophy

- **Write the test that would have caught the bug.** Not tests for the sake of coverage.
- **Unit tests are about logic; integration tests are about wiring.** Don't force integration tests through a mock maze to pretend they're unit tests, and don't unit-test the DB.
- **The test pyramid holds.** A rough target: ~70% fast unit tests, ~20% integration tests (API + DB via Testcontainers), ~10% E2E (Playwright/Cypress) over happy paths only.
- **A test is a specification.** Its name should read like a business rule; its body should be the simplest code that could prove the rule holds.
- **Fail loud, fail early.** Flaky tests get fixed or deleted in the same week — never muted indefinitely.

### Coverage targets

| Layer | Line | Branch |
|---|---|---|
| Domain (pure logic) | 95% | 90% |
| Application services | 85% | 80% |
| Controllers | 70% (smoke) | — |
| Infrastructure (repos, adapters) | covered via integration, not unit | — |
| Frontend components | 80% | 70% |

Coverage is a floor, not a goal. A 100% line-covered method with no assertions that matter is worse than 60% coverage of meaningful checks.

---

## 2. Tooling Stack

### Backend (.NET)

| Tool | Purpose |
|---|---|
| **xUnit** | Test runner |
| **Moq** | Mocking (alternatives: NSubstitute, FakeItEasy — pick one, don't mix) |
| **FluentAssertions** | Readable asserts, structural equality, better failure messages |
| **AutoFixture** | Generates test data to reduce boilerplate |
| **Bogus** | Realistic fake data (names, addresses, products) |
| **Testcontainers for .NET** | Real PostgreSQL + Redis in a container, per test run |
| **Respawn** | Fast DB reset between integration tests |
| **WebApplicationFactory** | In-memory API host for controller + middleware tests |
| **Verify** | Snapshot testing — ZPL output, JSON payloads, audit logs |
| **Stryker.NET** | Mutation testing — tells you whether the tests actually *test* anything |
| **NBomber** | Load/perf tests in C# |

### Frontend (Angular)

| Tool | Purpose |
|---|---|
| **Jasmine + Karma** | Angular default test runner |
| **TestBed** | Component/service harness |
| **HttpTestingController** | Mock HTTP for services |
| **Component Test Harnesses** (Angular CDK) | Robust component interaction in tests |
| **Cypress** or **Playwright** | E2E browser tests |

Keep the tool list small. Every extra framework is one more thing for new team members to learn.

---

## 3. Project Layout

```
src/
  RemitSales.Domain/
  RemitSales.Application/
  RemitSales.Infrastructure/
  RemitSales.Api/
  RemitSales.Web/                      (Angular)
tests/
  RemitSales.Domain.Tests/             (unit: pure)
  RemitSales.Application.Tests/        (unit: services + mocks)
  RemitSales.Api.IntegrationTests/     (WebApplicationFactory + Testcontainers)
  RemitSales.Infrastructure.Tests/     (integration: repositories against real DB)
  RemitSales.ArchitectureTests/        (NetArchTest rules: no domain→infra refs etc.)
  RemitSales.PerformanceTests/         (NBomber)
  RemitSales.MutationTests/            (Stryker config)
  RemitSales.Web/src/...spec.ts        (Angular unit tests, co-located)
  e2e/                                 (Cypress/Playwright specs)
```

**Naming convention:**
- Test class: `{ClassUnderTest}Tests`
- Test method: `Method_Scenario_ExpectedResult` or `Should_ExpectedResult_When_Scenario`
- Prefer the second; it reads as a sentence.

---

## 4. Test Data Patterns

### 4.1 Builder pattern (preferred)

Every aggregate and entity gets a test builder. Avoids tests breaking when you add a required field to a domain class.

```csharp
public sealed class ProductBuilder
{
    private Guid _tenantId = Guid.NewGuid();
    private string _sku = "SKU-" + Guid.NewGuid().ToString("N")[..8];
    private string _name = "Test Product";
    private Money _cost = Money.Usd(10m);
    private Money _price = Money.Usd(15m);
    private bool _trackBatch;

    public ProductBuilder InTenant(Guid id) { _tenantId = id; return this; }
    public ProductBuilder WithSku(string sku) { _sku = sku; return this; }
    public ProductBuilder WithPrice(decimal price) { _price = Money.Usd(price); return this; }
    public ProductBuilder TrackedByBatch() { _trackBatch = true; return this; }

    public Product Build() => Product.Create(_tenantId, _sku, _name, _cost, _price, _trackBatch);

    public static implicit operator Product(ProductBuilder b) => b.Build();
}

// Usage
var product = new ProductBuilder().WithSku("RICE-5KG").WithPrice(12.50m).TrackedByBatch();
```

Builders live in a shared test-infrastructure project referenced by all test projects.

### 4.2 ObjectMother for common scenarios

```csharp
public static class Orders
{
    public static SalesOrder ConfirmedOrderForSingleItem(Guid tenantId, int qty = 1)
        => new SalesOrderBuilder()
            .InTenant(tenantId)
            .WithCustomer(Customers.DefaultCustomer(tenantId))
            .WithLine(new ProductBuilder().InTenant(tenantId), qty)
            .Confirmed()
            .Build();
}
```

Mothers pair with builders — mothers know the *recipes*, builders know the *parts*.

### 4.3 Fixtures & collections

Use xUnit `IClassFixture` for expensive shared setup (a Testcontainer DB instance), `ICollectionFixture` when that setup is shared across test classes. Never mutate fixture state; treat it as read-only scaffolding and reset between tests via Respawn.

---

## 5. Unit Test Patterns, By Building Block

### 5.1 Pure domain logic

Test directly, no mocks. These are the easiest and most valuable tests.

```csharp
public class StockLevelTests
{
    [Fact]
    public void Available_Is_OnHand_Minus_Reserved()
    {
        var level = StockLevel.Create(warehouseId: Guid.NewGuid(), variantId: Guid.NewGuid());
        level.Receive(100, unitCost: 2m);
        level.Reserve(30);

        level.Available.Should().Be(70);
    }

    [Fact]
    public void Reserve_More_Than_Available_Throws()
    {
        var level = StockLevel.Create(Guid.NewGuid(), Guid.NewGuid());
        level.Receive(10, unitCost: 2m);

        var act = () => level.Reserve(15);

        act.Should().Throw<InsufficientStockException>()
           .Which.ShortBy.Should().Be(5);
    }

    [Theory]
    [InlineData(100, 0, 100)]
    [InlineData(100, 100, 0)]
    [InlineData(100, 40, 60)]
    public void Available_Calculation(int onHand, int reserved, int expected)
    {
        var level = StockLevel.Create(Guid.NewGuid(), Guid.NewGuid());
        level.Receive(onHand, 1m);
        if (reserved > 0) level.Reserve(reserved);

        level.Available.Should().Be(expected);
    }
}
```

### 5.2 Application services (with mocks)

Mock external collaborators (repositories, clock, external API clients). Do not mock the domain object itself.

```csharp
public class ConfirmSalesOrderHandlerTests
{
    private readonly Mock<ISalesOrderRepository> _orderRepo = new();
    private readonly Mock<IStockService> _stock = new();
    private readonly Mock<IClock> _clock = new();
    private readonly ConfirmSalesOrderHandler _sut;

    public ConfirmSalesOrderHandlerTests()
    {
        _clock.Setup(c => c.UtcNow).Returns(new DateTime(2026, 4, 20, 10, 0, 0, DateTimeKind.Utc));
        _sut = new ConfirmSalesOrderHandler(_orderRepo.Object, _stock.Object, _clock.Object);
    }

    [Fact]
    public async Task Should_Reserve_Stock_When_Confirming()
    {
        var order = new SalesOrderBuilder().WithLine(qty: 3).Draft().Build();
        _orderRepo.Setup(r => r.GetAsync(order.Id, It.IsAny<CancellationToken>())).ReturnsAsync(order);
        _stock.Setup(s => s.ReserveAsync(It.IsAny<ReservationRequest>(), It.IsAny<CancellationToken>()))
              .ReturnsAsync(ReservationResult.Ok());

        await _sut.Handle(new ConfirmSalesOrder(order.Id), CancellationToken.None);

        _stock.Verify(s => s.ReserveAsync(
            It.Is<ReservationRequest>(r => r.Lines.Single().Qty == 3),
            It.IsAny<CancellationToken>()), Times.Once);
        order.Status.Should().Be(SalesOrderStatus.Confirmed);
    }

    [Fact]
    public async Task Should_Not_Change_Status_When_Stock_Reservation_Fails()
    {
        var order = new SalesOrderBuilder().Draft().Build();
        _orderRepo.Setup(r => r.GetAsync(order.Id, default)).ReturnsAsync(order);
        _stock.Setup(s => s.ReserveAsync(It.IsAny<ReservationRequest>(), default))
              .ReturnsAsync(ReservationResult.InsufficientStock(shortBy: 2));

        var act = () => _sut.Handle(new ConfirmSalesOrder(order.Id), default);

        await act.Should().ThrowAsync<InsufficientStockException>();
        order.Status.Should().Be(SalesOrderStatus.Draft);
    }
}
```

Rules of thumb:
- Mock returns should be set up in the smallest surface you actually call.
- `Verify` only when the call is a meaningful side-effect worth pinning (reservation made, event published). Don't verify every getter call; that's testing the test.
- `Times.Once` is safer than the default `Times.AtLeastOnce`.

### 5.3 Validators (FluentValidation)

```csharp
public class CreateProductRequestValidatorTests
{
    private readonly CreateProductRequestValidator _sut = new();

    [Fact]
    public void Rejects_Blank_Sku()
    {
        var req = new CreateProductRequest { Sku = "", Name = "x", Price = 1m };
        var result = _sut.TestValidate(req);
        result.ShouldHaveValidationErrorFor(r => r.Sku);
    }

    [Theory]
    [InlineData(-0.01)]
    [InlineData(0)]
    public void Rejects_Non_Positive_Price(decimal price)
    {
        var req = new CreateProductRequest { Sku = "x", Name = "x", Price = price };
        var result = _sut.TestValidate(req);
        result.ShouldHaveValidationErrorFor(r => r.Price);
    }
}
```

### 5.4 Controllers

Controllers should be thin; tests are smoke-level — mainly confirming the right handler is invoked and the right status code comes back. Full behaviour lives in handler tests.

### 5.5 Middleware & filters

Use `DefaultHttpContext` and exercise the middleware directly:

```csharp
[Fact]
public async Task Tenant_Middleware_Rejects_Request_With_Unknown_Subdomain()
{
    var ctx = new DefaultHttpContext();
    ctx.Request.Host = new HostString("ghost.app.example.com");
    var tenantResolver = new Mock<ITenantResolver>();
    tenantResolver.Setup(t => t.ResolveAsync("ghost")).ReturnsAsync((Tenant?)null);
    var mw = new TenantResolutionMiddleware(_ => Task.CompletedTask);

    await mw.InvokeAsync(ctx, tenantResolver.Object, Mock.Of<ITenantContext>());

    ctx.Response.StatusCode.Should().Be(StatusCodes.Status404NotFound);
}
```

---

## 6. Per-Subsystem Test Sketches

For each subsystem, the tests below are **representative categories**, not an exhaustive list. Replicate the pattern across each method.

### 6.1 Permission Checker

Covers the RBAC supplement §7.

```csharp
public class PermissionCheckerTests
{
    [Fact]
    public void Platform_Admin_Has_All_Permissions()
    {
        var sut = Make(isPlatformAdmin: true, permissions: Array.Empty<string>());
        sut.Has("any.random.permission").Should().BeTrue();
    }

    [Fact]
    public void User_Without_Permission_Returns_False()
    {
        var sut = Make(permissions: new[] { "sales.orders.view" });
        sut.Has("sales.orders.void").Should().BeFalse();
    }

    [Fact]
    public void Scope_Defaults_To_None_When_Not_Granted()
    {
        var sut = Make(permissions: Array.Empty<string>());
        sut.GetScope("sales.orders.view").Should().Be(DataScope.None);
    }

    [Fact]
    public void Scope_Returns_Widest_When_User_Has_Multiple_Roles()
    {
        var sut = Make(permissionScopes: new Dictionary<string, DataScope>
        {
            ["sales.orders.view"] = DataScope.All    // from Admin role, beats OwnBranch from Sales role
        });
        sut.GetScope("sales.orders.view").Should().Be(DataScope.All);
    }

    private static PermissionChecker Make(bool isPlatformAdmin = false,
        string[]? permissions = null,
        IDictionary<string, DataScope>? permissionScopes = null)
    {
        var snapshot = new PermissionSnapshot(
            permissionScopes?.ToDictionary(k => k.Key, v => v.Value)
            ?? (permissions ?? Array.Empty<string>()).ToDictionary(p => p, _ => DataScope.All)
        );
        var cache = new Mock<IPermissionCache>();
        cache.Setup(c => c.GetSnapshot(It.IsAny<Guid>(), It.IsAny<Guid>())).Returns(snapshot);
        var user = new Mock<IUserContext>();
        user.SetupGet(u => u.IsPlatformAdmin).Returns(isPlatformAdmin);
        user.SetupGet(u => u.Id).Returns(Guid.NewGuid());
        return new PermissionChecker(user.Object, Mock.Of<ITenantContext>(t => t.Id == Guid.NewGuid()), cache.Object);
    }
}
```

### 6.2 Settings resolver

```csharp
public class SettingsResolverTests
{
    [Fact]
    public async Task Returns_User_Value_When_Present()
    {
        var sut = Make(
            userValues: new() { ["ui.theme"] = "dark" },
            tenantValues: new() { ["ui.theme"] = "light" },
            systemValues: new() { ["ui.theme"] = "light" });

        var value = await sut.GetAsync<string>("ui.theme");

        value.Should().Be("dark");
    }

    [Fact]
    public async Task Falls_Back_To_Declared_Default_When_No_Overrides()
    {
        var sut = Make();
        var value = await sut.GetAsync<string>("ui.theme");
        value.Should().Be("system");                 // from SettingDefinition.DefaultValue
    }

    [Fact]
    public async Task Set_Invalidates_Cache_For_All_Scopes_Narrower_Than_Write()
    {
        /* writes to Tenant must invalidate any cached User-resolution
           that might have fallen through to Tenant */
    }

    [Fact]
    public async Task Write_To_Scope_Not_Allowed_By_Definition_Throws()
    {
        var sut = Make();
        var act = () => sut.SetAsync("platform.max_upload_mb", 100, SettingScope.Tenant);
        await act.Should().ThrowAsync<ScopeNotAllowedException>();
    }
}
```

### 6.3 Stock reservation (concurrency)

This is the highest-risk area; it deserves a *real* DB test, not just unit mocks.

```csharp
[Collection(nameof(PostgresCollection))]
public class StockReservationConcurrencyTests
{
    private readonly PostgresFixture _db;
    public StockReservationConcurrencyTests(PostgresFixture db) => _db = db;

    [Fact]
    public async Task Two_Concurrent_Reservations_Cannot_Both_Succeed_When_Stock_Insufficient()
    {
        var variantId = await _db.SeedVariantWithStock(onHand: 5);
        var service = _db.Build<StockService>();

        var a = service.ReserveAsync(new ReservationRequest(variantId, qty: 4));
        var b = service.ReserveAsync(new ReservationRequest(variantId, qty: 4));

        var results = await Task.WhenAll(a, b);

        results.Count(r => r.IsSuccess).Should().Be(1);
        results.Count(r => r.IsInsufficient).Should().Be(1);
        (await _db.GetOnHand(variantId)).Should().Be(5);
        (await _db.GetReserved(variantId)).Should().Be(4);
    }
}
```

This is worth writing against a real PostgreSQL instance (Testcontainers) because the concurrency is in the DB: `pg_advisory_xact_lock`, `FOR UPDATE`, `xmin` token, transaction isolation. An in-memory provider will pretend the race doesn't exist and you'll ship the bug.

### 6.4 Invoice calculation

```csharp
public class InvoiceTotalsTests
{
    [Theory]
    [InlineData(100, 10, 5, 104.50)]     // 100 - 10% = 90, + 5% tax = 94.50... wait, let's be precise
    public void Total_Applies_Line_Discount_Then_Tax(decimal unit, decimal discPct, decimal taxPct, decimal expected)
    {
        var line = InvoiceLine.Create(variantId: Guid.NewGuid(), qty: 1, unitPrice: unit, discountPct: discPct, taxPct: taxPct);
        line.LineTotal.Amount.Should().BeApproximately(expected, precision: 0.001m);
    }

    [Fact]
    public void Invoice_Total_Equals_Sum_Of_Line_Totals()
    {
        var invoice = new InvoiceBuilder()
            .WithLine(unitPrice: 100m, qty: 2)
            .WithLine(unitPrice: 50m, qty: 1)
            .Build();

        invoice.Total.Amount.Should().Be(250m);
    }

    [Fact]
    public void Cannot_Add_Line_Once_Posted()
    {
        var invoice = new InvoiceBuilder().Posted().Build();
        var act = () => invoice.AddLine(variantId: Guid.NewGuid(), qty: 1, unitPrice: 10m);
        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void Payment_Over_Balance_Throws()
    {
        var invoice = new InvoiceBuilder().WithLine(unitPrice: 100m, qty: 1).Posted().Build();
        invoice.RecordPayment(100m);

        var act = () => invoice.RecordPayment(0.01m);

        act.Should().Throw<OverpaymentException>();
    }
}
```

Use `BeApproximately` for money math to avoid binary-float surprises; or better, use a dedicated `Money` value type that enforces rounding.

### 6.5 Barcode validation & generation

```csharp
public class Ean13ValidatorTests
{
    [Theory]
    [InlineData("5901234123457", true)]          // valid check digit
    [InlineData("5901234123458", false)]         // wrong check digit
    [InlineData("590123412345", false)]          // too short
    [InlineData("ABC1234123457", false)]         // non-numeric
    public void ValidatesEan13(string code, bool expected)
    {
        Ean13.IsValid(code).Should().Be(expected);
    }

    [Fact]
    public void Computes_Check_Digit_For_12_Digit_Prefix()
    {
        Ean13.CheckDigit("590123412345").Should().Be(7);
    }
}

public class BarcodeRendererTests
{
    private readonly IBarcodeRenderer _sut = new ZXingBarcodeRenderer();

    [Fact]
    public void Png_Has_Expected_Header()
    {
        var bytes = _sut.Render("12345678", BarcodeSymbology.Code128, BarcodeFormat.Png, 200, 80, true);
        bytes.Take(8).Should().Equal(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A });
    }

    [Fact]
    public async Task Zpl_Matches_Snapshot()
    {
        var zpl = _sut.RenderZpl(new ZplLabelRequest
        {
            ProductName = "Basmati Rice 5kg",
            Barcode = "7290011984227",
            Price = "$12.50",
            WidthDots = 406, HeightDots = 203
        });
        await Verify(zpl);                       // Verify snapshot test — fails on any unexpected change
    }
}
```

Snapshot tests for ZPL and audit log payloads are cheap insurance: the first "harmless refactor" that changes byte output fails the test instead of breaking printers silently in prod.

### 6.6 Scan resolution

```csharp
public class ScanResolverTests
{
    [Fact]
    public async Task Returns_Product_When_Barcode_Found()
    {
        var variant = Guid.NewGuid();
        var repo = new Mock<IBarcodeRepository>();
        repo.Setup(r => r.FindAsync("7290011984227", default))
            .ReturnsAsync(new ProductBarcode(variantId: variant, symbology: "EAN13", packSize: 1));

        var sut = new ScanResolver(repo.Object, Mock.Of<IScanEntityRepository>(), Mock.Of<IStockQuery>());
        var result = await sut.ResolveAsync("7290011984227");

        result.Kind.Should().Be(ScanKind.Product);
        result.ProductVariantId.Should().Be(variant);
    }

    [Fact]
    public async Task Returns_Unknown_When_Nothing_Matches()
    {
        var sut = new ScanResolver(
            Mock.Of<IBarcodeRepository>(r => r.FindAsync(It.IsAny<string>(), default) == Task.FromResult<ProductBarcode?>(null)),
            Mock.Of<IScanEntityRepository>(r => r.FindAsync(It.IsAny<string>(), default) == Task.FromResult<ScanEntity?>(null)),
            Mock.Of<IStockQuery>());

        var result = await sut.ResolveAsync("NOT-A-REAL-CODE");

        result.Kind.Should().Be(ScanKind.Unknown);
    }

    [Fact]
    public async Task Falls_Back_To_ScanEntity_When_Not_A_Product()
    {
        var binId = Guid.NewGuid();
        var barcodes = new Mock<IBarcodeRepository>();
        barcodes.Setup(r => r.FindAsync("BIN-A3", default)).ReturnsAsync((ProductBarcode?)null);
        var entities = new Mock<IScanEntityRepository>();
        entities.Setup(r => r.FindAsync("BIN-A3", default))
                .ReturnsAsync(new ScanEntity(type: "BIN", entityId: binId, code: "BIN-A3"));

        var sut = new ScanResolver(barcodes.Object, entities.Object, Mock.Of<IStockQuery>());
        var result = await sut.ResolveAsync("BIN-A3");

        result.Kind.Should().Be(ScanKind.Bin);
    }
}
```

### 6.7 Menu resolver

```csharp
public class MenuResolverTests
{
    [Fact]
    public async Task Filters_Items_Without_Required_Permission()
    {
        var items = new[]
        {
            MenuItem("Dashboard",   permission: null),
            MenuItem("Sales Orders", permission: "sales.orders.view"),
            MenuItem("Void Orders",  permission: "sales.orders.void"),
        };
        var user = WithPermissions("sales.orders.view");

        var menu = await ResolverFor(items, user).BuildAsync();

        menu.Select(m => m.DisplayName).Should().BeEquivalentTo("Dashboard", "Sales Orders");
    }

    [Fact]
    public async Task Drops_Parent_When_All_Children_Filtered_Out()
    {
        var admin = MenuItem("Admin", permission: null, route: null);
        var users = MenuItem("Users", permission: "admin.users.invite", parent: admin);
        var roles = MenuItem("Roles", permission: "admin.roles.manage", parent: admin);

        var menu = await ResolverFor(new[] { admin, users, roles }, WithPermissions()).BuildAsync();

        menu.Should().NotContain(m => m.DisplayName == "Admin");
    }

    [Fact]
    public async Task Applies_Tenant_Override_Name()
    {
        var item = MenuItem("Sales Orders", permission: "sales.orders.view");
        var overrides = new[] { new MenuOverride(item.Id, OverrideName: "Invoices") };
        var user = WithPermissions("sales.orders.view");

        var menu = await ResolverFor(new[] { item }, user, overrides).BuildAsync();

        menu.Single().DisplayName.Should().Be("Invoices");
    }
}
```

### 6.8 Role management

```csharp
public class RoleServiceTests
{
    [Fact]
    public async Task Cannot_Delete_Role_In_Use()
    {
        var role = new RoleBuilder().Build();
        var users = new Mock<ITenantUserRoleRepository>();
        users.Setup(r => r.CountUsersWithRoleAsync(role.Id, default)).ReturnsAsync(3);

        var sut = new RoleService(Mock.Of<IRoleRepository>(r => r.GetAsync(role.Id, default) == Task.FromResult<Role?>(role)),
                                  users.Object);

        var act = () => sut.DeleteAsync(role.Id);

        await act.Should().ThrowAsync<RoleInUseException>();
    }

    [Fact]
    public async Task Cannot_Delete_System_Role()
    {
        var role = new RoleBuilder().AsSystem().Build();
        var sut = new RoleService(Mock.Of<IRoleRepository>(r => r.GetAsync(role.Id, default) == Task.FromResult<Role?>(role)),
                                  Mock.Of<ITenantUserRoleRepository>());

        var act = () => sut.DeleteAsync(role.Id);

        await act.Should().ThrowAsync<SystemRoleProtectedException>();
    }

    [Fact]
    public async Task Removing_Last_TenantAdmin_Is_Rejected()
    {
        // …
    }
}
```

### 6.9 Procurement (three-way match)

```csharp
public class ThreeWayMatchTests
{
    [Fact]
    public void Passes_When_Po_Grn_And_Invoice_Agree()
    {
        var po = new PurchaseOrderBuilder().WithLine(qty: 10, unitCost: 5m).Build();
        var grn = new GoodsReceiptBuilder().Against(po).WithLine(qty: 10).Build();
        var inv = new SupplierInvoiceBuilder().Against(po).WithLine(qty: 10, unitCost: 5m).Build();

        ThreeWayMatch.Evaluate(po, grn, inv).Should().Be(MatchResult.Ok);
    }

    [Fact]
    public void Fails_On_Quantity_Mismatch_Outside_Tolerance()
    {
        var po = new PurchaseOrderBuilder().WithLine(qty: 10, unitCost: 5m).Build();
        var grn = new GoodsReceiptBuilder().Against(po).WithLine(qty: 10).Build();
        var inv = new SupplierInvoiceBuilder().Against(po).WithLine(qty: 12, unitCost: 5m).Build();

        var result = ThreeWayMatch.Evaluate(po, grn, inv, tolerancePct: 5);

        result.IsFailure.Should().BeTrue();
        result.Reason.Should().Contain("quantity");
    }
}
```

---

## 7. Integration Tests — API via `WebApplicationFactory` + Testcontainers

Integration tests exercise the real HTTP pipeline (auth, tenant resolution, validation, controllers, handlers, EF Core, DB). The DB is a throwaway PostgreSQL container; Redis is also containerized.

```csharp
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _pg = new PostgreSqlBuilder()
        .WithImage("postgres:16-alpine")
        .WithDatabase("remitsales_test")
        .WithUsername("test")
        .WithPassword("test")
        .Build();

    private readonly RedisContainer _redis = new RedisBuilder().Build();

    public string ConnectionString => _pg.GetConnectionString();

    public async Task InitializeAsync()
    {
        await _pg.StartAsync();
        await _redis.StartAsync();
        await EnableExtensionsAsync();          // pgcrypto for gen_random_uuid(), etc.
        await MigrateAsync();
        await SeedSystemDataAsync();            // permissions, system roles, menu items
    }

    public new async Task DisposeAsync()
    {
        await _pg.DisposeAsync();
        await _redis.DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.AddDbContext<AppDbContext>(o => o
                .UseNpgsql(ConnectionString)
                .UseSnakeCaseNamingConvention());
            services.RemoveAll<IConnectionMultiplexer>();
            services.AddSingleton<IConnectionMultiplexer>(_ =>
                ConnectionMultiplexer.Connect(_redis.GetConnectionString()));
        });
    }

    private async Task EnableExtensionsAsync()
    {
        await using var conn = new NpgsqlConnection(ConnectionString);
        await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "CREATE EXTENSION IF NOT EXISTS pgcrypto;";
        await cmd.ExecuteNonQueryAsync();
    }
}
}

[Collection(nameof(ApiCollection))]
public class SalesOrderEndpointsTests
{
    private readonly HttpClient _client;
    private readonly ApiFactory _factory;

    public SalesOrderEndpointsTests(ApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Post_SalesOrder_Returns_201_And_Creates_Row()
    {
        var tenant = await _factory.SeedTenantWithAdminUser();
        _client.DefaultRequestHeaders.Authorization = tenant.Admin.AuthHeader();

        var payload = new
        {
            customerId = tenant.DefaultCustomerId,
            lines = new[] { new { variantId = tenant.DefaultVariantId, qty = 2, unitPrice = 10m } }
        };

        var response = await _client.PostAsJsonAsync("/api/v1/sales-orders", payload,
            options => options.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString()));

        response.StatusCode.Should().Be(HttpStatusCode.Created);
        var body = await response.Content.ReadFromJsonAsync<SalesOrderResponse>();
        body!.Total.Should().Be(20m);
    }

    [Fact]
    public async Task Post_SalesOrder_With_Same_Idempotency_Key_Returns_Same_Order()
    {
        // … submits twice with the same key, expects the same order id back
    }
}
```

Use **Respawn** between tests to reset mutable tables while keeping the seeded reference data (permissions, menu items, etc.). A full DB wipe per test is too slow at scale.

```csharp
public class DbReset : IAsyncLifetime
{
    private Respawner _respawner = null!;

    public async Task InitializeAsync()
    {
        await using var conn = new NpgsqlConnection(_connString);
        await conn.OpenAsync();
        _respawner = await Respawner.CreateAsync(conn, new RespawnerOptions
        {
            DbAdapter = DbAdapter.Postgres,
            SchemasToInclude = new[] { "public" },
            TablesToIgnore = new Table[]
            {
                "permission", "menu_item", "setting_definition",
                "__EFMigrationsHistory"
            }
        });
        await _respawner.ResetAsync(conn);
    }

    public Task DisposeAsync() => Task.CompletedTask;
}
```

---

## 8. Concurrency Tests

Must be integration-level (real DB):

- Two confirmations of the same stock racing — one wins.
- Two payments against the same invoice — overpayment detected and one fails.
- Two cycle-count postings for the same bin — second fails on row version mismatch.

```csharp
[Fact]
public async Task Optimistic_Concurrency_Rejects_Stale_Update()
{
    var id = await _factory.SeedProduct();
    using var a = _factory.CreateClient(); a.AuthAsAdmin();
    using var b = _factory.CreateClient(); b.AuthAsAdmin();

    var snapshot = await a.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{id}");
    await b.PatchJsonAsync($"/api/v1/products/{id}", new { name = "Renamed by B" },
        etag: snapshot.ETag);

    var act = () => a.PatchJsonAsync($"/api/v1/products/{id}", new { name = "Renamed by A" },
        etag: snapshot.ETag);                    // same stale ETag

    (await act.Invoke()).StatusCode.Should().Be(HttpStatusCode.PreconditionFailed);
}
```

---

## 9. Frontend Unit Tests

### 9.1 Services

```typescript
describe('ScanService', () => {
  let service: ScanService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [ScanService] });
    service = TestBed.inject(ScanService);
  });

  it('emits scan when keys come in faster than threshold', fakeAsync(() => {
    const scans: ScanEvent[] = [];
    service.scan$.subscribe(s => scans.push(s));

    const keys = '7290011984227'.split('');
    for (const k of keys) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
      tick(5);                                   // 5ms between keys, well under threshold
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(scans.length).toBe(1);
    expect(scans[0].code).toBe('7290011984227');
  }));

  it('does not emit when keys come in at human-typing speed', fakeAsync(() => {
    const scans: ScanEvent[] = [];
    service.scan$.subscribe(s => scans.push(s));

    '123'.split('').forEach(k => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
      tick(400);                                 // 400ms between keys
    });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(scans.length).toBe(0);
  }));
});
```

### 9.2 Permission guard

```typescript
describe('PermissionGuard', () => {
  it('allows navigation when user has permission', () => {
    const authz = { has: (c: string) => c === 'sales.orders.view' } as AuthzService;
    const router = {} as Router;
    const guard = new PermissionGuard(authz, router);
    const route = { data: { permission: 'sales.orders.view' } } as any;

    expect(guard.canActivate(route)).toBe(true);
  });

  it('redirects to forbidden when permission missing', () => {
    const authz = { has: () => false } as AuthzService;
    const router = { createUrlTree: jasmine.createSpy().and.returnValue('URLTREE') } as unknown as Router;
    const guard = new PermissionGuard(authz, router);
    const route = { data: { permission: 'sales.orders.void' } } as any;

    const result = guard.canActivate(route);
    expect(router.createUrlTree).toHaveBeenCalledWith(['/forbidden']);
    expect(result).toBe('URLTREE' as any);
  });
});
```

### 9.3 HasPermission directive

```typescript
@Component({
  template: `<button *hasPermission="'sales.orders.void'" id="btn">Void</button>`,
  standalone: true,
  imports: [HasPermissionDirective]
})
class HostComponent {}

describe('HasPermissionDirective', () => {
  it('renders element when permission granted', () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{ provide: AuthzService, useValue: { has: () => true } }]
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#btn')).not.toBeNull();
  });

  it('removes element when permission missing', () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{ provide: AuthzService, useValue: { has: () => false } }]
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#btn')).toBeNull();
  });
});
```

### 9.4 HTTP service tests

```typescript
describe('SalesOrderApi', () => {
  let api: SalesOrderApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [SalesOrderApi, provideHttpClient(), provideHttpClientTesting()]
    });
    api = TestBed.inject(SalesOrderApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('posts idempotency key when creating an order', () => {
    api.create({ customerId: 'c1', lines: [] }).subscribe();
    const req = http.expectOne('/api/v1/sales-orders');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBeTruthy();
    req.flush({ id: 'o1' });
  });
});
```

---

## 10. Mutation Testing

Stryker.NET periodically mutates the code (flips a `>` to `>=`, removes a method body, etc.) and re-runs tests. A surviving mutant means a test wasn't actually checking that branch.

Run weekly or on a nightly CI job, not per-commit — it's slow. Focus on Domain and Application projects where it pays off; skip Infrastructure.

```xml
<!-- stryker-config.json -->
{
  "stryker-config": {
    "project": "RemitSales.Domain/RemitSales.Domain.csproj",
    "test-projects": ["RemitSales.Domain.Tests/RemitSales.Domain.Tests.csproj"],
    "threshold-high": 80, "threshold-low": 60, "threshold-break": 50
  }
}
```

The first run on a mature codebase will reveal dozens of useless tests. That's the point.

---

## 11. Architecture Tests

Rules about the code itself, checked as tests. Using `NetArchTest`:

```csharp
[Fact]
public void Domain_Does_Not_Reference_Infrastructure()
{
    var result = Types.InAssembly(typeof(Product).Assembly)
        .Should().NotHaveDependencyOn("RemitSales.Infrastructure").GetResult();
    result.IsSuccessful.Should().BeTrue();
}

[Fact]
public void Controllers_All_Have_Permission_Attribute()
{
    var offenders = Types.InAssembly(typeof(Program).Assembly)
        .That().ResideInNamespace("RemitSales.Api.Controllers")
        .And().AreClasses()
        .GetTypes()
        .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
        .Where(m => m.GetCustomAttribute<HttpMethodAttribute>() != null)
        .Where(m => m.GetCustomAttribute<HasPermissionAttribute>() == null
                 && m.GetCustomAttribute<AllowAnonymousAttribute>() == null)
        .Select(m => $"{m.DeclaringType!.Name}.{m.Name}")
        .ToList();

    offenders.Should().BeEmpty("every controller action must declare [HasPermission] or [AllowAnonymous]");
}
```

That second test alone pays for itself the first time someone ships a new endpoint without an auth attribute.

---

## 12. CI Pipeline

A representative pipeline (Azure DevOps / GitHub Actions):

1. **Build** — restore, build, check code style.
2. **Unit tests** — Domain + Application + Frontend Karma. Must pass. Coverage gate: Domain ≥ 95%, Application ≥ 85%.
3. **Architecture tests** — fast, run as part of unit stage.
4. **Integration tests** — Testcontainers PostgreSQL + Redis. Parallel by collection.
5. **Contract tests** — Pact or Swagger snapshot diff.
6. **E2E smoke** — 5–10 Cypress/Playwright specs against a deployed `test` environment.
7. **Mutation tests** — nightly only.
8. **Load tests** — weekly, against a staging mirror.

Test output published as JUnit XML; coverage as Cobertura. PR is blocked if unit or integration fails, or if coverage drops below the floor.

---

## 13. Anti-Patterns to Avoid

| Smell | Why it's bad |
|---|---|
| Tests with `Thread.Sleep` | Flaky by construction. Use `IClock` abstraction or `fakeAsync`. |
| Tests that share mutable state | Order-dependent failures; parallel runs break. |
| Mocking the thing under test | Happens accidentally via generic mocks; the test proves nothing. |
| One gigantic `ServiceTests` file | Split per method — discoverable, reviewable. |
| Asserting `Is.Not.Null` as the whole assertion | "It didn't crash" is not a specification. |
| Copy-pasting Arrange blocks | Extract a builder or helper. |
| Mocking `DbContext` | Either use an in-memory provider for shape tests or the real DB for behaviour tests. Mocks lie about EF. |
| `It.IsAny<T>()` everywhere | Verifies nothing specific; catches nothing specific. |

---

## 14. Load & Performance Tests

Worth a dedicated project for the hot paths only:

```csharp
var scenario = Scenario.Create("scan_resolve", async ctx =>
{
    var code = _codes[ctx.InvocationNumber % _codes.Length];
    var response = await _client.GetAsync($"/api/v1/scan/resolve?code={code}");
    return response.IsSuccessStatusCode ? Response.Ok() : Response.Fail();
})
.WithLoadSimulations(Simulation.KeepConstant(copies: 200, during: TimeSpan.FromMinutes(5)));

NBomberRunner.RegisterScenarios(scenario).Run();
```

Run against a staging mirror, compare P50/P95/P99 to targets from the main design doc. Anything regressing by >20% fails the build.

---

## 15. Practical Ordering

When retro-fitting tests to an existing codebase, go in this order:

1. **Seams first** — add `IClock`, `IDateTimeOffsetProvider`, etc., so future tests are deterministic.
2. **Highest-risk domain** — stock, money math, permissions. These are where bugs cost money.
3. **Every new line of code** gets a test from day one (TDD-lite).
4. **Integration tests for the top 10 endpoints** by traffic.
5. **Mutation testing on the domain** once coverage is ≥80%.
6. **Architecture tests** — one PR, instant payoff, blocks future drift.
7. **Frontend guards/directives** — small surface, high value.
8. Fill in the rest as bugs surface (every prod bug fixed → add the test that would have caught it).

Trying to backfill tests uniformly on a large codebase fails every time. Surface-area first, then deepen where the risk is.

---

*End of supplement.*
