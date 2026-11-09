import pytest


@pytest.fixture
def digital_pdf():
    """A small synthetic invoice; no customer documents or personal data."""
    def create(*, mode=0, white=False, image=False, rotation=0, cropped=False, sparse=False):
        rows = (["ACME"] if sparse else [
            "ACME SAMPLE SUPPLIES", "SALES INVOICE", "Invoice No. 0000000042",
            "Date: 11/06/2026", "SOLD TO: SAMPLE CUSTOMER", "TIN: 123-456-789",
            "Item Description    Unit    Quantity    Unit Price    Amount",
            "USB Power Adapter    piece    1    850.00    850.00", "VATable Sales 758.93",
            "VAT 91.07", "TOTAL AMOUNT DUE 850.00", "DATE ISSUED:",
        ])
        stream = b"BT /F1 12 Tf " + f"{mode} Tr ".encode()
        if white:
            stream += b"1 1 1 rg "
        for index, row in enumerate(rows):
            stream += f"1 0 0 1 40 {760 - index * 28} Tm ({row}) Tj\n".encode()
        stream += b"ET\n"
        if image:
            stream += b"q 500 0 0 600 30 100 cm /Im1 Do Q\n"
        objects = [
            b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            (b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
             + (b"/CropBox [20 20 575 822] " if cropped else b"")
             + f"/Rotate {rotation} ".encode()
             + b"/Resources << /Font << /F1 4 0 R >> /XObject << /Im1 6 0 R >> >> /Contents 5 0 R >>"),
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
            b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"endstream",
            (b"<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray "
             b"/BitsPerComponent 8 /Length 1 >>\nstream\n\xff\nendstream"),
        ]
        result = bytearray(b"%PDF-1.4\n")
        offsets = [0]
        for index, obj in enumerate(objects, 1):
            offsets.append(len(result))
            result.extend(f"{index} 0 obj\n".encode() + obj + b"\nendobj\n")
        xref = len(result)
        result.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
        for offset in offsets[1:]:
            result.extend(f"{offset:010} 00000 n \n".encode())
        result.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
        return bytes(result)
    return create
