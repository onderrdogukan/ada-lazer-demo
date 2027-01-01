using System.Security.Cryptography;
using System.Text;
using AdaLazerMetal.Core;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Data;

public static class DbSeeder
{
    public static async Task SeedAsync(AppDbContext context)
    {
        await context.Database.MigrateAsync();

        if (!await context.Users.AnyAsync(u => u.Role == UserRole.Admin))
        {
            context.Users.Add(new User
            {
                Username = "admin",
                PasswordHash = HashPassword("Admin123!"),
                Role = UserRole.Admin,
                CompanyId = null,
                IsActive = true
            });

            await context.SaveChangesAsync();
        }
    }

    public static string HashPassword(string password)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(password));
        return Convert.ToBase64String(bytes);
    }
}