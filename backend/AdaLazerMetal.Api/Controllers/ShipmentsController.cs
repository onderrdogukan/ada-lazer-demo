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

    // Sevkiyatlarý listele (Firma sadece kendininkini görür)
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.Shipments
            .Include(s => s.Company)
            .Include(s => s.Order)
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
                s.Order.OrderNo,
                s.NetWeightKg,
                s.PdfUrl,
                s.ShippedAt
            })
            .ToListAsync();

        return Ok(shipments);
    }

    // Yeni sevkiyat oluþtur (Sadece Admin - Sipariþi otomatik Shipped yapar)
    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] CreateShipmentRequest request)
    {
        var order = await _db.Orders.FirstOrDefaultAsync(o => o.Id == request.OrderId);
        if (order == null)
            return NotFound(new { message = "Sipariþ bulunamadý." });

        var shipment = new Shipment
        {
            CompanyId = order.CompanyId,
            OrderId = order.Id,
            ShipmentNo = $"SVK-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
            NetWeightKg = request.NetWeightKg,
            PdfUrl = request.PdfUrl,
            ShippedAt = DateTime.UtcNow
        };

        order.Status = OrderStatus.Shipped;
        order.CuttingProgressPercent = 100;
        order.QueuePosition = null;

        _db.Shipments.Add(shipment);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = "Sevkiyat oluþturuldu ve sipariþ 'Shipped' durumuna alýndý.",
            shipmentId = shipment.Id,
            shipmentNo = shipment.ShipmentNo,
            orderNo = order.OrderNo,
            netWeightKg = shipment.NetWeightKg
        });
    }
}