"""Gera os arquivos usados por tests/arquivos.test.mjs (reais e adulterados).

Uso:   python3 tests/gerar_arquivos_de_teste.py tests/fixtures
Precisa de: python-docx, openpyxl, reportlab, pillow, pypdf e do LibreOffice (soffice)
para criar os .doc/.xls antigos. Se o LibreOffice faltar, os testes de .doc/.xls são pulados.
"""
import os, shutil, struct, subprocess, sys, zipfile

from docx import Document
from openpyxl import Workbook
from PIL import Image
from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas

saida = sys.argv[1] if len(sys.argv) > 1 else "tests/fixtures"
os.makedirs(saida, exist_ok=True)
os.chdir(saida)

# ---- legítimos ----
d = Document(); d.add_paragraph("Contrato de teste"); d.save("ok.docx")
wb = Workbook(); wb.active["A1"] = "orçamento"; wb.save("ok.xlsx")
c = canvas.Canvas("ok.pdf"); c.drawString(100, 750, "Comprovante de teste"); c.save()
Image.new("RGB", (200, 120), (90, 50, 211)).save("ok.jpg", "JPEG", quality=80)
for formato, origem in (("doc:MS Word 97", "ok.docx"), ("xls:MS Excel 97", "ok.xlsx")):
    try:
        subprocess.run(["soffice", "--headless", "--convert-to", formato, "--outdir", ".", origem], capture_output=True, timeout=180)
    except Exception as erro:
        print("LibreOffice indisponível:", erro)

# ---- adulterados ----
shutil.copy("ok.xlsx", "xlsx_disfarcado_de_docx.docx")
shutil.copy("ok.docx", "docx_disfarcado_de_xlsx.xlsx")
shutil.copy("ok.pdf", "pdf_disfarcado_de_docx.docx")
open("texto_disfarcado_de_pdf.pdf", "wb").write(b"isso nao e um pdf, so texto " * 50)
open("exe_disfarcado_de_pdf.pdf", "wb").write(b"MZ\x90\x00" + os.urandom(2000))
open("html_disfarcado_de_jpg.jpg", "wb").write(b"<html><script>alert(1)</script></html>" * 10)
for nome in ("ok.pdf", "ok.jpg", "ok.docx"):
    bruto = open(nome, "rb").read()
    base, ext = os.path.splitext(nome)
    open(f"{'pdf' if ext=='.pdf' else 'jpg' if ext=='.jpg' else 'docx'}_truncado{ext}", "wb").write(bruto[: len(bruto) // 2])

z = zipfile.ZipFile("zip_qualquer.docx", "w"); z.writestr("malware.exe", b"MZ" + b"0" * 100); z.close()
z = zipfile.ZipFile("docx_sem_content_types.docx", "w"); z.writestr("word/document.xml", "<x/>"); z.close()

def copia_com_extra(origem, destino, nome_extra, conteudo):
    src = zipfile.ZipFile(origem); z = zipfile.ZipFile(destino, "w")
    for n in src.namelist(): z.writestr(n, src.read(n))
    z.writestr(nome_extra, conteudo); z.close()

copia_com_extra("ok.docx", "docx_com_macro.docx", "word/vbaProject.bin", b"macro")
copia_com_extra("ok.xlsx", "xlsx_com_macro.xlsx", "xl/vbaProject.bin", b"macro")
copia_com_extra("ok.docx", "docx_path_traversal.docx", "../../evil.txt", b"x")

w = PdfWriter(); w.append(PdfReader("ok.pdf")); w.add_js("app.alert('oi')"); w.write("pdf_com_js.pdf")
raw = open("ok.pdf", "rb").read(); i = raw.rfind(b"%%EOF")
open("pdf_launch.pdf", "wb").write(raw[:i] + b"\n1 0 obj<</S/Launch/F(cmd.exe)>>endobj\n%%EOF\n")

b = bytearray(open("ok.docx", "rb").read()); i = 0   # entrada criptografada: liga o bit 0 do flag
while True:
    i = b.find(b"PK\x01\x02", i)
    if i < 0: break
    b[i + 8] |= 1; i += 4
open("docx_criptografado.docx", "wb").write(bytes(b))

z = zipfile.ZipFile("bomba.docx", "w", zipfile.ZIP_DEFLATED)   # ~200 MB descompactado, ~230 KB no disco
z.writestr("[Content_Types].xml", "<x/>"); z.writestr("word/document.xml", "<x/>")
for k in range(200): z.writestr(f"word/lixo{k}.bin", b"\0" * (1024 * 1024))
z.close()

open("vazio.pdf", "wb").write(b"")

if os.path.exists("ok.doc"):   # .doc com macro: renomeia uma entrada do diretório OLE para "_VBA_PROJECT"
    b = bytearray(open("ok.doc", "rb").read())
    setor = 1 << struct.unpack_from("<H", b, 30)[0]
    base = (struct.unpack_from("<I", b, 48)[0] + 1) * setor
    novo = "_VBA_PROJECT".encode("utf-16le") + b"\0\0"
    alvo = 128   # 2ª entrada do diretório (um fluxo auxiliar)
    b[base + alvo: base + alvo + 64] = novo + b"\0" * (64 - len(novo))
    struct.pack_into("<H", b, base + alvo + 64, len(novo))
    open("doc_com_macro.doc", "wb").write(bytes(b))
print("arquivos de teste gerados em", os.getcwd())
