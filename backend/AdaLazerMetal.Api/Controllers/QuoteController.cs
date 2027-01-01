using AdaLazerMetal.Api.Services;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class QuoteController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly DxfAnalyzerService _analyzer;

    public QuoteController(AppDbContext db, DxfAnalyzerService analyzer)
    {
        _db = db;
        _analyzer = analyzer;
    }

    [HttpPost("estimate")]
    [RequestSizeLimit(10_000_000)] // 10 MB
    public async Task<IActionResult> Estimate(
        IFormFile file,
        [FromForm] int materialPriceRuleId,
        [FromForm] int quantity = 1,
        [FromForm] bool isFason = false)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Lütfen bir DXF dosyasý yükleyiniz." });

        if (!file.FileName.EndsWith(".dxf", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { message = "Otomatik fiyat hesaplama þu an sadece .dxf dosyalarýný desteklemektedir." });

        if (quantity <= 0)
            return BadRequest(new { message = "Adet 0'dan büyük olmalýdýr." });

        var rule = await _db.MaterialPriceRules
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == materialPriceRuleId && x.IsActive);

        if (rule == null)
            return NotFound(new { message = "Seçilen malzeme/kalýnlýk kuralý bulunamadý." });

        DxfAnalysisResult analysis;
        try
        {
            using var stream = file.OpenReadStream();
            analysis = _analyzer.Analyze(stream);
        }
        catch (Exception ex)
        {
            return BadRequest(new { message = $"DXF okunamadý: {ex.Message}" });
        }

        // Aðýrlýk hesabý (kg): En(m) * Boy(m) * Kalýnlýk(mm) * Yoðunluk(g/cm³)
        var areaM2 = (decimal)((analysis.WidthMm / 1000.0) * (analysis.HeightMm / 1000.0));
        var partWeightKg = areaM2 * rule.ThicknessMm * rule.Density;

        var cutLengthMeters = (decimal)(analysis.TotalCutLengthMm / 1000.0);
        var scrapMultiplier = 1m + (rule.ScrapFactorPercent / 100m);

        var materialCost = isFason ? 0m : (partWeightKg * rule.MaterialPricePerKg * scrapMultiplier);
        var cuttingCost = cutLengthMeters * rule.CuttingPricePerMeter;
        var piercingCost = analysis.PiercingCount * rule.PiercingPrice;

        var unitPrice = materialCost + cuttingCost + piercingCost;
        var totalEstimated = (unitPrice * quantity) + rule.MinSetupFee;

        return Ok(new
        {
            fileName = file.FileName,
            materialName = rule.MaterialName,
            thicknessMm = rule.ThicknessMm,
            isFason,
            quantity,
            widthMm = analysis.WidthMm,
            heightMm = analysis.HeightMm,
            cutLengthMeters = Math.Round(cutLengthMeters, 3),
            piercingCount = analysis.PiercingCount,
            estimatedWeightKg = Math.Round(partWeightKg, 3),
            materialCostPerUnit = Math.Round(materialCost, 2),
            cuttingCostPerUnit = Math.Round(cuttingCost, 2),
            piercingCostPerUnit = Math.Round(piercingCost, 2),
            unitPrice = Math.Round(unitPrice, 2),
            minSetupFee = rule.MinSetupFee,
            totalEstimatedPrice = Math.Round(totalEstimated, 2)
        });
    }
}