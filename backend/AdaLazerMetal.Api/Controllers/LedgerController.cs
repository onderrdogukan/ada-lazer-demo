using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class LedgerController : ControllerBase
{
    private readonly AppDbContext _db;

    public LedgerController(AppDbContext db)
    {
        _db = db;
    }

    public record CreateLedgerRequest(
        int CompanyId,
        LedgerTransactionType Type,
        string? ReferenceNo,
        string? PaymentMethod,
        string? Description,
        decimal Debit,
        decimal Credit,
        decimal? SubtotalExclVat
    );

    private int? GetCurrentCompanyId()
    {
        var claim = User.FindFirst("CompanyId")?.Value;
        return int.TryParse(claim, out var id) ? id : null;
    }

    private async Task<string> GenerateNextReferenceNoAsync()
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

    // Cari hareketleri ve bakiye özetini getir
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.LedgerTransactions
            .AsNoTracking()
            .Include(t => t.Company)
            .AsQueryable();

        if (User.IsInRole("Customer"))
        {
            var myCompanyId = GetCurrentCompanyId();
            if (myCompanyId == null) return Forbid();
            query = query.Where(t => t.CompanyId == myCompanyId.Value);
        }
        else if (companyId.HasValue)
        {
            query = query.Where(t => t.CompanyId == companyId.Value);
        }

        var transactions = await query
            .OrderByDescending(t => t.TransactionDate)
            .ThenByDescending(t => t.Id)
            .Select(t => new
            {
                t.Id,
                t.CompanyId,
                CompanyName = t.Company.Name,
                Type = t.Type.ToString(),
                t.ReferenceNo,
                t.PaymentMethod,
                t.Description,
                t.Debit,
                t.Credit,
                t.SubtotalExclVat,
                t.TransactionDate
            })
            .ToListAsync();

        var totalDebit = transactions.Sum(t => t.Debit);
        var totalCredit = transactions.Sum(t => t.Credit);

        return Ok(new
        {
            totalDebit,
            totalCredit,
            balance = totalDebit - totalCredit,
            transactions
        });
    }

    // Yeni cari hareket (Fatura / Tahsilat) ekle (Sadece Admin)
    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] CreateLedgerRequest request)
    {
        if (!await _db.Companies.AnyAsync(c => c.Id == request.CompanyId))
            return NotFound(new { message = "Firma bulunamadı." });

        if (request.Debit <= 0 && request.Credit <= 0)
            return BadRequest(new { message = "Borç veya alacak tutarından en az biri 0'dan büyük olmalıdır." });

        var referenceNo = string.IsNullOrWhiteSpace(request.ReferenceNo)
            ? await GenerateNextReferenceNoAsync()
            : request.ReferenceNo.Trim();

        var tx = new LedgerTransaction
        {
            CompanyId = request.CompanyId,
            Type = request.Type,
            ReferenceNo = referenceNo,
            PaymentMethod = string.IsNullOrWhiteSpace(request.PaymentMethod) ? null : request.PaymentMethod.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            Debit = request.Debit,
            Credit = request.Credit,
            SubtotalExclVat = request.SubtotalExclVat,
            TransactionDate = DateTime.UtcNow
        };

        _db.LedgerTransactions.Add(tx);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = $"Cari hareket kaydedildi ({tx.ReferenceNo}).",
            transactionId = tx.Id,
            tx.ReferenceNo,
            tx.Debit,
            tx.Credit
        });
    }

    // Cari hareket sil (Sadece Admin)
    [HttpDelete("{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Delete(int id)
    {
        var tx = await _db.LedgerTransactions.FirstOrDefaultAsync(t => t.Id == id);
        if (tx == null)
            return NotFound(new { message = "Cari hareket bulunamadı." });

        _db.LedgerTransactions.Remove(tx);
        await _db.SaveChangesAsync();

        return Ok(new { message = $"Cari hareket silindi ({tx.ReferenceNo})." });
    }
}