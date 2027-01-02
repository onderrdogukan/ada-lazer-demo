using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace AdaLazerMetal.Data.Migrations
{
    /// <inheritdoc />
    public partial class SyncPendingModelChanges : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MaterialPriceRules",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    MaterialName = table.Column<string>(type: "text", nullable: false),
                    ThicknessMm = table.Column<decimal>(type: "numeric", nullable: false),
                    Density = table.Column<decimal>(type: "numeric", nullable: false),
                    MaterialPricePerKg = table.Column<decimal>(type: "numeric", nullable: false),
                    CuttingPricePerMeter = table.Column<decimal>(type: "numeric", nullable: false),
                    PiercingPrice = table.Column<decimal>(type: "numeric", nullable: false),
                    ScrapFactorPercent = table.Column<decimal>(type: "numeric", nullable: false),
                    MinSetupFee = table.Column<decimal>(type: "numeric", nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MaterialPriceRules", x => x.Id);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MaterialPriceRules");
        }
    }
}
