using netDxf;
using netDxf.Entities;

namespace AdaLazerMetal.Api.Services;

public record DxfAnalysisResult(
	double WidthMm,
	double HeightMm,
	double TotalCutLengthMm,
	int PiercingCount,
	int EntityCount
);

public class DxfAnalyzerService
{
	public DxfAnalysisResult Analyze(Stream dxfStream)
	{
		var doc = DxfDocument.Load(dxfStream)
			?? throw new InvalidOperationException("DXF dosyasý okunamadý veya geçersiz formatta.");

		double totalLength = 0;
		int piercingCount = 0;
		int entityCount = 0;

		double minX = double.MaxValue, minY = double.MaxValue;
		double maxX = double.MinValue, maxY = double.MinValue;

		void UpdateBounds(double x, double y)
		{
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
		}

		// Çizgiler (Line)
		foreach (var line in doc.Entities.Lines)
		{
			entityCount++;
			totalLength += Vector3.Distance(line.StartPoint, line.EndPoint);
			UpdateBounds(line.StartPoint.X, line.StartPoint.Y);
			UpdateBounds(line.EndPoint.X, line.EndPoint.Y);
			piercingCount++;
		}

		// Daireler (Circle)
		foreach (var circle in doc.Entities.Circles)
		{
			entityCount++;
			totalLength += 2 * Math.PI * circle.Radius;
			UpdateBounds(circle.Center.X - circle.Radius, circle.Center.Y - circle.Radius);
			UpdateBounds(circle.Center.X + circle.Radius, circle.Center.Y + circle.Radius);
			piercingCount++;
		}

		// Yaylar (Arc)
		foreach (var arc in doc.Entities.Arcs)
		{
			entityCount++;
			var sweep = arc.EndAngle - arc.StartAngle;
			if (sweep < 0) sweep += 360;
			totalLength += 2 * Math.PI * arc.Radius * (sweep / 360.0);
			UpdateBounds(arc.Center.X - arc.Radius, arc.Center.Y - arc.Radius);
			UpdateBounds(arc.Center.X + arc.Radius, arc.Center.Y + arc.Radius);
			piercingCount++;
		}

		// Kapalý/Açýk Çoklu Çizgiler (Polyline2D)
		foreach (var poly in doc.Entities.Polylines2D)
		{
			entityCount++;
			var verts = poly.Vertexes;
			for (int i = 0; i < verts.Count - 1; i++)
			{
				totalLength += Vector2.Distance(verts[i].Position, verts[i + 1].Position);
				UpdateBounds(verts[i].Position.X, verts[i].Position.Y);
			}
			if (verts.Count > 0)
			{
				UpdateBounds(verts[^1].Position.X, verts[^1].Position.Y);
				if (poly.IsClosed && verts.Count > 2)
					totalLength += Vector2.Distance(verts[^1].Position, verts[0].Position);
			}
			piercingCount++;
		}

		double width = entityCount > 0 ? Math.Max(0, maxX - minX) : 0;
		double height = entityCount > 0 ? Math.Max(0, maxY - minY) : 0;

		return new DxfAnalysisResult(
			WidthMm: Math.Round(width, 2),
			HeightMm: Math.Round(height, 2),
			TotalCutLengthMm: Math.Round(totalLength, 2),
			PiercingCount: Math.Max(1, piercingCount),
			EntityCount: entityCount
		);
	}
}