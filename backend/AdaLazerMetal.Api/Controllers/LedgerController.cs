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
        string ReferenceNo,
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

    // Cari hareketleri ve bakiye özetini getir
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? companyId)
    {
        var query = _db.LedgerTransactions.AsQueryable();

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
            .Select(t => new
            {
                t.Id,
                t.CompanyId,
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
            return NotFound(new { message = "Firma bulunamadý." });

        var tx = new LedgerTransaction
        {
            CompanyId = request.CompanyId,
            Type = request.Type,
            ReferenceNo = request.ReferenceNo,
            PaymentMethod = request.PaymentMethod,
            Description = request.Description,
            Debit = request.Debit,
            Credit = request.Credit,
            SubtotalExclVat = request.SubtotalExclVat,
            TransactionDate = DateTime.UtcNow
        };

        _db.LedgerTransactions.Add(tx);
        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = "Cari hareket kaydedildi.",
            transactionId = tx.Id,
            tx.ReferenceNo,
            tx.Debit,
            tx.Credit
        });
    }
}