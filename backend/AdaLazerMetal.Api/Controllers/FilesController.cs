using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class FilesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IWebHostEnvironment _env;

    public FilesController(AppDbContext db, IWebHostEnvironment env)
    {
        _db = db;
        _env = env;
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

    // Dosyaları listele (Firma sadece kendininkini görür)
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.Files.AsQueryable();

        if (User.IsInRole("Customer"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            query = query.Where(f => f.CompanyId == myCompanyId.Value);
        }
        else if (companyId.HasValue)
        {
            query = query.Where(f => f.CompanyId == companyId.Value);
        }

        var files = await query
            .Include(f => f.Company)
            .OrderByDescending(f => f.UploadedAt)
            .Select(f => new
            {
                f.Id,
                f.CompanyId,
                CompanyName = f.Company.Name,
                Category = f.Category.ToString(),
                f.OriginalFileName,
                f.ContentType,
                f.UploadedByUserId,
                UploadedByUsername = _db.Users
                    .Where(u => u.Id == f.UploadedByUserId)
                    .Select(u => u.Username)
                    .FirstOrDefault(),
                f.SizeBytes,
                f.UploadedAt
            })
            .ToListAsync();

        return Ok(files);
    }

    // Dosya sil (Firma sadece kendi dosyasını silebilir)
    [HttpDelete("{fileId:int}")]
    public async Task<IActionResult> Delete(int fileId)
    {
        var record = await _db.Files.FirstOrDefaultAsync(f => f.Id == fileId);
        if (record == null)
            return NotFound(new { message = "Dosya bulunamadı." });

        if (User.IsInRole("Customer") &&
            (record.CompanyId != GetCurrentCompanyId() || record.UploadedByUserId != GetCurrentUserId()))
            return Forbid();

        if (System.IO.File.Exists(record.StoragePath))
        {
            System.IO.File.Delete(record.StoragePath);
        }

        _db.Files.Remove(record);
        await _db.SaveChangesAsync();

        return Ok(new { message = "Dosya silindi." });
    }

    // Dosya yükle (CAD, PDF, görsel)
    [HttpPost("upload")]
    public async Task<IActionResult> Upload(
        [FromForm] IFormFile file,
        [FromForm] FileCategory category,
        [FromForm] int? companyId)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Geçerli bir dosya seçmelisiniz." });

        int targetCompanyId;
        if (User.IsInRole("Customer"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            targetCompanyId = myCompanyId.Value;
        }
        else
        {
            if (!companyId.HasValue)
                return BadRequest(new { message = "Admin için companyId zorunludur." });
            targetCompanyId = companyId.Value;
        }

        var uploadsRoot = Path.Combine(_env.ContentRootPath, "uploads", targetCompanyId.ToString());
        Directory.CreateDirectory(uploadsRoot);

        var safeFileName = $"{Guid.NewGuid()}{Path.GetExtension(file.FileName)}";
        var fullPath = Path.Combine(uploadsRoot, safeFileName);

        await using (var stream = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        var record = new AppFile
        {
            CompanyId = targetCompanyId,
            Category = category,
            OriginalFileName = file.FileName,
            StoragePath = fullPath,
            ContentType = file.ContentType ?? "application/octet-stream",
            SizeBytes = file.Length,
            UploadedByUserId = GetCurrentUserId(),
            UploadedAt = DateTime.UtcNow
        };

        _db.Files.Add(record);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = "Dosya yüklendi.",
            fileId = record.Id,
            record.OriginalFileName,
            record.SizeBytes
        });
    }

    // Dosya indir (Firma sadece kendi dosyasını indirebilir)
    [HttpGet("{fileId:int}/download")]
    public async Task<IActionResult> Download(int fileId)
    {
        var record = await _db.Files.FirstOrDefaultAsync(f => f.Id == fileId);
        if (record == null)
            return NotFound(new { message = "Dosya bulunamadı." });

        if (User.IsInRole("Customer") && record.CompanyId != GetCurrentCompanyId())
            return Forbid();

        if (!System.IO.File.Exists(record.StoragePath))
            return NotFound(new { message = "Dosya diskte bulunamadı." });

        var bytes = await System.IO.File.ReadAllBytesAsync(record.StoragePath);
        return File(bytes, record.ContentType, record.OriginalFileName);
    }
}