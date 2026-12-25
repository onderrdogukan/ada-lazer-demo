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
        string CustomerProductCode,
        string InternalCode,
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
                    pp.Part.Name,
                    pp.Part.LengthMm,
                    pp.QuantityPerProduct
                })
            })
            .ToListAsync();

        return Ok(products);
    }

    // Yeni ürün + reçete (BOM) oluþtur (Sadece Admin)
    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] CreateProductRequest request)
    {
        if (!await _db.Companies.AnyAsync(c => c.Id == request.CompanyId))
            return NotFound(new { message = "Firma bulunamadý." });

        var product = new Product
        {
            CompanyId = request.CompanyId,
            CustomerProductCode = request.CustomerProductCode,
            InternalCode = request.InternalCode,
            Name = request.Name,
            Description = request.Description,
            UnitPrice = request.UnitPrice,
            ImageUrl = request.ImageUrl
        };

        foreach (var item in request.Parts)
        {
            var partExists = await _db.Parts.AnyAsync(p => p.Id == item.PartId && p.CompanyId == request.CompanyId);
            if (!partExists)
                return BadRequest(new { message = $"PartId {item.PartId} bulunamadý veya bu firmaya ait deðil." });

            product.ProductParts.Add(new ProductPart
            {
                PartId = item.PartId,
                QuantityPerProduct = item.QuantityPerProduct
            });
        }

        _db.Products.Add(product);
        await _db.SaveChangesAsync();

        return Ok(new { message = "Ürün ve reçetesi oluþturuldu.", productId = product.Id });
    }
}