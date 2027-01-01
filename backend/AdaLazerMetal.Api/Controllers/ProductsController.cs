using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ProductsController : ControllerBase
{
    private readonly AppDbContext _db;

    public ProductsController(AppDbContext db)
    {
        _db = db;
    }

    public record ProductPartItem(int PartId, int QuantityPerProduct);

    public record CreateProductRequest(
        int CompanyId,
        string? CustomerProductCode,
        string Name,
        string? Description,
        decimal UnitPrice,
        string? ImageUrl,
        List<ProductPartItem> Parts
    );

    public record UpdateProductRequest(
        string? CustomerProductCode,
        string Name,
        string? Description,
        decimal UnitPrice,
        string? ImageUrl,
        List<ProductPartItem> Parts
    );

    private int? GetCurrentCompanyId()
    {
        var claim = User.FindFirst("CompanyId")?.Value;
        return int.TryParse(claim, out var id) ? id : null;
    }

    // Ürünleri ve alt parça reçetelerini (BOM) getir
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.Products
            .AsNoTracking()
            .Include(p => p.Company)
            .Include(p => p.ProductParts)
            .ThenInclude(pp => pp.Part)
            .AsQueryable();

        if (User.IsInRole("Customer"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            query = query.Where(p => p.CompanyId == myCompanyId.Value);
        }
        else if (companyId.HasValue)
        {
            query = query.Where(p => p.CompanyId == companyId.Value);
        }

        var products = await query
            .OrderBy(p => p.InternalCode)
            .Select(p => new
            {
                p.Id,
                p.CompanyId,
                CompanyName = p.Company.Name,
                p.CustomerProductCode,
                p.InternalCode,
                p.Name,
                p.Description,
                p.UnitPrice,
                p.ImageUrl,
                TotalPartCountPerProduct = p.ProductParts.Sum(pp => pp.QuantityPerProduct),
                Parts = p.ProductParts.Select(pp => new
                {
                    pp.PartId,
                    pp.Part.InternalCode,
                    pp.Part.CustomerPartCode,
                    pp.Part.Name,
                    pp.Part.LengthMm,
                    pp.Part.UnitPrice,
                    pp.QuantityPerProduct
                }).ToList()
            })
            .ToListAsync();

        return Ok(products);
    }

    // Yeni ürün + reçete (BOM) oluştur (Sadece Admin)
    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] CreateProductRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
            return BadRequest(new { message = "Ürün adı zorunludur." });

        if (request.UnitPrice <= 0)
            return BadRequest(new { message = "Birim fiyat 0'dan büyük olmalıdır." });

        if (!await _db.Companies.AnyAsync(c => c.Id == request.CompanyId))
            return NotFound(new { message = "Firma bulunamadı." });

        // Otomatik InternalCode üretimi: ALM-U-00001, ALM-U-00002...
        var lastCode = await _db.Products
            .Where(p => p.InternalCode.StartsWith("ALM-U-"))
            .OrderByDescending(p => p.Id)
            .Select(p => p.InternalCode)
            .FirstOrDefaultAsync();

        var nextNumber = 1;
        if (!string.IsNullOrEmpty(lastCode) &&
            int.TryParse(lastCode.Replace("ALM-U-", ""), out var parsed))
        {
            nextNumber = parsed + 1;
        }

        var internalCode = $"ALM-U-{nextNumber:D5}";

        var product = new Product
        {
            CompanyId = request.CompanyId,
            CustomerProductCode = request.CustomerProductCode?.Trim() ?? string.Empty,
            InternalCode = internalCode,
            Name = request.Name.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            UnitPrice = request.UnitPrice,
            ImageUrl = string.IsNullOrWhiteSpace(request.ImageUrl) ? null : request.ImageUrl.Trim()
        };

        foreach (var item in request.Parts ?? new List<ProductPartItem>())
        {
            if (item.QuantityPerProduct <= 0)
                return BadRequest(new { message = "Parça adedi 0'dan büyük olmalıdır." });

            var partExists = await _db.Parts.AnyAsync(p => p.Id == item.PartId && p.CompanyId == request.CompanyId);
            if (!partExists)
                return BadRequest(new { message = $"PartId {item.PartId} bulunamadı veya bu firmaya ait değil." });

            product.ProductParts.Add(new ProductPart
            {
                PartId = item.PartId,
                QuantityPerProduct = item.QuantityPerProduct
            });
        }

        _db.Products.Add(product);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = $"Ürün ve reçetesi oluşturuldu ({internalCode}).",
            productId = product.Id,
            internalCode
        });
    }

    // Ürün + reçete (BOM) güncelle (Sadece Admin)
    [HttpPut("{productId:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Update(int productId, [FromBody] UpdateProductRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
            return BadRequest(new { message = "Ürün adı zorunludur." });

        if (request.UnitPrice <= 0)
            return BadRequest(new { message = "Birim fiyat 0'dan büyük olmalıdır." });

        var product = await _db.Products
            .Include(p => p.ProductParts)
            .FirstOrDefaultAsync(p => p.Id == productId);

        if (product == null)
            return NotFound(new { message = "Ürün bulunamadı." });

        product.CustomerProductCode = request.CustomerProductCode?.Trim() ?? string.Empty;
        product.Name = request.Name.Trim();
        product.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        product.UnitPrice = request.UnitPrice;
        product.ImageUrl = string.IsNullOrWhiteSpace(request.ImageUrl) ? null : request.ImageUrl.Trim();

        // Mevcut reçeteyi temizle ve yenisini ekle
        _db.ProductParts.RemoveRange(product.ProductParts);

        foreach (var item in request.Parts ?? new List<ProductPartItem>())
        {
            if (item.QuantityPerProduct <= 0)
                return BadRequest(new { message = "Parça adedi 0'dan büyük olmalıdır." });

            var partExists = await _db.Parts.AnyAsync(p => p.Id == item.PartId && p.CompanyId == product.CompanyId);
            if (!partExists)
                return BadRequest(new { message = $"PartId {item.PartId} bulunamadı veya bu firmaya ait değil." });

            product.ProductParts.Add(new ProductPart
            {
                PartId = item.PartId,
                QuantityPerProduct = item.QuantityPerProduct
            });
        }

        await _db.SaveChangesAsync();
        return Ok(new { message = "Ürün ve reçetesi güncellendi." });
    }

    // Ürün sil (Sadece Admin)
    [HttpDelete("{productId:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(int productId)
    {
        var product = await _db.Products
            .Include(p => p.ProductParts)
            .FirstOrDefaultAsync(p => p.Id == productId);

        if (product == null)
            return NotFound(new { message = "Ürün bulunamadı." });

        var usedInOrder = await _db.OrderItems.AnyAsync(oi => oi.ProductId == productId);
        if (usedInOrder)
            return BadRequest(new { message = "Siparişlerde kullanılan ürün silinemez." });

        _db.ProductParts.RemoveRange(product.ProductParts);
        _db.Products.Remove(product);
        await _db.SaveChangesAsync();

        return Ok(new { message = "Ürün silindi." });
    }
}