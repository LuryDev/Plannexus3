// Teste de api/_arquivos.js.  Antes: python3 tests/gerar_arquivos_de_teste.py tests/fixtures   Depois: node tests/arquivos.test.mjs
import { readFileSync } from "node:fs";
import { validarArquivo, tipoReal, maxBase64, MAX_BYTES_DOCUMENTO } from "../api/_arquivos.js";
const F = (n) => readFileSync(new URL("./fixtures/" + n, import.meta.url));
let falhas = 0;
const t = (nome, got, esp) => { const ok = JSON.stringify(got) === JSON.stringify(esp); if (!ok) falhas++; console.log(ok ? "OK  " : "FALHA", nome, ok ? "" : `-> ${JSON.stringify(got)} (esperado ${JSON.stringify(esp)})`); };
const aceita = (nome, ext, arq) => t("aceita   " + nome, validarArquivo(ext, F(arq)).ok, true);
const recusa = (nome, ext, arq, trecho) => { const r = validarArquivo(ext, F(arq)); t("recusa   " + nome, r.ok === false && (!trecho || r.erro.includes(trecho)), true); };

// legítimos (gerados por Word/Excel/PDF/JPEG reais e pelo LibreOffice para .doc/.xls)
aceita("PDF real", "pdf", "ok.pdf");
aceita("DOCX real", "docx", "ok.docx");
aceita("XLSX real", "xlsx", "ok.xlsx");
aceita("DOC real (OLE)", "doc", "ok.doc");
aceita("XLS real (OLE)", "xls", "ok.xls");
aceita("JPEG real", "jpeg", "ok.jpg");

// extensão trocada: o conteúdo manda
recusa("XLSX com nome .docx", "docx", "xlsx_disfarcado_de_docx.docx", "DOCX");
recusa("DOCX com nome .xlsx", "xlsx", "docx_disfarcado_de_xlsx.xlsx", "XLSX");
recusa("PDF com nome .docx", "docx", "pdf_disfarcado_de_docx.docx");
recusa("DOCX com nome .pdf", "pdf", "ok.docx");
recusa("DOC (OLE) com nome .xls", "xls", "ok.doc");
recusa("XLS (OLE) com nome .doc", "doc", "ok.xls");
recusa("PDF com nome .jpg", "jpeg", "ok.pdf");
recusa("JPEG com nome .pdf", "pdf", "ok.jpg");

// lixo disfarçado
recusa("texto como PDF", "pdf", "texto_disfarcado_de_pdf.pdf");
recusa("executável como PDF", "pdf", "exe_disfarcado_de_pdf.pdf");
recusa("HTML como JPG", "jpeg", "html_disfarcado_de_jpg.jpg");
recusa("arquivo vazio", "pdf", "vazio.pdf");
recusa("zip qualquer como DOCX", "docx", "zip_qualquer.docx");
recusa("zip sem [Content_Types].xml", "docx", "docx_sem_content_types.docx");

// truncados / corrompidos
recusa("PDF cortado ao meio", "pdf", "pdf_truncado.pdf");
recusa("JPEG cortado ao meio", "jpeg", "jpg_truncado.jpg");
recusa("DOCX cortado ao meio", "docx", "docx_truncado.docx");

// perigosos
recusa("DOCX com macro", "docx", "docx_com_macro.docx", "macros");
recusa("XLSX com macro", "xlsx", "xlsx_com_macro.xlsx", "macros");
recusa("DOC com macro", "doc", "doc_com_macro.doc", "macros");
recusa("PDF com JavaScript", "pdf", "pdf_com_js.pdf", "scripts");
recusa("PDF com /Launch", "pdf", "pdf_launch.pdf", "scripts");
recusa("zip com caminho ../..", "docx", "docx_path_traversal.docx");
recusa("zip criptografado", "docx", "docx_criptografado.docx");
recusa("bomba de zip (200 MB descompactado)", "docx", "bomba.docx");

// extensão desconhecida
t("recusa   extensão .exe", validarArquivo("exe", F("ok.pdf")).ok, false);

// tipo real, sem olhar o nome
t("tipoReal pdf", tipoReal(F("ok.pdf")), "pdf");
t("tipoReal docx", tipoReal(F("ok.docx")), "docx");
t("tipoReal xlsx (renomeado)", tipoReal(F("xlsx_disfarcado_de_docx.docx")), "xlsx");
t("tipoReal doc", tipoReal(F("ok.doc")), "doc");
t("tipoReal xls", tipoReal(F("ok.xls")), "xls");
t("tipoReal jpeg", tipoReal(F("ok.jpg")), "jpeg");
t("tipoReal texto", tipoReal(F("html_disfarcado_de_jpg.jpg")), null);

// tamanho
t("maxBase64(2MB) cobre 2MB exatos", maxBase64(MAX_BYTES_DOCUMENTO) >= Math.ceil(MAX_BYTES_DOCUMENTO / 3) * 4, true);
t("maxBase64 recusa o dobro", maxBase64(MAX_BYTES_DOCUMENTO) < MAX_BYTES_DOCUMENTO * 2, true);

// falso positivo: PDFs "compactados" (bytes aleatórios) de 2 MB não podem ser recusados por acaso
{
    let x = 123456789;
    const prox = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x & 255; };   // xorshift, sempre os mesmos números
    let recusados = 0;
    for (let n = 0; n < 60; n++) {
        const miolo = Buffer.alloc(2 * 1024 * 1024 - 100);
        for (let i = 0; i < miolo.length; i++) miolo[i] = prox();
        const pdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), miolo, Buffer.from("\n%%EOF\n")]);
        if (!validarArquivo("pdf", pdf).ok) recusados++;
    }
    t("60 PDFs de 2 MB com bytes aleatórios: nenhum recusado à toa", recusados, 0);
}
console.log(falhas ? `\n${falhas} falha(s)` : "\nTodos passaram");
process.exit(falhas ? 1 : 0);
