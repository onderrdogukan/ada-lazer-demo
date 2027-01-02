using AdaLazerMetal.Api.Services;
using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class OrdersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly DxfAnalyzerService _dxfAnalyzer;

    public OrdersController(AppDbContext db, DxfAnalyzerService dxfAnalyzer)
    {
        _db = db;
        _dxfAnalyzer = dxfAnalyzer;
    }

    public record OrderItemRequest(int ProductId, int Quantity);

    public record CreateOrderRequest(
        int? CompanyId,
        List<OrderItemRequest>? Items
    );

    public record UpdateOrderStatusRequest(
        OrderStatus Status,
        int? CuttingProgressPercent,
        decimal? TotalAmount = null
    );

    public class CreateDxfOrderForm
    {
        public IFormFile File { get; set; } = null!;
        public int MaterialPriceRuleId { get; set; }
        public int Quantity { get; set; } = 1;
        public bool IsFason { get; set; } = false;
        public string? Notes { get; set; }
        public int? CompanyId { get; set; }
        public decimal? OverrideTotalAmount { get; set; }
    }

    private int? GetCurrentCompanyId()
    {
        var claim = User.FindFirst("CompanyId")?.Value;
        return int.TryParse(claim, out var id) ? id : null;
    }

    private int GetCurrentUserId()
    {
        var claim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        return int.TryParse(claim, out var id) ? id : 0;
    }

    private async Task<string> GenerateNextOrderNoAsync()
    {
        var lastCode = await _db.Orders
            .Where(o => o.OrderNo.StartsWith("ALM-S-"))
            .OrderByDescending(o => o.Id)
            .Select(o => o.OrderNo)
            .FirstOrDefaultAsync();

        var nextNumber = 1;
        if (!string.IsNullOrEmpty(lastCode) &&
            int.TryParse(lastCode.Replace("ALM-S-", ""), out var parsed))
        {
            nextNumber = parsed + 1;
        }

        return $"ALM-S-{nextNumber:D5}";
    }

    private async Task RecalculateQueueAsync()
    {
        var activeOrders = await _db.Orders
            .Where(o => o.Status == OrderStatus.InQueue || o.Status == OrderStatus.Cutting)
            .OrderBy(o => o.QueuePosition ?? int.MaxValue)
            .ThenBy(o => o.CreatedAt)
            .ToListAsync();

        int pos = 1;
        DateTime cursor = DateTime.UtcNow;

        foreach (var o in activeOrders)
        {
            o.QueuePosition = pos++;
            cursor = cursor.AddSeconds(o.EstimatedDurationSeconds);
            o.EstimatedFinishAt = cursor;
        }
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.Orders
            .AsNoTracking()
            .Include(o => o.Company)
            .Include(o => o.Items)
                .ThenInclude(i => i.Product)
                    .ThenInclude(p => p.ProductParts)
                        .ThenInclude(pp => pp.Part)
                            .ThenInclude(pt => pt.Profile)
            .AsQueryable();

        if (User.IsInRole("Customer"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            query = query.Where(o => o.CompanyId == myCompanyId.Value);
        }
        else if (companyId.HasValue)
        {
            query = query.Where(o => o.CompanyId == companyId.Value);
        }

        var orders = await query
            .OrderByDescending(o => o.CreatedAt)
            .Select(o => new
            {
                o.Id,
                o.OrderNo,
                o.CompanyId,
                CompanyName = o.Company.Name,
                Status = o.Status.ToString(),
                o.QueuePosition,
                o.EstimatedDurationSeconds,
                o.EstimatedFinishAt,
                o.CuttingProgressPercent,
                o.CuttingStartedAt,
                o.CreatedAt,
                o.TotalAmount,
                o.IsDxfOrder,
                o.DxfFileName,
                o.DxfMaterialName,
                o.DxfThicknessMm,
                o.DxfIsFason,
                o.DxfQuantity,
                o.DxfCutLengthMeters,
                o.DxfPiercingCount,
                o.DxfEstimatedWeightKg,
                o.Notes,
                TotalQuantity = o.IsDxfOrder ? (o.DxfQuantity ?? 0) : o.Items.Sum(i => i.Quantity),
                TotalPartCount = o.IsDxfOrder ? (o.DxfQuantity ?? 0) : o.Items.Sum(i => i.TotalPartCount),
                EstimatedWeightKg = o.IsDxfOrder
                    ? Math.Round((o.DxfEstimatedWeightKg ?? 0m) * (o.DxfQuantity ?? 1), 2)
                    : Math.Round(
                        o.Items.Sum(i =>
                            i.Quantity * i.Product.ProductParts.Sum(pp =>
                                pp.QuantityPerProduct * (
                                    pp.Part != null && pp.Part.Profile != null && pp.Part.Profile.LengthMm > 0
                                        ? (pp.Part.Profile.UnitWeightKg / pp.Part.Profile.LengthMm) * pp.Part.LengthMm
                                        : 0m
                                )
                            )
                        ), 2),
                Shipment = _db.Shipments
                    .AsNoTracking()
                    .Where(s => s.OrderId == o.Id)
                    .OrderByDescending(s => s.ShippedAt)
                    .Select(s => new
                    {
                        s.Id,
                        s.ShipmentNo,
                        s.NetWeightKg,
                        s.ShippedAt,
                        s.PdfUrl
                    })
                    .FirstOrDefault(),
                Items = o.Items.Select(i => new
                {
                    i.ProductId,
                    i.Product.InternalCode,
                    i.Product.Name,
                    i.Quantity,
                    i.TotalPartCount,
                    i.UnitPrice,
                    i.LineTotal
                }).ToList()
            })
            .ToListAsync();

        return Ok(orders);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateOrderRequest request)
    {
        if (request.Items == null || request.Items.Count == 0)
            return BadRequest(new { message = "Siparişte en az bir ürün olmalıdır." });

        int targetCompanyId;
        if (User.IsInRole("Customer"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            targetCompanyId = myCompanyId.Value;
        }
        else
        {
            if (!request.CompanyId.HasValue)
                return BadRequest(new { message = "Lütfen bir firma seçiniz." });
            targetCompanyId = request.CompanyId.Value;
        }

        if (!await _db.Companies.AnyAsync(c => c.Id == targetCompanyId))
            return NotFound(new { message = "Firma bulunamadı." });

        var orderNo = await GenerateNextOrderNoAsync();

        var order = new Order
        {
            CompanyId = targetCompanyId,
            OrderNo = orderNo,
            Status = OrderStatus.InQueue,
            CuttingProgressPercent = 0,
            CreatedByUserId = GetCurrentUserId(),
            CreatedAt = DateTime.UtcNow
        };

        int totalParts = 0;
        decimal orderTotal = 0m;

        foreach (var item in request.Items)
        {
            if (item.Quantity <= 0)
                return BadRequest(new { message = "Ürün adedi 0'dan büyük olmalıdır." });

            var product = await _db.Products
                .Include(p => p.ProductParts)
                    .ThenInclude(pp => pp.Part)
                .FirstOrDefaultAsync(p => p.Id == item.ProductId && p.CompanyId == targetCompanyId);

            if (product == null)
                return BadRequest(new { message = $"ProductId {item.ProductId} bulunamadı veya bu firmaya ait değil." });

            var partsPerProduct = product.ProductParts.Sum(pp => pp.QuantityPerProduct);
            if (partsPerProduct <= 0)
            {
                return BadRequest(new
                {
                    message = $"'{product.Name}' ({product.InternalCode}) ürününe ait parça reçetesi (BOM) tanımlı değil. Lütfen önce ürün reçetesine parça ekleyiniz."
                });
            }

            var itemTotalParts = partsPerProduct * item.Quantity;
            totalParts += itemTotalParts;

            var unitPrice = product.ProductParts.Sum(pp => pp.QuantityPerProduct * (pp.Part?.UnitPrice ?? 0m));
            var lineTotal = unitPrice * item.Quantity;
            orderTotal += lineTotal;

            order.Items.Add(new OrderItem
            {
                ProductId = product.Id,
                Quantity = item.Quantity,
                TotalPartCount = itemTotalParts,
                UnitPrice = unitPrice,
                LineTotal = lineTotal
            });
        }

        order.TotalAmount = orderTotal;
        order.EstimatedDurationSeconds = Math.Max(300, totalParts * 30);

        var activeQueue = await _db.Orders
            .Where(o => o.Status == OrderStatus.InQueue || o.Status == OrderStatus.Cutting)
            .OrderByDescending(o => o.QueuePosition)
            .FirstOrDefaultAsync();

        order.QueuePosition = (activeQueue?.QueuePosition ?? 0) + 1;
        var baseTime = activeQueue?.EstimatedFinishAt > DateTime.UtcNow
            ? activeQueue.EstimatedFinishAt.Value
            : DateTime.UtcNow;

        order.EstimatedFinishAt = baseTime.AddSeconds(order.EstimatedDurationSeconds);

        _db.Orders.Add(order);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = $"Sipariş oluşturuldu ve üretim kuyruğuna alındı ({orderNo}).",
            orderId = order.Id,
            orderNo = order.OrderNo,
            queuePosition = order.QueuePosition,
            totalParts,
            totalAmount = order.TotalAmount,
            estimatedDurationSeconds = order.EstimatedDurationSeconds,
            estimatedFinishAt = order.EstimatedFinishAt
        });
    }

    [HttpPost("dxf")]
    [RequestSizeLimit(20_000_000)]
    public async Task<IActionResult> CreateDxfOrder([FromForm] CreateDxfOrderForm form)
    {
        if (form.File == null || form.File.Length == 0)
            return BadRequest(new { message = "Lütfen bir .dxf dosyası seçiniz." });

        if (!Path.GetExtension(form.File.FileName).Equals(".dxf", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { message = "Sadece .dxf uzantılı dosyalar kabul edilmektedir." });

        if (form.Quantity <= 0)
            return BadRequest(new { message = "Adet 0'dan büyük olmalıdır." });

        var isCustomer = User.IsInRole("Customer");
        int targetCompanyId;
        if (isCustomer)
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            targetCompanyId = myCompanyId.Value;
        }
        else
        {
            if (!form.CompanyId.HasValue)
                return BadRequest(new { message = "Lütfen bir firma seçiniz." });
            targetCompanyId = form.CompanyId.Value;
        }

        if (!await _db.Companies.AnyAsync(c => c.Id == targetCompanyId))
            return NotFound(new { message = "Firma bulunamadı." });

        var rule = await _db.MaterialPriceRules
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == form.MaterialPriceRuleId && r.IsActive);

        if (rule == null)
            return NotFound(new { message = "Seçilen malzeme fiyat kuralı bulunamadı veya pasif." });

        var uploadsDir = Path.Combine(Directory.GetCurrentDirectory(), "uploads", "dxf");
        Directory.CreateDirectory(uploadsDir);
        var safeFileName = $"{Guid.NewGuid():N}_{Path.GetFileName(form.File.FileName)}";
        var fullPath = Path.Combine(uploadsDir, safeFileName);

        await using (var fs = new FileStream(fullPath, FileMode.Create))
        {
            await form.File.CopyToAsync(fs);
        }

        await using var readStream = System.IO.File.OpenRead(fullPath);
        var analysis = _dxfAnalyzer.Analyze(readStream);

        var widthMm = Convert.ToDecimal(analysis.WidthMm);
        var heightMm = Convert.ToDecimal(analysis.HeightMm);
        var cutLengthMeters = Convert.ToDecimal(analysis.TotalCutLengthMm) / 1000m;

        var weightKg = (widthMm / 1000m) * (heightMm / 1000m) * (rule.ThicknessMm / 1000m) * (rule.Density * 1000m);
        var scrapMultiplier = 1m + (rule.ScrapFactorPercent / 100m);
        var materialCost = form.IsFason ? 0m : weightKg * rule.MaterialPricePerKg * scrapMultiplier;
        var cuttingCost = cutLengthMeters * rule.CuttingPricePerMeter;
        var piercingCost = analysis.PiercingCount * rule.PiercingPrice;
        var unitPrice = materialCost + cuttingCost + piercingCost;
        var totalEstimated = (unitPrice * form.Quantity) + rule.MinSetupFee;

        var finalAmount = (!isCustomer && form.OverrideTotalAmount.HasValue && form.OverrideTotalAmount.Value >= 0)
            ? Math.Round(form.OverrideTotalAmount.Value, 2)
            : Math.Round(totalEstimated, 2);

        var orderNo = await GenerateNextOrderNoAsync();
        var order = new Order
        {
            CompanyId = targetCompanyId,
            OrderNo = orderNo,
            Status = isCustomer ? OrderStatus.PendingApproval : OrderStatus.InQueue,
            CuttingProgressPercent = 0,
            EstimatedDurationSeconds = Math.Max(300, form.Quantity * 30),
            TotalAmount = finalAmount,
            CreatedByUserId = GetCurrentUserId(),
            CreatedAt = DateTime.UtcNow,
            IsDxfOrder = true,
            DxfFileName = Path.GetFileName(form.File.FileName),
            DxfStoragePath = fullPath,
            DxfMaterialName = rule.MaterialName,
            DxfThicknessMm = rule.ThicknessMm,
            DxfIsFason = form.IsFason,
            DxfQuantity = form.Quantity,
            DxfCutLengthMeters = Math.Round(cutLengthMeters, 3),
            DxfPiercingCount = analysis.PiercingCount,
            DxfEstimatedWeightKg = Math.Round(weightKg, 3),
            Notes = form.Notes?.Trim()
        };

        _db.Orders.Add(order);
        await _db.SaveChangesAsync();

        if (!isCustomer)
        {
            await RecalculateQueueAsync();
            await _db.SaveChangesAsync();
        }
        else
        {
            var adminIds = await _db.Users
                .Where(u => u.Role == UserRole.Admin && u.IsActive)
                .Select(u => u.Id)
                .ToListAsync();

            var companyName = await _db.Companies
                .Where(c => c.Id == targetCompanyId)
                .Select(c => c.Name)
                .FirstOrDefaultAsync() ?? "Müşteri";

            foreach (var adminId in adminIds)
            {
                _db.Notifications.Add(new Notification
                {
                    UserId = adminId,
                    OrderId = order.Id,
                    Title = $"{order.OrderNo} onay bekliyor",
                    Subtitle = $"{companyName} • İncele ve kuyruğa al",
                    Type = "pending"
                });
            }
            await _db.SaveChangesAsync();
        }

        return Ok(new
        {
            message = isCustomer
                ? $"DXF sipariş talebiniz oluşturuldu ({orderNo}). Admin onayı sonrası üretim kuyruğuna alınacaktır."
                : $"DXF sipariş oluşturuldu ve üretim kuyruğuna alındı ({orderNo}).",
            orderId = order.Id,
            orderNo = order.OrderNo,
            totalAmount = order.TotalAmount
        });
    }

    [HttpGet("{orderId:int}/dxf")]
    public async Task<IActionResult> DownloadDxf(int orderId)
    {
        var order = await _db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == orderId);
        if (order == null)
            return NotFound(new { message = "Sipariş bulunamadı." });

        if (User.IsInRole("Customer"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null || order.CompanyId != myCompanyId.Value)
                return Forbid();
        }

        if (!order.IsDxfOrder || string.IsNullOrWhiteSpace(order.DxfStoragePath) || !System.IO.File.Exists(order.DxfStoragePath))
            return NotFound(new { message = "Bu siparişe ait DXF dosyası bulunamadı." });

        var bytes = await System.IO.File.ReadAllBytesAsync(order.DxfStoragePath);
        var fileName = string.IsNullOrWhiteSpace(order.DxfFileName) ? $"{order.OrderNo}.dxf" : order.DxfFileName;
        return File(bytes, "application/dxf", fileName);
    }

    [HttpPatch("{orderId:int}/status")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpdateStatus(int orderId, [FromBody] UpdateOrderStatusRequest request)
    {
        var order = await _db.Orders.FirstOrDefaultAsync(o => o.Id == orderId);
        if (order == null)
            return NotFound(new { message = "Sipariş bulunamadı." });

        var previousStatus = order.Status;
        order.Status = request.Status;

        if (request.TotalAmount.HasValue && request.TotalAmount.Value >= 0)
            order.TotalAmount = Math.Round(request.TotalAmount.Value, 2);

        if (request.CuttingProgressPercent.HasValue)
            order.CuttingProgressPercent = Math.Clamp(request.CuttingProgressPercent.Value, 0, 100);

        if (request.Status == OrderStatus.Completed || request.Status == OrderStatus.Shipped)
        {
            order.CuttingProgressPercent = 100;
            order.QueuePosition = null;
            order.EstimatedFinishAt = null;
        }
        else if (request.Status == OrderStatus.InQueue)
        {
            order.CuttingStartedAt = null;
            order.CuttingProgressPercent = 0;
            if (!order.QueuePosition.HasValue)
                order.QueuePosition = int.MaxValue;
        }
        else if (request.Status == OrderStatus.Cutting && order.CuttingStartedAt == null)
        {
            order.CuttingStartedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync();
        await RecalculateQueueAsync();
        await _db.SaveChangesAsync();

        if (previousStatus == OrderStatus.PendingApproval && request.Status == OrderStatus.InQueue)
        {
            await _db.Notifications
                .Where(n => n.OrderId == order.Id && n.Type == "pending" && !n.IsRead)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));

            var customerIds = await _db.Users
                .Where(u => u.CompanyId == order.CompanyId && u.IsActive)
                .Select(u => u.Id)
                .ToListAsync();

            foreach (var cid in customerIds)
            {
                _db.Notifications.Add(new Notification
                {
                    UserId = cid,
                    OrderId = order.Id,
                    Title = $"{order.OrderNo} siparişiniz onaylandı",
                    Subtitle = $"Üretim kuyruğuna alındı{(order.QueuePosition.HasValue ? $" (Sıra #{order.QueuePosition})" : "")}",
                    Type = "approved"
                });
            }
            await _db.SaveChangesAsync();
        }

        return Ok(new
        {
            message = "Sipariş durumu güncellendi.",
            orderId = order.Id,
            status = order.Status.ToString(),
            cuttingProgressPercent = order.CuttingProgressPercent,
            totalAmount = order.TotalAmount
        });
    }

    [HttpDelete("{orderId:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(int orderId)
    {
        var order = await _db.Orders
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == orderId);

        if (order == null)
            return NotFound(new { message = "Sipariş bulunamadı." });

        var hasShipment = await _db.Shipments.AnyAsync(s => s.OrderId == orderId);
        if (hasShipment)
            return BadRequest(new { message = "Sevkiyat kaydı bulunan sipariş silinemez. Önce sevkiyatı siliniz." });

        _db.Orders.Remove(order);
        await _db.SaveChangesAsync();
        await RecalculateQueueAsync();
        await _db.SaveChangesAsync();

        return Ok(new { message = $"Sipariş silindi ({order.OrderNo})." });
    }
}