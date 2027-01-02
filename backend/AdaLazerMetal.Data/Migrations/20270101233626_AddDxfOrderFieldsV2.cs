using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AdaLazerMetal.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddDxfOrderFieldsV2 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "DxfCutLengthMeters",
                table: "Orders",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "DxfEstimatedWeightKg",
                table: "Orders",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DxfFileName",
                table: "Orders",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "DxfIsFason",
                table: "Orders",
                type: "boolean",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DxfMaterialName",
                table: "Orders",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "DxfPiercingCount",
                table: "Orders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "DxfQuantity",
                table: "Orders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DxfStoragePath",
                table: "Orders",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "DxfThicknessMm",
                table: "Orders",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsDxfOrder",
                table: "Orders",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Notes",
                table: "Orders",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DxfCutLengthMeters",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DxfEstimatedWeightKg",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DxfFileName",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DxfIsFason",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DxfMaterialName",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DxfPiercingCount",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DxfQuantity",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DxfStoragePath",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "DxfThicknessMm",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "IsDxfOrder",
                table: "Orders");

            migrationBuilder.DropColumn(
                name: "Notes",
                table: "Orders");
        }
    }
}
