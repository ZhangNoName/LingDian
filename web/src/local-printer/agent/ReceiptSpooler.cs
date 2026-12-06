// Compiled by the Windows print assistant with the desktop .NET Framework.
using System;
using System.Drawing;
using System.Drawing.Printing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public static class ReceiptSpooler {
    // EM_FORMATRANGE uses twips (1/1440 inch); PrinterSettings uses 1/100 inch.
    const int FormatRange = 0x0439;
    const int BodyTwips = 136 * 20;
    const int MarginTwips = 14 * 20;

    [StructLayout(LayoutKind.Sequential)]
    struct Rect {
        public int Left, Top, Right, Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct FormatRequest {
        public IntPtr Device, Target;
        public Rect Area, Page;
        public int First, Last;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr window, int message, IntPtr render, ref FormatRequest request);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr window, int message, IntPtr render, IntPtr request);

    static int Format(RichTextBox box, Graphics graphics, int offset, Rect area, bool draw) {
        IntPtr dc = graphics.GetHdc();
        try {
            var request = new FormatRequest {
                Device = dc, Target = dc, Page = area, Area = area, First = offset, Last = -1
            };
            return SendMessage(box.Handle, FormatRange, draw ? new IntPtr(1) : IntPtr.Zero, ref request).ToInt32();
        } finally {
            SendMessage(box.Handle, FormatRange, IntPtr.Zero, IntPtr.Zero);
            graphics.ReleaseHdc(dc);
        }
    }

    static int PdfHeight(RichTextBox box, PrintDocument document) {
        // Short receipts get a close cut. Long ones continue onto subsequent sheets.
        int low = 100, high = 1200;
        using (var measure = document.PrinterSettings.CreateMeasurementGraphics()) {
            while (low < high) {
                int mid = (low + high) / 2;
                var area = new Rect { Right = BodyTwips, Bottom = (int)(mid * 14.4) - 2 * MarginTwips };
                if (Format(box, measure, 0, area, false) >= box.TextLength) high = mid;
                else low = mid + 1;
            }
        }
        return low;
    }

    public static void Submit(string printer, string title, string receipt, string rtf, string fileName) {
        using (var document = new PrintDocument())
        using (var box = new RichTextBox())
        using (var font = new Font("Microsoft YaHei", 10)) {
            box.DetectUrls = false;
            box.Font = font;
            if (String.IsNullOrEmpty(rtf)) box.Text = receipt;
            else box.Rtf = rtf;

            document.DocumentName = title;
            document.PrinterSettings.PrinterName = printer;
            if (!document.PrinterSettings.IsValid) throw new InvalidOperationException("Printer unavailable");
            document.PrintController = new StandardPrintController();
            if (!String.IsNullOrEmpty(fileName)) {
                document.PrinterSettings.PrintToFile = true;
                document.PrinterSettings.PrintFileName = fileName;
                document.DefaultPageSettings.PaperSize = new PaperSize("58 mm", 228, PdfHeight(box, document));
            }
            int offset = 0;
            document.PrintPage += (sender, page) => {
                var printable = page.PageSettings.PrintableArea;
                int width = (int)(printable.Width * 14.4);
                int height = (int)(printable.Height * 14.4);
                int left = Math.Max(0, Math.Min(MarginTwips, (width - BodyTwips) / 2));
                var area = new Rect { Left = left, Right = Math.Min(width, left + BodyTwips),
                                      Top = MarginTwips, Bottom = height - MarginTwips };
                int next = Format(box, page.Graphics, offset, area, true);
                if (next <= offset) throw new InvalidOperationException("Printable area too small");
                offset = next;
                page.HasMorePages = offset < box.TextLength;
            };
            document.Print();
        }
    }
}
