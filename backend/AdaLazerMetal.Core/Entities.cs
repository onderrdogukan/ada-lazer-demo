namespace AdaLazerMetal.Core;

public class Company
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? TaxNumber { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string? City { get; set; }          // İl
    public string? District { get; set; }      // İlçe
    public string? Neighborhood { get; set; }  // Mahalle
    public string? AddressDetail { get; set; } // Sokak, Cadde, Bina No vb.
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<User> Users { get; set; } = new List<User>();
    public ICollection<Profile> Profiles { get; set; } = new List<Profile>();
    public ICollection<Product> Products { get; set; } = new List<Product>();
    public ICollection<Part> Parts { get; set; } = new List<Part>();
    public ICollection<Order> Orders { get; set; } = new List<Order>();
    public ICollection<Shipment> Shipments { get; set; } = new List<Shipment>();
    public ICollection<LedgerTransaction> LedgerTransactions { get; set; } = new List<LedgerTransaction>();
    public ICollection<AppFile> Files { get; set; } = new List<AppFile>();
}

public class User
{
    public int Id { get; set; }
    public int? CompanyId { get; set; } // Admin için null
    public Company? Company { get; set; }

    public string Username { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public UserRole Role { get; set; }
    public bool IsActive { get; set; } = true;
    public bool MustChangePassword { get; set; } = false;
    public DateTime? PasswordChangedAt { get; set; }
    public int TokenVersion { get; set; } = 0;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Profile
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public Company Company { get; set; } = null!;

    public string Code { get; set; } = string.Empty;         // Örn: PR-1001
    public string ProfileSpec { get; set; } = string.Empty;  // Örn: 30x30-1,5_6000_Clk
    public int LengthMm { get; set; } = 6000;
    public decimal UnitWeightKg { get; set; }
    public int SentBars { get; set; }                        // Gelen boy
    public int UsedBars { get; set; }                        // Kullanılan boy
    public int ReservedBars { get; set; }                    // Siparişlere ayrılan boy

    public ICollection<ProfileEntry> Entries { get; set; } = new List<ProfileEntry>();
}

public class ProfileEntry
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public int ProfileId { get; set; }
    public Profile Profile { get; set; } = null!;

    public int BarCount { get; set; }
    public decimal TotalWeightKg { get; set; }
    public string? Description { get; set; }
    public DateTime EntryDate { get; set; } = DateTime.UtcNow;
}

public class Product
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public Company Company { get; set; } = null!;

    public string CustomerProductCode { get; set; } = string.Empty;
    public string InternalCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public decimal UnitPrice { get; set; }
    public string? ImageUrl { get; set; }

    public ICollection<ProductPart> ProductParts { get; set; } = new List<ProductPart>();
}

public class Part
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public Company Company { get; set; } = null!;

    public int ProfileId { get; set; }
    public Profile Profile { get; set; } = null!;

    public string CustomerPartCode { get; set; } = string.Empty;
    public string InternalCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int LengthMm { get; set; }
    public decimal UnitPrice { get; set; }
    public string? ImageUrl { get; set; }

    public ICollection<ProductPart> ProductParts { get; set; } = new List<ProductPart>();
}

public class ProductPart
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;

    public int PartId { get; set; }
    public Part Part { get; set; } = null!;

    public int QuantityPerProduct { get; set; }
}

public class Order
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public Company Company { get; set; } = null!;

    public string OrderNo { get; set; } = string.Empty;
    public OrderStatus Status { get; set; } = OrderStatus.PendingApproval;
    public int? QueuePosition { get; set; }
    public int EstimatedDurationSeconds { get; set; }
    public DateTime? EstimatedFinishAt { get; set; }
    public DateTime? CuttingStartedAt { get; set; }
    public int CuttingProgressPercent { get; set; } // 0 - 100
    public decimal TotalAmount { get; set; }
    public bool IsDxfOrder { get; set; } = false;
    public string? DxfFileName { get; set; }
    public string? DxfStoragePath { get; set; }      // Dosya sunucuda saklanıyorsa yolu
    public string? DxfMaterialName { get; set; }
    public decimal? DxfThicknessMm { get; set; }
    public bool? DxfIsFason { get; set; }
    public int? DxfQuantity { get; set; }
    public decimal? DxfCutLengthMeters { get; set; }
    public int? DxfPiercingCount { get; set; }
    public decimal? DxfEstimatedWeightKg { get; set; }
    public string? Notes { get; set; }

    public int CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<OrderItem> Items { get; set; } = new List<OrderItem>();
    public ICollection<Shipment> Shipments { get; set; } = new List<Shipment>();
}

public class OrderItem
{
    public int Id { get; set; }
    public int OrderId { get; set; }
    public Order Order { get; set; } = null!;

    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;

    public int Quantity { get; set; }
    public int TotalPartCount { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal LineTotal { get; set; }
}

public class Shipment
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public Company Company { get; set; } = null!;

    public int OrderId { get; set; }
    public Order Order { get; set; } = null!;

    public string ShipmentNo { get; set; } = string.Empty;
    public decimal NetWeightKg { get; set; }
    public string? PdfUrl { get; set; }
    public DateTime ShippedAt { get; set; } = DateTime.UtcNow;
}

public class LedgerTransaction
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public Company Company { get; set; } = null!;

    public LedgerTransactionType Type { get; set; }
    public string ReferenceNo { get; set; } = string.Empty;
    public string? PaymentMethod { get; set; } // Banka, Nakit vb.
    public string? Description { get; set; }
    public decimal Debit { get; set; }           // Borç
    public decimal Credit { get; set; }          // Alacak / Ödeme
    public decimal? SubtotalExclVat { get; set; }
    public DateTime TransactionDate { get; set; } = DateTime.UtcNow;
}

public class AppFile
{
    public int Id { get; set; }
    public int CompanyId { get; set; }
    public Company Company { get; set; } = null!;

    public FileCategory Category { get; set; }
    public string OriginalFileName { get; set; } = string.Empty;
    public string StoragePath { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public int UploadedByUserId { get; set; }
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
}

public class MaterialPriceRule
{
    public int Id { get; set; }
    public string MaterialName { get; set; } = string.Empty; // Örn: DKP, Paslanmaz, Alüminyum
    public decimal ThicknessMm { get; set; }                 // Örn: 1.5, 2, 3, 5
    public decimal Density { get; set; } = 7.85m;            // g/cm³ (Çelik/DKP: 7.85, Paslanmaz: 7.93, Alüminyum: 2.70)
    public decimal MaterialPricePerKg { get; set; }          // ₺/kg (Malzeme bizdense kullanılır)
    public decimal CuttingPricePerMeter { get; set; }        // ₺/m (Kesim metrajı ücreti)
    public decimal PiercingPrice { get; set; }               // ₺/adet (Delik/patlatma ücreti)
    public decimal ScrapFactorPercent { get; set; } = 20m;   // % Fire oranı (örn: 20 => %20)
    public decimal MinSetupFee { get; set; } = 0m;           // Minimum kurulum/işlem ücreti
    public bool IsActive { get; set; } = true;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class Notification
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public int? OrderId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Subtitle { get; set; } = string.Empty;
    public string Type { get; set; } = "pending"; // "pending" | "approved" | "info"
    public bool IsRead { get; set; } = false;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed record ChangePasswordRequest(
    string CurrentPassword,
    string NewPassword
);

public sealed record AdminResetPasswordRequest(
    string? TemporaryPassword // null gelirse sistem üretir
);

public sealed record AdminResetPasswordResponse(
    int UserId,
    string TemporaryPassword,
    bool MustChangePassword
);
