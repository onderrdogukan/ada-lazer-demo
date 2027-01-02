using AdaLazerMetal.Core;
using Microsoft.EntityFrameworkCore;

namespace AdaLazerMetal.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Company> Companies => Set<Company>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Profile> Profiles => Set<Profile>();
    public DbSet<ProfileEntry> ProfileEntries => Set<ProfileEntry>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Part> Parts => Set<Part>();
    public DbSet<ProductPart> ProductParts => Set<ProductPart>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<Shipment> Shipments => Set<Shipment>();
    public DbSet<LedgerTransaction> LedgerTransactions => Set<LedgerTransaction>();
    public DbSet<AppFile> Files => Set<AppFile>();
    public DbSet<MaterialPriceRule> MaterialPriceRules => Set<MaterialPriceRule>();
    public DbSet<Notification> Notifications => Set<Notification>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<User>()
            .HasIndex(u => u.Username)
            .IsUnique();

        modelBuilder.Entity<Profile>()
            .Property(p => p.UnitWeightKg).HasPrecision(18, 2);

        modelBuilder.Entity<ProfileEntry>()
            .Property(e => e.TotalWeightKg).HasPrecision(18, 2);

        modelBuilder.Entity<Product>()
            .Property(p => p.UnitPrice).HasPrecision(18, 2);

        modelBuilder.Entity<Part>()
            .Property(p => p.UnitPrice).HasPrecision(18, 2);

        modelBuilder.Entity<Shipment>()
            .Property(s => s.NetWeightKg).HasPrecision(18, 2);

        modelBuilder.Entity<LedgerTransaction>(b =>
        {
            b.Property(l => l.Debit).HasPrecision(18, 2);
            b.Property(l => l.Credit).HasPrecision(18, 2);
            b.Property(l => l.SubtotalExclVat).HasPrecision(18, 2);
        });

        // Ürün - Parça reçetesinde aynı parçanın iki kez eklenmesini önle
        modelBuilder.Entity<ProductPart>()
            .HasIndex(pp => new { pp.ProductId, pp.PartId })
            .IsUnique();
    }
}