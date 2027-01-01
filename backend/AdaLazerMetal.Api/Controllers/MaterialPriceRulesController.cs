using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class MaterialPriceRulesController : ControllerBase
{
	private readonly AppDbContext _db;

	public MaterialPriceRulesController(AppDbContext db)
	{
		_db = db;
	}

	public record SaveMaterialPriceRuleRequest(
		string MaterialName,
		decimal ThicknessMm,
		decimal Density,
		decimal MaterialPricePerKg,
		decimal CuttingPricePerMeter,
		decimal PiercingPrice,
		decimal ScrapFactorPercent,
		decimal MinSetupFee,
		bool IsActive = true
	);

	[HttpGet]
	public async Task<IActionResult> GetAll([FromQuery] bool onlyActive = false)
	{
		var query = _db.MaterialPriceRules.AsNoTracking().AsQueryable();

		if (onlyActive || User.IsInRole("Customer"))
			query = query.Where(x => x.IsActive);

		var rules = await query
			.OrderBy(x => x.MaterialName)
			.ThenBy(x => x.ThicknessMm)
			.ToListAsync();

		return Ok(rules);
	}

	[HttpPost]
	[Authorize(Roles = "Admin")]
	public async Task<IActionResult> Create([FromBody] SaveMaterialPriceRuleRequest request)
	{
		if (string.IsNullOrWhiteSpace(request.MaterialName))
			return BadRequest(new { message = "Malzeme adı zorunludur." });

		if (request.ThicknessMm <= 0)
			return BadRequest(new { message = "Kalınlık 0'dan büyük olmalıdır." });

		if (request.Density <= 0)
			return BadRequest(new { message = "Yoğunluk 0'dan büyük olmalıdır." });

		if (request.MaterialPricePerKg < 0 || request.CuttingPricePerMeter < 0 || request.PiercingPrice < 0 || request.MinSetupFee < 0)
			return BadRequest(new { message = "Fiyat alanları negatif olamaz." });

		if (request.ScrapFactorPercent < 0)
			return BadRequest(new { message = "Fire oranı negatif olamaz." });

		var rule = new MaterialPriceRule
		{
			MaterialName = request.MaterialName.Trim(),
			ThicknessMm = request.ThicknessMm,
			Density = request.Density,
			MaterialPricePerKg = request.MaterialPricePerKg,
			CuttingPricePerMeter = request.CuttingPricePerMeter,
			PiercingPrice = request.PiercingPrice,
			ScrapFactorPercent = request.ScrapFactorPercent,
			MinSetupFee = request.MinSetupFee,
			IsActive = request.IsActive,
			UpdatedAt = DateTime.UtcNow
		};

		_db.MaterialPriceRules.Add(rule);
		await _db.SaveChangesAsync();

		return Ok(new { message = "Fiyat kuralı eklendi.", id = rule.Id });
	}

	[HttpPut("{id:int}")]
	[Authorize(Roles = "Admin")]
	public async Task<IActionResult> Update(int id, [FromBody] SaveMaterialPriceRuleRequest request)
	{
		var rule = await _db.MaterialPriceRules.FirstOrDefaultAsync(x => x.Id == id);
		if (rule == null)
			return NotFound(new { message = "Fiyat kuralı bulunamadı." });

		if (string.IsNullOrWhiteSpace(request.MaterialName))
			return BadRequest(new { message = "Malzeme adı zorunludur." });

		if (request.ThicknessMm <= 0 || request.Density <= 0)
			return BadRequest(new { message = "Kalınlık ve yoğunluk 0'dan büyük olmalıdır." });

		if (request.MaterialPricePerKg < 0 || request.CuttingPricePerMeter < 0 || request.PiercingPrice < 0 || request.MinSetupFee < 0 || request.ScrapFactorPercent < 0)
			return BadRequest(new { message = "Fiyat ve fire alanları negatif olamaz." });

		rule.MaterialName = request.MaterialName.Trim();
		rule.ThicknessMm = request.ThicknessMm;
		rule.Density = request.Density;
		rule.MaterialPricePerKg = request.MaterialPricePerKg;
		rule.CuttingPricePerMeter = request.CuttingPricePerMeter;
		rule.PiercingPrice = request.PiercingPrice;
		rule.ScrapFactorPercent = request.ScrapFactorPercent;
		rule.MinSetupFee = request.MinSetupFee;
		rule.IsActive = request.IsActive;
		rule.UpdatedAt = DateTime.UtcNow;

		await _db.SaveChangesAsync();
		return Ok(new { message = "Fiyat kuralı güncellendi." });
	}

	[HttpDelete("{id:int}")]
	[Authorize(Roles = "Admin")]
	public async Task<IActionResult> Delete(int id)
	{
		var rule = await _db.MaterialPriceRules.FirstOrDefaultAsync(x => x.Id == id);
		if (rule == null)
			return NotFound(new { message = "Fiyat kuralı bulunamadı." });

		_db.MaterialPriceRules.Remove(rule);
		await _db.SaveChangesAsync();
		return Ok(new { message = "Fiyat kuralı silindi." });
	}
}