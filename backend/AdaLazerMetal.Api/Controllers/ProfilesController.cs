using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ProfilesController : ControllerBase
{
    private readonly AppDbContext _db;

    public ProfilesController(AppDbContext db)
    {
        _db = db;
    }

    public record CreateProfileRequest(
        int CompanyId,
        string ProfileSpec,
        int LengthMm,
        decimal UnitWeightKg,
        int SentBars = 0
    );

    public record AddProfileEntryRequest(
        int BarCount,
        decimal TotalWeightKg,
        string? Description
    );

    // JWT içinden giriþ yapan firmanýn ID'sini oku (Admin ise null)
    private int? GetCurrentCompanyId()
    {
        var claim = User.FindFirst("CompanyId")?.Value;
        return int.TryParse(claim, out var id) ? id : null;
    }

    // Profilleri listele (Firma sadece kendininkini görür, Admin isterse ?companyId= ile filtreler)
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.Profiles.AsQueryable();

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

        var profiles = await query
            .OrderBy(p => p.Code)
            .Select(p => new
            {
                p.Id,
                p.CompanyId,
                p.Code,
                p.ProfileSpec,
                p.LengthMm,
                p.UnitWeightKg,
                p.SentBars,
                p.UsedBars,
                p.ReservedBars,
                AvailableBars = p.SentBars - p.UsedBars - p.ReservedBars
            })
            .ToListAsync();

        return Ok(profiles);
    }

    // Yeni profil kartý tanýmla (Sadece Admin) — Code boþsa otomatik PR-1001, PR-1002... üretir
    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] CreateProfileRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.ProfileSpec))
            return BadRequest(new { message = "Profil özelliði boþ olamaz." });

        if (request.LengthMm <= 0)
            return BadRequest(new { message = "Boy uzunluðu 0'dan büyük olmalýdýr." });

        if (request.UnitWeightKg < 0)
            return BadRequest(new { message = "Birim aðýrlýk negatif olamaz." });

        if (request.SentBars < 0)
            return BadRequest(new { message = "Gönderilen boy adedi negatif olamaz." });
        
        if (request.UnitWeightKg <= 0)
            return BadRequest(new { message = "Birim aðýrlýk 0'dan büyük olmalýdýr." });

        if (!await _db.Companies.AnyAsync(c => c.Id == request.CompanyId))
            return NotFound(new { message = "Firma bulunamadý." });

        var existingCodes = await _db.Profiles
            .Where(p => p.Code != null && p.Code.StartsWith("PR-"))
            .Select(p => p.Code)
            .ToListAsync();

        var maxNum = existingCodes
            .Select(c => int.TryParse(c!.Replace("PR-", ""), out var n) ? n : 1000)
            .DefaultIfEmpty(1000)
            .Max();

        var profile = new Profile
        {
            CompanyId = request.CompanyId,
            Code = $"PR-{maxNum + 1}",
            ProfileSpec = request.ProfileSpec,
            LengthMm = request.LengthMm,
            UnitWeightKg = request.UnitWeightKg,
            SentBars = request.SentBars > 0 ? request.SentBars : 0,
            UsedBars = 0,
            ReservedBars = 0
        };

        _db.Profiles.Add(profile);
        await _db.SaveChangesAsync();

        if (request.SentBars > 0)
        {
            _db.ProfileEntries.Add(new ProfileEntry
            {
                CompanyId = profile.CompanyId,
                ProfileId = profile.Id,
                BarCount = request.SentBars,
                TotalWeightKg = request.SentBars * request.UnitWeightKg,
                Description = "Baþlangýç stok giriþi",
                EntryDate = DateTime.UtcNow
            });
            await _db.SaveChangesAsync();
        }

        return Ok(new
        {
            message = "Profil kartý oluþturuldu.",
            profileId = profile.Id,
            code = profile.Code
        });
    }

    // Profile stok giriþi yap (Sadece Admin - Gelen Boy sayýsýný artýrýr)
    [HttpPost("{profileId:int}/entries")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> AddEntry(int profileId, [FromBody] AddProfileEntryRequest request)
    {
        if (request.BarCount <= 0)
            return BadRequest(new { message = "Boy adedi 0'dan büyük olmalýdýr." });

        var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.Id == profileId);
        if (profile == null)
            return NotFound(new { message = "Profil bulunamadý." });

        var entry = new ProfileEntry
        {
            CompanyId = profile.CompanyId,
            ProfileId = profile.Id,
            BarCount = request.BarCount,
            TotalWeightKg = request.TotalWeightKg,
            Description = request.Description,
            EntryDate = DateTime.UtcNow
        };

        profile.SentBars += request.BarCount;

        _db.ProfileEntries.Add(entry);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = "Profil giriþi kaydedildi.",
            profileId = profile.Id,
            sentBars = profile.SentBars,
            availableBars = profile.SentBars - profile.UsedBars - profile.ReservedBars
        });
    }

    public record UpdateProfileRequest(
        string ProfileSpec,
        int LengthMm,
        decimal UnitWeightKg,
        int SentBars
    );

    // Profil kartýný güncelle (Sadece Admin)
    [HttpPut("{profileId:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Update(int profileId, [FromBody] UpdateProfileRequest request)
    {

        if (string.IsNullOrWhiteSpace(request.ProfileSpec))
            return BadRequest(new { message = "Profil özelliði boþ olamaz." });

        if (request.LengthMm <= 0)
            return BadRequest(new { message = "Boy uzunluðu 0'dan büyük olmalýdýr." });

        if (request.UnitWeightKg < 0)
            return BadRequest(new { message = "Birim aðýrlýk negatif olamaz." });

        var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.Id == profileId);
        if (profile == null)
            return NotFound(new { message = "Profil bulunamadý." });

        var minRequiredBars = profile.UsedBars + profile.ReservedBars;
        if (request.SentBars < minRequiredBars)
            return BadRequest(new { message = $"Gönderilen boy adedi, kullanýlan ve rezerve edilen toplamdan ({minRequiredBars}) az olamaz." });

        profile.ProfileSpec = request.ProfileSpec.Trim();
        profile.LengthMm = request.LengthMm;
        profile.UnitWeightKg = request.UnitWeightKg;
        profile.SentBars = request.SentBars;

        await _db.SaveChangesAsync();

        return Ok(new { message = "Profil güncellendi." });
    }

    // Profil sil (Sadece Admin)
    [HttpDelete("{profileId:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(int profileId)
    {
        var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.Id == profileId);
        if (profile == null)
            return NotFound(new { message = "Profil bulunamadý." });

        if (profile.UsedBars > 0 || profile.ReservedBars > 0)
            return BadRequest(new { message = "Kullanýlmýþ veya sipariþte rezerve edilmiþ profil silinemez." });

        var hasEntries = await _db.ProfileEntries.AnyAsync(e => e.ProfileId == profileId);
        if (hasEntries)
        {
            var entries = await _db.ProfileEntries.Where(e => e.ProfileId == profileId).ToListAsync();
            _db.ProfileEntries.RemoveRange(entries);
        }

        _db.Profiles.Remove(profile);
        await _db.SaveChangesAsync();

        return Ok(new { message = "Profil silindi." });
    }
}