// ==========================================================
//  VALIDAÇÃO DO CONTEÚDO REAL DOS ARQUIVOS ENVIADOS
//
//  Usado por api/anexos.js (documentos do evento) e api/lista.js (comprovante
//  do Pix, enviado por pessoas SEM login). Não confia no nome nem no tipo que o
//  navegador diz: olha dentro do arquivo.
//
//  O que confere:
//   PDF   começa com %PDF-, termina com %%EOF e não tem JavaScript nem /Launch
//   DOCX  é um zip de verdade com [Content_Types].xml e word/document.xml
//   XLSX  é um zip de verdade com [Content_Types].xml e xl/workbook.xml
//   DOC   arquivo OLE cujo diretório tem o fluxo "WordDocument"
//   XLS   arquivo OLE cujo diretório tem o fluxo "Workbook" (ou "Book")
//   JPEG  começa com FFD8FF e termina com FFD9
//   e em todos: sem macros (vbaProject / _VBA_PROJECT), sem zip criptografado,
//   sem nomes de caminho suspeitos e sem "bomba de zip" (tamanho descompactado).
//
//  LIMITES: nada é descompactado aqui; só se leem os nomes e tamanhos do zip.
//  Isto não é antivírus: reduz o risco, não o zera (um PDF pode esconder
//  JavaScript dentro de fluxos compactados). Os arquivos são sempre servidos
//  para download, com o tipo vindo da extensão já validada.
//
//  (arquivo sem dependências, para ser fácil de testar)
// ==========================================================

export const MAX_BYTES_DOCUMENTO = 2 * 1024 * 1024;     // documentos do evento
export const MAX_BYTES_COMPROVANTE = 420000;            // comprovante do Pix (~400 KB)

const MAX_ENTRADAS_ZIP = 5000;
const MAX_DESCOMPACTADO_ZIP = 100 * 1024 * 1024;        // contra "bomba de zip"

// tamanho máximo do texto base64 para um arquivo de N bytes (com folga),
// para recusar antes de decodificar
export function maxBase64(bytes) {
    return Math.ceil(bytes / 3) * 4 + 4;
}

// ---------- zip (docx / xlsx): só lê a lista de nomes ----------

export function lerZip(bytes) {
    const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) return null;

    // fim do diretório central (assinatura 0x06054b50), procurado de trás para frente
    let fim = -1;
    const menor = Math.max(0, buf.length - 22 - 65535);
    for (let i = buf.length - 22; i >= menor; i--) {
        if (buf.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
    }
    if (fim < 0) return null;

    const total = buf.readUInt16LE(fim + 10);
    const tamanhoDir = buf.readUInt32LE(fim + 12);
    const inicioDir = buf.readUInt32LE(fim + 16);
    if (total === 0xffff || tamanhoDir === 0xffffffff || inicioDir === 0xffffffff) return null;   // zip64: não esperado
    if (total === 0 || total > MAX_ENTRADAS_ZIP) return null;
    if (inicioDir + tamanhoDir > fim) return null;

    const nomes = [];
    let descompactado = 0;
    let pos = inicioDir;
    for (let n = 0; n < total; n++) {
        if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) return null;
        const flags = buf.readUInt16LE(pos + 8);
        const tam = buf.readUInt32LE(pos + 24);
        const tamNome = buf.readUInt16LE(pos + 28);
        const tamExtra = buf.readUInt16LE(pos + 30);
        const tamComentario = buf.readUInt16LE(pos + 32);
        if (flags & 1) return null;                                    // entrada criptografada
        if (pos + 46 + tamNome > buf.length) return null;
        const nome = buf.toString("utf8", pos + 46, pos + 46 + tamNome);
        if (nome.startsWith("/") || nome.includes("..") || nome.includes("\\") || nome.includes("\0")) return null;
        descompactado += tam;
        if (descompactado > MAX_DESCOMPACTADO_ZIP) return null;
        nomes.push(nome);
        pos += 46 + tamNome + tamExtra + tamComentario;
    }
    return { nomes, descompactado };
}

function zipDeOffice(bytes, entradaObrigatoria) {
    const zip = lerZip(bytes);
    if (!zip) return { ok: false, erro: "invalido" };
    const tem = (n) => zip.nomes.includes(n);
    if (!tem("[Content_Types].xml") || !tem(entradaObrigatoria)) return { ok: false, erro: "invalido" };
    if (zip.nomes.some((n) => /vbaProject\.bin$/i.test(n))) return { ok: false, erro: "macro" };
    return { ok: true };
}

// ---------- OLE (doc / xls antigos) ----------
// Lê o diretório do arquivo e devolve os nomes dos fluxos/pastas. Procurar o texto solto
// não serve: "Book" aparece, por exemplo, em estilos do Word ("Book Title").

const ASSINATURA_OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export function lerOle(bytes) {
    const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    if (buf.length < 1536 || !buf.subarray(0, 8).equals(ASSINATURA_OLE)) return null;

    const deslocamento = buf.readUInt16LE(30);                   // tamanho do setor = 2^deslocamento
    if (deslocamento !== 9 && deslocamento !== 12) return null;
    const setor = 1 << deslocamento;
    const qtdFat = buf.readUInt32LE(44);
    const primeiroDir = buf.readUInt32LE(48);
    if (qtdFat < 1 || qtdFat > 109) return null;                  // arquivos até ~7 MB cabem nos 109 do cabeçalho

    const totalSetores = Math.floor((buf.length - setor) / setor);
    const inicio = (sid) => (sid + 1) * setor;

    // tabela de alocação (FAT)
    const fat = [];
    for (let k = 0; k < qtdFat; k++) {
        const sid = buf.readUInt32LE(76 + k * 4);
        if (sid >= totalSetores) return null;
        const base = inicio(sid);
        if (base + setor > buf.length) return null;
        for (let o = 0; o < setor; o += 4) fat.push(buf.readUInt32LE(base + o));
    }

    // cadeia de setores do diretório
    const nomes = [];
    let sid = primeiroDir;
    let visitados = 0;
    while (sid < 0xfffffffa) {
        if (sid >= totalSetores || ++visitados > totalSetores) return null;   // fora do arquivo ou ciclo
        const base = inicio(sid);
        if (base + setor > buf.length) return null;
        for (let o = 0; o < setor; o += 128) {
            const tipo = buf[base + o + 66];                       // 0 vazio, 1 pasta, 2 fluxo, 5 raiz
            const tamNome = buf.readUInt16LE(base + o + 64);
            if (tipo === 0 || tamNome < 2 || tamNome > 64) continue;
            nomes.push(buf.toString("utf16le", base + o, base + o + tamNome - 2));
        }
        sid = fat[sid] === undefined ? 0xfffffffe : fat[sid];
    }
    return nomes.length ? nomes : null;
}

function ole(bytes, fluxos) {
    const nomes = lerOle(bytes);
    if (!nomes) return { ok: false, erro: "invalido" };
    if (!fluxos.some((f) => nomes.includes(f))) return { ok: false, erro: "invalido" };
    if (nomes.includes("_VBA_PROJECT") || nomes.includes("VBA") || nomes.includes("Macros")) return { ok: false, erro: "macro" };
    return { ok: true };
}

// ---------- PDF ----------

export function pdfSeguro(bytes) {
    const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    if (buf.length < 20 || buf.toString("latin1", 0, 5) !== "%PDF-") return { ok: false, erro: "invalido" };
    if (!buf.toString("latin1", Math.max(0, buf.length - 1024)).includes("%%EOF")) return { ok: false, erro: "invalido" };
    // PDFs com script ou ação de abrir programa não são aceitos
    // "/JS" sozinho pode aparecer por acaso dentro de fluxos compactados; por isso só conta
    // quando vem como entrada de dicionário: /JS (texto), /JS <hex> ou /JS 12 0 R
    if (/\/JavaScript(?![A-Za-z])|\/Launch(?![A-Za-z])|\/JS\s*[(<]|\/JS\s+\d+\s+\d+\s+R/.test(buf.toString("latin1"))) {
        return { ok: false, erro: "script" };
    }
    return { ok: true };
}

// ---------- JPEG ----------

export function jpegValido(bytes) {
    const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    if (buf.length < 20 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return { ok: false, erro: "invalido" };
    let fim = buf.length;
    while (fim > 2 && buf[fim - 1] === 0) fim--;                  // alguns aparelhos deixam zeros no final
    if (buf[fim - 2] !== 0xff || buf[fim - 1] !== 0xd9) return { ok: false, erro: "invalido" };
    return { ok: true };
}

// ---------- tipo real, independente do nome ----------

export function tipoReal(bytes) {
    if (Buffer.from(bytes).toString("latin1", 0, 5) === "%PDF-") return "pdf";
    if (jpegValido(bytes).ok) return "jpeg";
    const zip = lerZip(bytes);
    if (zip) {
        if (zip.nomes.includes("word/document.xml")) return "docx";
        if (zip.nomes.includes("xl/workbook.xml")) return "xlsx";
        return "zip";
    }
    const nomesOle = lerOle(bytes);
    if (nomesOle) {
        if (nomesOle.includes("WordDocument")) return "doc";
        if (nomesOle.includes("Workbook") || nomesOle.includes("Book")) return "xls";
        return "ole";
    }
    return null;
}

// ---------- validação para as rotas ----------

const MENSAGEM_DE = {
    invalido: (ext) => "O conteúdo do arquivo não corresponde ao tipo " + ext.toUpperCase() + ".",
    macro: () => "Arquivos com macros não são aceitos. Salve uma cópia sem macros e envie de novo.",
    script: () => "PDFs com scripts embutidos não são aceitos. Gere o PDF de novo (por exemplo, imprimindo como PDF)."
};

// ext: extensão declarada ("pdf", "docx", "xlsx", "doc", "xls", "jpeg")
export function validarArquivo(ext, bytes) {
    let r;
    if (ext === "pdf") r = pdfSeguro(bytes);
    else if (ext === "docx") r = zipDeOffice(bytes, "word/document.xml");
    else if (ext === "xlsx") r = zipDeOffice(bytes, "xl/workbook.xml");
    else if (ext === "doc") r = ole(bytes, ["WordDocument"]);
    else if (ext === "xls") r = ole(bytes, ["Workbook", "Book"]);
    else if (ext === "jpeg" || ext === "jpg") r = jpegValido(bytes);
    else r = { ok: false, erro: "invalido" };

    if (r.ok) return { ok: true };
    return { ok: false, erro: (MENSAGEM_DE[r.erro] || MENSAGEM_DE.invalido)(ext) };
}
