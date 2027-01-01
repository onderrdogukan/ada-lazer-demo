using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class PartsController : ControllerBase
{
    private readonly AppDbContext _db;

    public PartsController(AppDbContext db)
    {
        _db = db;
    }

    public record CreatePartRequest(
        int CompanyId,
        int ProfileId,
        string? CustomerPartCode,
        string Name,
        int LengthMm,
        decimal UnitPrice,
        string? ImageUrl
    );

    public record UpdatePartRequest(
        int ProfileId,
        string? CustomerPartCode,
        string Name,
        int LengthMm,
        decimal UnitPrice,
        string? ImageUrl
    );

    private int? GetCurrentCompanyId()
    {
        var claim = User.FindFirst("CompanyId")?.Value;
        return int.TryParse(claim, out var id) ? id : null;
    }

    // Parçaları listele (Firma sadece kendininkini görür)
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.Parts.AsNoTracking().Include(p => p.Profile).AsQueryable();

        if (!User.IsInRole("Admin"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            query = query.Where(p => p.CompanyId == myCompanyId.Value);
        }
        else if (companyId.HasValue)
        {
            query = query.Where(p => p.CompanyId == companyId.Value);
        }

        var parts = await query
            .OrderBy(p => p.InternalCode)
            .Select(p => new
            {
                p.Id,
                p.CompanyId,
                p.ProfileId,
                ProfileCode = p.Profile.Code,
                ProfileSpec = p.Profile.ProfileSpec,
                p.CustomerPartCode,
                p.InternalCode,
                p.Name,
                p.LengthMm,
                p.UnitPrice,
                p.ImageUrl
            })
            .ToListAsync();

        return Ok(parts);
    }

    // Yeni parça tanımla (Sadece Admin)
    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] CreatePartRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
            return BadRequest(new { message = "Parça adı boş olamaz." });

        if (request.LengthMm <= 0)
            return BadRequest(new { message = "Kesim boyu 0'dan büyük olmalıdır." });

        if (request.UnitPrice <= 0)
            return BadRequest(new { message = "Birim fiyat 0'dan büyük olmalıdır." });

        var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.Id == request.ProfileId);
        if (profile == null)
            return NotFound(new { message = "Bağlanacak profil bulunamadı." });

        if (profile.CompanyId != request.CompanyId)
            return BadRequest(new { message = "Seçilen profil bu firmaya ait değil." });

        // Otomatik ALM-P-00001, ALM-P-00002... kod üretimi
        var existingCodes = await _db.Parts
            .Where(p => p.InternalCode != null && p.InternalCode.StartsWith("ALM-P-"))
            .Select(p => p.InternalCode)
            .ToListAsync();

        var maxNum = existingCodes
            .Select(c => int.TryParse(c!.Replace("ALM-P-", ""), out var n) ? n : 0)
            .DefaultIfEmpty(0)
            .Max();

        var part = new Part
        {
            CompanyId = request.CompanyId,
            ProfileId = request.ProfileId,
            InternalCode = $"ALM-P-{(maxNum + 1):D5}",
            CustomerPartCode = string.IsNullOrWhiteSpace(request.CustomerPartCode) ? string.Empty : request.CustomerPartCode.Trim(),
            Name = request.Name.Trim(),
            LengthMm = request.LengthMm,
            UnitPrice = request.UnitPrice,
            ImageUrl = string.IsNullOrWhiteSpace(request.ImageUrl) ? null : request.ImageUrl.Trim()
        };

        _db.Parts.Add(part);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = "Parça oluşturuldu.",
            partId = part.Id,
            internalCode = part.InternalCode
        });
    }

    // Parça güncelle (Sadece Admin) — InternalCode sabit kalır, değiştirilemez
    [HttpPut("{partId:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Update(int partId, [FromBody] UpdatePartRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
            return BadRequest(new { message = "Parça adı boş olamaz." });

        if (request.LengthMm <= 0)
            return BadRequest(new { message = "Kesim boyu 0'dan büyük olmalıdır." });

        if (request.UnitPrice <= 0)
            return BadRequest(new { message = "Birim fiyat 0'dan büyük olmalıdır." });

        var part = await _db.Parts.FirstOrDefaultAsync(p => p.Id == partId);
        if (part == null)
            return NotFound(new { message = "Parça bulunamadı." });

        var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.Id == request.ProfileId);
        if (profile == null)
            return NotFound(new { message = "Bağlanacak profil bulunamadı." });

        if (profile.CompanyId != part.CompanyId)
            return BadRequest(new { message = "Seçilen profil bu parçanın firmasına ait değil." });

        part.ProfileId = request.ProfileId;
        part.CustomerPartCode = string.IsNullOrWhiteSpace(request.CustomerPartCode) ? string.Empty : request.CustomerPartCode.Trim();
        part.Name = request.Name.Trim();
        part.LengthMm = request.LengthMm;
        part.UnitPrice = request.UnitPrice;
        part.ImageUrl = string.IsNullOrWhiteSpace(request.ImageUrl) ? null : request.ImageUrl.Trim();

        await _db.SaveChangesAsync();

        return Ok(new { message = "Parça güncellendi." });
    }

    // Parça sil (Sadece Admin)
    [HttpDelete("{partId:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(int partId)
    {
        var part = await _db.Parts.FirstOrDefaultAsync(p => p.Id == partId);
        if (part == null)
            return NotFound(new { message = "Parça bulunamadı." });

        _db.Parts.Remove(part);
        await _db.SaveChangesAsync();

        return Ok(new { message = "Parça silindi." });
    }
}