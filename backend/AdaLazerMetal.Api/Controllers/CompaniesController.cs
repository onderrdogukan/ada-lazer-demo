using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Admin")] // Sadece Admin eriþebilir
public class CompaniesController : ControllerBase
{
    private readonly AppDbContext _db;

    public CompaniesController(AppDbContext db)
    {
        _db = db;
    }

    public record CreateCompanyRequest(
        string Name,
        string? TaxNumber,
        string Phone,
        string? City,
        string? District,
        string? Neighborhood,
        string? AddressDetail,
        string Username,
        string Password
    );

    public record UpdateCompanyRequest(
        string Name,
        string? TaxNumber,
        string Phone,
        string? City,
        string? District,
        string? Neighborhood,
        string? AddressDetail
    );

    // Tüm firmalarý ve kullanýcý/stok/sipariþ sayýlarýný getir
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var companies = await _db.Companies
            .AsNoTracking()
            .OrderByDescending(c => c.CreatedAt)
            .Select(c => new
            {
                c.Id,
                c.Name,
                c.TaxNumber,
                c.Phone,
                c.City,
                c.District,
                c.Neighborhood,
                c.AddressDetail,
                c.CreatedAt,
                UserCount = c.Users.Count,
                ProfileCount = c.Profiles.Count,
                OrderCount = c.Orders.Count,
                Users = c.Users.Select(u => new { u.Id, u.Username, u.IsActive }).ToList()
            })
            .ToListAsync();

        return Ok(companies);
    }

    // Yeni firma + o firmaya ait giriþ hesabý oluþtur
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateCompanyRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Phone))
            return BadRequest(new { message = "Telefon numarasý zorunludur." });

        if (string.IsNullOrWhiteSpace(request.Name))
            return BadRequest(new { message = "Firma adý boþ olamaz." });

        if (string.IsNullOrWhiteSpace(request.Username))
            return BadRequest(new { message = "Kullanýcý adý boþ olamaz." });

        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 4)
            return BadRequest(new { message = "Þifre en az 4 karakter olmalýdýr." });

        var username = request.Username.Trim();
        if (await _db.Users.AnyAsync(u => u.Username == username))
            return BadRequest(new { message = "Bu kullanýcý adý zaten kullanýlýyor." });

        var company = new Company
        {
            Name = request.Name.Trim(),
            TaxNumber = string.IsNullOrWhiteSpace(request.TaxNumber) ? null : request.TaxNumber.Trim(),
            Phone = request.Phone.Trim(),
            City = string.IsNullOrWhiteSpace(request.City) ? null : request.City.Trim(),
            District = string.IsNullOrWhiteSpace(request.District) ? null : request.District.Trim(),
            Neighborhood = string.IsNullOrWhiteSpace(request.Neighborhood) ? null : request.Neighborhood.Trim(),
            AddressDetail = string.IsNullOrWhiteSpace(request.AddressDetail) ? null : request.AddressDetail.Trim(),
        };

        var user = new User
        {
            Company = company,
            Username = username,
            PasswordHash = DbSeeder.HashPassword(request.Password),
            Role = UserRole.Customer,
            IsActive = true
        };

        _db.Companies.Add(company);
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = "Firma ve kullanýcý hesabý oluþturuldu.",
            companyId = company.Id,
            companyName = company.Name,
            username = user.Username
        });
    }

    // Firma bilgilerini güncelle
    [HttpPut("{companyId:int}")]
    public async Task<IActionResult> Update(int companyId, [FromBody] UpdateCompanyRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Phone))
            return BadRequest(new { message = "Telefon numarasý zorunludur." });

        if (string.IsNullOrWhiteSpace(request.Name))
            return BadRequest(new { message = "Firma adý boþ olamaz." });

        var company = await _db.Companies.FirstOrDefaultAsync(c => c.Id == companyId);
        if (company == null)
            return NotFound(new { message = "Firma bulunamadý." });

        company.Name = request.Name.Trim();
        company.TaxNumber = string.IsNullOrWhiteSpace(request.TaxNumber) ? null : request.TaxNumber.Trim();
        company.Phone = request.Phone.Trim();
        company.City = string.IsNullOrWhiteSpace(request.City) ? null : request.City.Trim();
        company.District = string.IsNullOrWhiteSpace(request.District) ? null : request.District.Trim();
        company.Neighborhood = string.IsNullOrWhiteSpace(request.Neighborhood) ? null : request.Neighborhood.Trim();
        company.AddressDetail = string.IsNullOrWhiteSpace(request.AddressDetail) ? null : request.AddressDetail.Trim();
        await _db.SaveChangesAsync();

        return Ok(new { message = "Firma bilgileri güncellendi." });
    }

    // Firma sil (baðlý profil/parça/sipariþ yoksa)
    [HttpDelete("{companyId:int}")]
    public async Task<IActionResult> Delete(int companyId)
    {
        var company = await _db.Companies
            .Include(c => c.Users)
            .Include(c => c.Profiles)
            .Include(c => c.Parts)
            .Include(c => c.Orders)
            .FirstOrDefaultAsync(c => c.Id == companyId);

        if (company == null)
            return NotFound(new { message = "Firma bulunamadý." });

        if (company.Profiles.Any() || company.Parts.Any() || company.Orders.Any())
            return BadRequest(new { message = "Profil, parça veya sipariþ kaydý bulunan firma silinemez." });

        if (company.Users.Any())
            _db.Users.RemoveRange(company.Users);

        _db.Companies.Remove(company);
        await _db.SaveChangesAsync();

        return Ok(new { message = "Firma silindi." });
    }
}