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

    public OrdersController(AppDbContext db)
    {
        _db = db;
    }

    public record OrderItemRequest(int ProductId, int Quantity);

    public record CreateOrderRequest(
        int? CompanyId, // Admin gönderir, Customer kendi token'ýndan alýnýr
        List<OrderItemRequest>? Items
    );

    public record UpdateOrderStatusRequest(
        OrderStatus Status,
        int? CuttingProgressPercent
    );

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

    // Sipariþleri ve kuyruk bilgilerini listele (Firma sadece kendininkini görür)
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
                TotalQuantity = o.Items.Sum(i => i.Quantity),
                TotalPartCount = o.Items.Sum(i => i.TotalPartCount),
                EstimatedWeightKg = Math.Round(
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

    // Yeni sipariþ oluþtur (Admin veya Customer)
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateOrderRequest request)
    {
        if (request.Items == null || request.Items.Count == 0)
            return BadRequest(new { message = "Sipariþte en az bir ürün olmalýdýr." });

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
            return NotFound(new { message = "Firma bulunamadý." });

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
                return BadRequest(new { message = "Ürün adedi 0'dan büyük olmalýdýr." });

            var product = await _db.Products
                .Include(p => p.ProductParts)
                    .ThenInclude(pp => pp.Part)
                .FirstOrDefaultAsync(p => p.Id == item.ProductId && p.CompanyId == targetCompanyId);

            if (product == null)
                return BadRequest(new { message = $"ProductId {item.ProductId} bulunamadý veya bu firmaya ait deðil." });

            var partsPerProduct = product.ProductParts.Sum(pp => pp.QuantityPerProduct);
            if (partsPerProduct <= 0)
            {
                return BadRequest(new
                {
                    message = $"'{product.Name}' ({product.InternalCode}) ürününe ait parça reçetesi (BOM) tanýmlý deðil. Lütfen önce ürün reçetesine parça ekleyiniz."
                });
            }

            var itemTotalParts = partsPerProduct * item.Quantity;
            totalParts += itemTotalParts;

            // Sipariþ anýndaki parça fiyatlarýný kilitle (snapshot)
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

        // Kesim süresi tahmini: parça baþýna 30 saniye (en az 5 dk)
        order.EstimatedDurationSeconds = Math.Max(300, totalParts * 30);

        // Aktif kuyruðun sonuna ekle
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
            message = $"Sipariþ oluþturuldu ve üretim kuyruðuna alýndý ({orderNo}).",
            orderId = order.Id,
            orderNo = order.OrderNo,
            queuePosition = order.QueuePosition,
            totalParts,
            totalAmount = order.TotalAmount,
            estimatedDurationSeconds = order.EstimatedDurationSeconds,
            estimatedFinishAt = order.EstimatedFinishAt
        });
    }

    // Sipariþ durumunu ve kesim yüzdesini güncelle (Sadece Admin)
    [HttpPatch("{orderId:int}/status")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpdateStatus(int orderId, [FromBody] UpdateOrderStatusRequest request)
    {
        var order = await _db.Orders.FirstOrDefaultAsync(o => o.Id == orderId);
        if (order == null)
            return NotFound(new { message = "Sipariþ bulunamadý." });

        order.Status = request.Status;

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

        // Kuyruktaki kalan aktif sipariþlerin sýrasýný ve tahmini bitiþini yenile
        await RecalculateQueueAsync();
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = "Sipariþ durumu güncellendi.",
            orderId = order.Id,
            status = order.Status.ToString(),
            cuttingProgressPercent = order.CuttingProgressPercent
        });
    }

    // Sipariþi sil (Sadece Admin)
    [HttpDelete("{orderId:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(int orderId)
    {
        var order = await _db.Orders
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == orderId);

        if (order == null)
            return NotFound(new { message = "Sipariþ bulunamadý." });

        var hasShipment = await _db.Shipments.AnyAsync(s => s.OrderId == orderId);
        if (hasShipment)
            return BadRequest(new { message = "Sevkiyat kaydý bulunan sipariþ silinemez. Önce sevkiyatý siliniz." });

        _db.Orders.Remove(order);
        await _db.SaveChangesAsync();

        // Silinen sipariþ aktif kuyruktaysa kalanlarýn sýrasýný düzelt
        await RecalculateQueueAsync();
        await _db.SaveChangesAsync();

        return Ok(new { message = $"Sipariþ silindi ({order.OrderNo})." });
    }
}