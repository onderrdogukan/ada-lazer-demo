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
		List<OrderItemRequest> Items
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

	// Sipariþleri ve kuyruk bilgilerini listele (Firma sadece kendininkini görür)
	[HttpGet]
	public async Task<IActionResult> GetAll([FromQuery] int? companyId)
	{
		var query = _db.Orders
			.Include(o => o.Company)
			.Include(o => o.Items)
			.ThenInclude(i => i.Product)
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
				o.CreatedAt,
				Items = o.Items.Select(i => new
				{
					i.ProductId,
					i.Product.InternalCode,
					i.Product.Name,
					i.Quantity,
					i.TotalPartCount
				})
			})
			.ToListAsync();

		return Ok(orders);
	}

	// Yeni sipariþ oluþtur (Otomatik parça hesabý + kuyruk sýrasý + tahmini bitiþ)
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
				return BadRequest(new { message = "Admin için CompanyId zorunludur." });
			targetCompanyId = request.CompanyId.Value;
		}

		if (!await _db.Companies.AnyAsync(c => c.Id == targetCompanyId))
			return NotFound(new { message = "Firma bulunamadý." });

		var order = new Order
		{
			CompanyId = targetCompanyId,
			OrderNo = $"SIP-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
			Status = OrderStatus.InQueue,
			CuttingProgressPercent = 0,
			CreatedByUserId = GetCurrentUserId(),
			CreatedAt = DateTime.UtcNow
		};

		int totalParts = 0;

		foreach (var item in request.Items)
		{
			if (item.Quantity <= 0)
				return BadRequest(new { message = "Ürün adedi 0'dan büyük olmalýdýr." });

			var product = await _db.Products
				.Include(p => p.ProductParts)
				.FirstOrDefaultAsync(p => p.Id == item.ProductId && p.CompanyId == targetCompanyId);

			if (product == null)
				return BadRequest(new { message = $"ProductId {item.ProductId} bulunamadý veya bu firmaya ait deðil." });

			var partsPerProduct = product.ProductParts.Sum(pp => pp.QuantityPerProduct);
			var itemTotalParts = partsPerProduct * item.Quantity;
			totalParts += itemTotalParts;

			order.Items.Add(new OrderItem
			{
				ProductId = product.Id,
				Quantity = item.Quantity,
				TotalPartCount = itemTotalParts
			});
		}

		// Basit kesim süresi tahmini: parça baþýna 30 saniye (en az 5 dk)
		order.EstimatedDurationSeconds = Math.Max(300, totalParts * 30);

		// Mevcut aktif kuyruðun sonuna ekle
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
			message = "Sipariþ oluþturuldu ve üretim kuyruðuna alýndý.",
			orderId = order.Id,
			orderNo = order.OrderNo,
			queuePosition = order.QueuePosition,
			totalParts,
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
		}

		await _db.SaveChangesAsync();

		return Ok(new
		{
			message = "Sipariþ durumu güncellendi.",
			orderId = order.Id,
			status = order.Status.ToString(),
			cuttingProgressPercent = order.CuttingProgressPercent
		});
	}
}