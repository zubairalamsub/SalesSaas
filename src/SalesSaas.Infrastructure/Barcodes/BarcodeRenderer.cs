using SalesSaas.Domain.Barcodes;
using SalesSaas.Domain.Common;
using ZXing;
using ZXing.Common;
using ZXing.Rendering;

namespace SalesSaas.Infrastructure.Barcodes;

public enum BarcodeOutputFormat { Png, Svg }

public interface IBarcodeRenderer
{
    byte[] Render(string code, BarcodeSymbology sym, BarcodeOutputFormat fmt, int widthPx, int heightPx, bool includeText);
}

public sealed class ZXingBarcodeRenderer : IBarcodeRenderer
{
    public byte[] Render(string code, BarcodeSymbology sym, BarcodeOutputFormat fmt, int w, int h, bool includeText)
    {
        Validate(code, sym);
        var writer = new BarcodeWriterPixelData
        {
            Format = MapSymbology(sym),
            Options = new EncodingOptions { Width = w, Height = h, Margin = 2, PureBarcode = !includeText }
        };
        var pixels = writer.Write(code);
        return fmt switch
        {
            BarcodeOutputFormat.Svg => RenderSvg(code, sym, w, h, includeText),
            _ => PixelDataToPng(pixels)
        };
    }

    private static BarcodeFormat MapSymbology(BarcodeSymbology sym) => sym switch
    {
        BarcodeSymbology.EAN13 => BarcodeFormat.EAN_13,
        BarcodeSymbology.UPCA => BarcodeFormat.UPC_A,
        BarcodeSymbology.CODE128 => BarcodeFormat.CODE_128,
        BarcodeSymbology.CODE39 => BarcodeFormat.CODE_39,
        BarcodeSymbology.QR => BarcodeFormat.QR_CODE,
        BarcodeSymbology.DATAMATRIX => BarcodeFormat.DATA_MATRIX,
        BarcodeSymbology.GS1_128 => BarcodeFormat.CODE_128,
        _ => throw new NotSupportedException($"Unsupported symbology {sym}")
    };

    private static void Validate(string code, BarcodeSymbology sym)
    {
        if (string.IsNullOrWhiteSpace(code)) throw new InvalidBarcodeException("Empty code");
        switch (sym)
        {
            case BarcodeSymbology.EAN13:
                if (!Ean13.IsValid(code)) throw new InvalidBarcodeException("Invalid EAN-13");
                break;
            case BarcodeSymbology.UPCA:
                if (!UpcA.IsValid(code)) throw new InvalidBarcodeException("Invalid UPC-A");
                break;
        }
    }

    private static byte[] PixelDataToPng(PixelData pixels)
    {
        using var ms = new MemoryStream();
        WritePng(ms, pixels);
        return ms.ToArray();
    }

    private static void WritePng(Stream stream, PixelData pixels)
    {
        using var writer = new BinaryWriter(stream, System.Text.Encoding.ASCII, leaveOpen: true);
        writer.Write(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A });

        var ihdr = new byte[13];
        WriteBe(ihdr, 0, (uint)pixels.Width);
        WriteBe(ihdr, 4, (uint)pixels.Height);
        ihdr[8] = 8;
        ihdr[9] = 6;
        ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
        WriteChunk(writer, "IHDR", ihdr);

        var raw = new byte[(pixels.Width * 4 + 1) * pixels.Height];
        int ri = 0, pi = 0;
        for (int y = 0; y < pixels.Height; y++)
        {
            raw[ri++] = 0;
            for (int x = 0; x < pixels.Width; x++)
            {
                raw[ri++] = pixels.Pixels[pi + 2];
                raw[ri++] = pixels.Pixels[pi + 1];
                raw[ri++] = pixels.Pixels[pi + 0];
                raw[ri++] = pixels.Pixels[pi + 3];
                pi += 4;
            }
        }
        var compressed = Compress(raw);
        WriteChunk(writer, "IDAT", compressed);
        WriteChunk(writer, "IEND", Array.Empty<byte>());
    }

    private static void WriteBe(byte[] buf, int offset, uint value)
    {
        buf[offset] = (byte)(value >> 24);
        buf[offset + 1] = (byte)(value >> 16);
        buf[offset + 2] = (byte)(value >> 8);
        buf[offset + 3] = (byte)value;
    }

    private static void WriteChunk(BinaryWriter w, string type, byte[] data)
    {
        var typeBytes = System.Text.Encoding.ASCII.GetBytes(type);
        var lenBuf = new byte[4];
        WriteBe(lenBuf, 0, (uint)data.Length);
        w.Write(lenBuf);
        w.Write(typeBytes);
        w.Write(data);
        var crc = Crc32(typeBytes.Concat(data).ToArray());
        var crcBuf = new byte[4];
        WriteBe(crcBuf, 0, crc);
        w.Write(crcBuf);
    }

    private static byte[] Compress(byte[] input)
    {
        using var output = new MemoryStream();
        output.WriteByte(0x78);
        output.WriteByte(0x9C);
        using (var deflate = new System.IO.Compression.DeflateStream(output, System.IO.Compression.CompressionLevel.Optimal, leaveOpen: true))
        {
            deflate.Write(input, 0, input.Length);
        }
        uint adler = Adler32(input);
        var adlerBuf = new byte[4];
        WriteBe(adlerBuf, 0, adler);
        output.Write(adlerBuf);
        return output.ToArray();
    }

    private static uint Adler32(byte[] data)
    {
        uint a = 1, b = 0;
        foreach (var x in data) { a = (a + x) % 65521; b = (b + a) % 65521; }
        return (b << 16) | a;
    }

    private static readonly uint[] CrcTable = BuildCrcTable();
    private static uint[] BuildCrcTable()
    {
        var t = new uint[256];
        for (uint n = 0; n < 256; n++)
        {
            uint c = n;
            for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xedb88320 ^ (c >> 1) : c >> 1;
            t[n] = c;
        }
        return t;
    }

    private static uint Crc32(byte[] data)
    {
        uint c = 0xffffffff;
        foreach (var b in data) c = CrcTable[(c ^ b) & 0xff] ^ (c >> 8);
        return c ^ 0xffffffff;
    }

    private static byte[] RenderSvg(string code, BarcodeSymbology sym, int w, int h, bool includeText)
    {
        var bitMatrix = new MultiFormatWriter().encode(code, MapSymbology(sym), w, h);
        var sb = new System.Text.StringBuilder();
        sb.Append($"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {bitMatrix.Width} {bitMatrix.Height + (includeText ? 14 : 0)}' width='{w}' height='{h}'>");
        sb.Append($"<rect width='100%' height='100%' fill='white'/>");
        for (int y = 0; y < bitMatrix.Height; y++)
        {
            for (int x = 0; x < bitMatrix.Width; x++)
            {
                if (bitMatrix[x, y])
                    sb.Append($"<rect x='{x}' y='{y}' width='1' height='1' fill='black'/>");
            }
        }
        if (includeText)
            sb.Append($"<text x='50%' y='{bitMatrix.Height + 12}' font-size='10' text-anchor='middle' font-family='monospace'>{System.Net.WebUtility.HtmlEncode(code)}</text>");
        sb.Append("</svg>");
        return System.Text.Encoding.UTF8.GetBytes(sb.ToString());
    }
}
