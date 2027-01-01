using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using AdaLazerMetal.Core;
using AdaLazerMetal.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace AdaLazerMetal.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IConfiguration _config;

    public AuthController(AppDbContext db, IConfiguration config)
    {
        _db = db;
        _config = config;
    }

    public record LoginRequest(string Username, string Password);

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        var user = await _db.Users
            .Include(u => u.Company)
            .FirstOrDefaultAsync(u => u.Username == request.Username && u.IsActive);

        if (user == null || user.PasswordHash != DbSeeder.HashPassword(request.Password))
            return Unauthorized(new { message = "Kullanıcı adı veya şifre hatalı." });

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Username),
            new(ClaimTypes.Role, user.Role.ToString()),
            new("ver", user.TokenVersion.ToString())
        };

        if (user.CompanyId.HasValue)
            claims.Add(new("CompanyId", user.CompanyId.Value.ToString()));

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_config["Jwt:Key"]!));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var expiryMinutes = int.TryParse(_config["Jwt:ExpiryMinutes"], out var m) ? m : 1440;

        var token = new JwtSecurityToken(
            issuer: _config["Jwt:Issuer"],
            audience: _config["Jwt:Audience"],
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(expiryMinutes),
            signingCredentials: creds
        );

        return Ok(new
        {
            token = new JwtSecurityTokenHandler().WriteToken(token),
            user = new
            {
                user.Id,
                user.Username,
                Role = user.Role.ToString(),
                user.CompanyId,
                CompanyName = user.Company?.Name,
                user.MustChangePassword
            }
        });
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 8)
            return BadRequest(new { message = "Yeni şifre en az 8 karakter olmalıdır." });

        if (request.CurrentPassword == request.NewPassword)
            return BadRequest(new { message = "Yeni şifre mevcut şifreyle aynı olamaz." });

        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdClaim, out var userId))
            return Unauthorized();

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.IsActive);
        if (user == null)
            return Unauthorized();

        if (user.PasswordHash != DbSeeder.HashPassword(request.CurrentPassword))
            return BadRequest(new { message = "Mevcut şifre hatalı." });

        user.PasswordHash = DbSeeder.HashPassword(request.NewPassword);
        user.MustChangePassword = false;
        user.PasswordChangedAt = DateTime.UtcNow;
        user.TokenVersion++;

        await _db.SaveChangesAsync();

        return Ok(new { message = "Şifre başarıyla güncellendi. Lütfen tekrar giriş yapın." });
    }

    [Authorize(Roles = "Admin")]
    [HttpPost("admin/users/{id:int}/reset-password")]
    public async Task<ActionResult<AdminResetPasswordResponse>> ResetUserPassword(
        int id,
        [FromBody] AdminResetPasswordRequest? request)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (user == null)
            return NotFound(new { message = "Kullanıcı bulunamadı." });

        var tempPassword = string.IsNullOrWhiteSpace(request?.TemporaryPassword)
            ? GenerateTemporaryPassword()
            : request.TemporaryPassword.Trim();

        if (tempPassword.Length < 8)
            return BadRequest(new { message = "Geçici şifre en az 8 karakter olmalıdır." });

        user.PasswordHash = DbSeeder.HashPassword(tempPassword);
        user.MustChangePassword = true;
        user.PasswordChangedAt = DateTime.UtcNow;
        user.TokenVersion++;

        await _db.SaveChangesAsync();

        return Ok(new AdminResetPasswordResponse(user.Id, tempPassword, user.MustChangePassword));
    }

    private static string GenerateTemporaryPassword(int length = 12)
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
        var bytes = RandomNumberGenerator.GetBytes(length);
        var result = new char[length];
        for (int i = 0; i < length; i++)
            result[i] = chars[bytes[i] % chars.Length];
        return new string(result);
    }
}