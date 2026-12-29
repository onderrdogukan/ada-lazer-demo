namespace AdaLazerMetal.Core;

public enum UserRole
{
    Admin = 1,
    Customer = 2
}

public enum OrderStatus
{
    PendingApproval = 0,
    InQueue = 1,
    Cutting = 2,
    Completed = 3,
    Shipped = 4,
    Cancelled = 5
}

public enum LedgerTransactionType
{
    Invoice = 1, // Borç (Fatura)
    Payment = 2  // Alacak (Tahsilat)
}

public enum FileCategory
{
    Shared = 1,     // Gönderilen / Alınan
    Image = 2,      // Görseller
    CadDrawing = 3,  // Çizim Dosyaları (.dwg, .dxf, .step)
    Pdf = 4,
}