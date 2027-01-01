using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ShipmentsController : ControllerBase
{
    private readonly AppDbContext _db;

    public ShipmentsController(AppDbContext db)
    {
        _db = db;
    }

    public record CreateShipmentRequest(
        int OrderId,
        decimal NetWeightKg,
        string? PdfUrl
    );

    private int? GetCurrentCompanyId()
    {
        var claim = User.FindFirst("CompanyId")?.Value;
        return int.TryParse(claim, out var id) ? id : null;
    }

    private async Task<string> GenerateNextShipmentNoAsync()
    {
        var lastCode = await _db.Shipments
            .Where(s => s.ShipmentNo.StartsWith("ALM-SVK-"))
            .OrderByDescending(s => s.Id)
            .Select(s => s.ShipmentNo)
            .FirstOrDefaultAsync();

        var nextNumber = 1;
        if (!string.IsNullOrEmpty(lastCode) &&
            int.TryParse(lastCode.Replace("ALM-SVK-", ""), out var parsed))
        {
            nextNumber = parsed + 1;
        }

        return $"ALM-SVK-{nextNumber:D5}";
    }

    private async Task<string> GenerateNextLedgerRefNoAsync()
    {
        var lastCode = await _db.LedgerTransactions
            .Where(t => t.ReferenceNo.StartsWith("ALM-C-"))
            .OrderByDescending(t => t.Id)
            .Select(t => t.ReferenceNo)
            .FirstOrDefaultAsync();

        var nextNumber = 1;
        if (!string.IsNullOrEmpty(lastCode) &&
            int.TryParse(lastCode.Replace("ALM-C-", ""), out var parsed))
        {
            nextNumber = parsed + 1;
        }

        return $"ALM-C-{nextNumber:D5}";
    }

    // Sevkiyatları listele (Firma sadece kendininkini görür)
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.Shipments
            .AsNoTracking()
            .Include(s => s.Company)
            .Include(s => s.Order)
                .ThenInclude(o => o.Items)
                    .ThenInclude(i => i.Product)
            .AsQueryable();

        if (User.IsInRole("Customer"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            query = query.Where(s => s.CompanyId == myCompanyId.Value);
        }
        else if (companyId.HasValue)
        {
            query = query.Where(s => s.CompanyId == companyId.Value);
        }

        var shipments = await query
            .OrderByDescending(s => s.ShippedAt)
            .Select(s => new
            {
                s.Id,
                s.ShipmentNo,
                s.CompanyId,
                CompanyName = s.Company.Name,
                s.OrderId,
                OrderNo = s.Order.OrderNo,
                OrderTotalAmount = s.Order.TotalAmount,
                s.NetWeightKg,
                s.PdfUrl,
                s.ShippedAt,
                Items = s.Order.Items.Select(i =>new
                { 
                    i.ProductId,
                    i.Product.InternalCode,
                    i.Product.Name,
                    i.Quantity,
                    i.TotalPartCount
                }).ToList()
            })
            .ToListAsync();

        return Ok(shipments);
    }

    // Yeni sevkiyat oluştur (Sadece Admin - Siparişi otomatik Shipped yapar ve Cariye borç yazar)
    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] CreateShipmentRequest request)
    {
        if (request.NetWeightKg <= 0)
            return BadRequest(new { message = "Net ağırlık 0'dan büyük olmalıdır." });

        var order = await _db.Orders.FirstOrDefaultAsync(o => o.Id == request.OrderId);
        if (order == null)
            return NotFound(new { message = "Sipariş bulunamadı." });

        if (order.Status == OrderStatus.Shipped)
            return BadRequest(new { message = $"{order.OrderNo} numaralı sipariş zaten sevk edilmiş." });

        var shipmentNo = await GenerateNextShipmentNoAsync();

        var shipment = new Shipment
        {
            CompanyId = order.CompanyId,
            OrderId = order.Id,
            ShipmentNo = shipmentNo,
            NetWeightKg = request.NetWeightKg,
            PdfUrl = string.IsNullOrWhiteSpace(request.PdfUrl) ? null : request.PdfUrl.Trim(),
            ShippedAt = DateTime.UtcNow
        };

        order.Status = OrderStatus.Shipped;
        order.CuttingProgressPercent = 100;
        order.QueuePosition = null;
        order.EstimatedFinishAt = null;

        _db.Shipments.Add(shipment);

        // Sipariş tutarı 0'dan büyükse cari hesaba otomatik borç (Invoice) kaydı düş
        string? ledgerRefNo = null;
        if (order.TotalAmount > 0)
        {
            ledgerRefNo = await GenerateNextLedgerRefNoAsync();

            var ledgerTx = new LedgerTransaction
            {
                CompanyId = order.CompanyId,
                Type = LedgerTransactionType.Invoice,
                ReferenceNo = ledgerRefNo,
                PaymentMethod = null,
                Description = $"{order.OrderNo} nolu sipariş sevkiyatı ({shipmentNo})",
                Debit = order.TotalAmount,
                Credit = 0,
                SubtotalExclVat = null,
                TransactionDate = DateTime.UtcNow
            };

            _db.LedgerTransactions.Add(ledgerTx);
        }

        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = ledgerRefNo != null
                ? $"Sevkiyat oluşturuldu ({shipmentNo}), sipariş sevk edildi ve cariye {ledgerRefNo} borç kaydı işlendi."
                : $"Sevkiyat oluşturuldu ({shipmentNo}) ve sipariş 'Sevk Edildi' durumuna alındı.",
            shipmentId = shipment.Id,
            shipmentNo = shipment.ShipmentNo,
            ledgerRefNo,
            orderNo = order.OrderNo,
            netWeightKg = shipment.NetWeightKg
        });
    }

    // Sevkiyat sil (Sadece Admin)
    [HttpDelete("{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(int id)
    {
        var shipment = await _db.Shipments.FirstOrDefaultAsync(s => s.Id == id);
        if (shipment == null)
            return NotFound(new { message = "Sevkiyat bulunamadı." });

        _db.Shipments.Remove(shipment);
        await _db.SaveChangesAsync();

        return Ok(new { message = $"Sevkiyat silindi ({shipment.ShipmentNo})." });
    }
}