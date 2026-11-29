// Teste das compras (api/_compra.js) com Google e Firestore de mentira.  node tests/compra.test.mjs
import { generateKeyPairSync, createVerify } from "node:crypto";
import {
    PRODUTOS, validarCorpo, hashDoToken, calcularPlanoAte, lerContaDeServico,
    assinarJwt, criarClientePlay, processarCompra
} from "../api/_compra.js";
import { tipoDoPlano } from "../api/_plano.js";

let falhas = 0;
const t = (nome, got, esp) => {
    const ok = JSON.stringify(got) === JSON.stringify(esp);
    if (!ok) falhas++;
    console.log(ok ? "OK  " : "FALHA", nome, ok ? "" : `-> ${JSON.stringify(got)} (esperado ${JSON.stringify(esp)})`);
};

const DIA = 86400000;
const AGORA = Date.UTC(2026, 10, 29, 12, 0, 0);
const TOKEN = "tok_" + "a".repeat(60) + ".AO-J1Oz_x";

// ---------- validação do pedido ----------
t("corpo ok", validarCorpo({ produto: "plannexus_passe", token: TOKEN }).ok, true);
t("produto inventado", validarCorpo({ produto: "plannexus_gratis", token: TOKEN }).ok, false);
t("produto __proto__", validarCorpo({ produto: "__proto__", token: TOKEN }).ok, false);
t("produto constructor", validarCorpo({ produto: "constructor", token: TOKEN }).ok, false);
t("token curto", validarCorpo({ produto: "plannexus_passe", token: "abc" }).ok, false);
t("token com / e ..", validarCorpo({ produto: "plannexus_passe", token: "../../" + "a".repeat(30) }).ok, false);
t("token com espaço", validarCorpo({ produto: "plannexus_passe", token: "a b".repeat(20) }).ok, false);
t("token número", validarCorpo({ produto: "plannexus_passe", token: 123 }).ok, false);
t("corpo nulo", validarCorpo(null).ok, false);
t("hash estável e sem o token", hashDoToken(TOKEN) === hashDoToken(TOKEN) && !hashDoToken(TOKEN).includes("tok_"), true);
t("hash tem 64 hex", /^[0-9a-f]{64}$/.test(hashDoToken(TOKEN)), true);

// ---------- somar dias ----------
t("sem plano: conta a partir de agora", calcularPlanoAte(null, 30, AGORA).getTime(), AGORA + 30 * DIA);
t("plano vencido: conta a partir de agora", calcularPlanoAte({ plano: "passe", planoAte: new Date(AGORA - DIA) }, 30, AGORA).getTime(), AGORA + 30 * DIA);
t("plano ativo: soma ao que sobrou", calcularPlanoAte({ plano: "anual", planoAte: new Date(AGORA + 10 * DIA) }, 30, AGORA).getTime(), AGORA + 40 * DIA);
t("plano ativo em Timestamp", calcularPlanoAte({ plano: "passe", planoAte: { toMillis: () => AGORA + 5 * DIA } }, 90, AGORA).getTime(), AGORA + 95 * DIA);
t("plano de nome estranho = sem plano", calcularPlanoAte({ plano: "vip", planoAte: new Date(AGORA + 99 * DIA) }, 30, AGORA).getTime(), AGORA + 30 * DIA);

// ---------- conta de serviço + JWT ----------
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
const conta = { client_email: "play@projeto.iam.gserviceaccount.com", private_key: pem };

t("lê JSON puro", lerContaDeServico(JSON.stringify(conta)).client_email, conta.client_email);
t("lê base64", lerContaDeServico(Buffer.from(JSON.stringify(conta)).toString("base64")).client_email, conta.client_email);
t("lê JSON com aspas por fora", lerContaDeServico(JSON.stringify(JSON.stringify(conta))).client_email, conta.client_email);
t("lê chave com \\n escrito", lerContaDeServico(JSON.stringify({ ...conta, private_key: pem.replace(/\n/g, "\\n") })).private_key, pem);
t("vazio -> null", lerContaDeServico(""), null);
t("lixo -> null", lerContaDeServico("não é json"), null);
t("sem chave -> null", lerContaDeServico(JSON.stringify({ client_email: "x" })), null);

{
    const jwt = assinarJwt(conta, AGORA);
    const [c, p, s] = jwt.split(".");
    const corpo = JSON.parse(Buffer.from(p, "base64url").toString());
    t("jwt: emissor", corpo.iss, conta.client_email);
    t("jwt: escopo", corpo.scope, "https://www.googleapis.com/auth/androidpublisher");
    t("jwt: expira em 1 h", corpo.exp - corpo.iat, 3600);
    t("jwt: cabeçalho RS256", JSON.parse(Buffer.from(c, "base64url").toString()).alg, "RS256");
    const v = createVerify("RSA-SHA256").update(`${c}.${p}`);
    t("jwt: assinatura confere com a chave pública", v.verify(publicKey, s, "base64url"), true);
}

// ---------- Google de mentira ----------
function googleDeMentira({ compras = {}, tokenOk = true, statusGet } = {}) {
    const chamadas = [];
    const buscar = async (url, op = {}) => {
        chamadas.push({ url, metodo: op.method, auth: op.headers && op.headers.Authorization });
        const resp = (status, json) => ({ ok: status >= 200 && status < 300, status, json: async () => json });
        if (url.startsWith("https://oauth2.googleapis.com/token")) {
            return tokenOk ? resp(200, { access_token: "ACESSO", expires_in: 3600 }) : resp(401, {});
        }
        const m = url.match(/applications\/([^/]+)\/purchases\/products\/([^/]+)\/tokens\/([^/:]+)(:\w+)?$/);
        if (!m) return resp(404, {});
        const [, pacote, produto, tok, acao] = m;
        const chave = decodeURIComponent(tok);
        const compra = compras[chave];
        if (acao === ":consume") { if (compra) compra.consumptionState = 1; return resp(compra ? 204 : 400, {}); }
        if (acao === ":acknowledge") { if (compra) compra.acknowledgementState = 1; return resp(compra ? 204 : 400, {}); }
        if (statusGet) return resp(statusGet, {});
        if (!compra || decodeURIComponent(produto) !== compra.productId) return resp(400, {});
        return resp(200, compra);
    };
    return { buscar, chamadas };
}

const compraPaga = (extra = {}) => ({ productId: "plannexus_temporada", purchaseState: 0, consumptionState: 0, acknowledgementState: 0, orderId: "GPA.1234", ...extra });
const cliente = (g) => criarClientePlay({ conta, buscar: g.buscar, agora: () => AGORA });

// ---------- banco de mentira (só o que usamos) ----------
function bancoDeMentira(inicial = {}) {
    const dados = new Map(Object.entries(inicial));
    const ref = (c, id) => ({ chave: `${c}/${id}` });
    const snap = (chave) => ({ exists: dados.has(chave), data: () => dados.get(chave) });
    return {
        dados,
        collection: (c) => ({ doc: (id) => ref(c, id) }),
        async runTransaction(fn) {
            const escritas = [];
            const r = await fn({
                get: async (rf) => snap(rf.chave),
                set: (rf, v, opc) => escritas.push([rf.chave, v, opc])
            });
            for (const [k, v, opc] of escritas) dados.set(k, opc && opc.merge ? { ...(dados.get(k) || {}), ...v } : v);
            return r;
        }
    };
}

const base = (db, g, extra = {}) => ({ db, uid: "ana", produtoId: "plannexus_temporada", token: TOKEN, play: cliente(g), agora: AGORA, ...extra });

// compra normal
{
    const g = googleDeMentira({ compras: { [TOKEN]: compraPaga() } });
    const db = bancoDeMentira();
    const r = await processarCompra(base(db, g));
    t("compra boa: 200", r.status, 200);
    t("compra boa: plano", r.corpo.plano, "temporada");
    t("compra boa: 90 dias", r.corpo.planoAte, new Date(AGORA + 90 * DIA).toISOString());
    t("compra boa: usuário gravado", db.dados.get("usuarios/ana").plano, "temporada");
    t("compra boa: plano vale como pago", tipoDoPlano(db.dados.get("usuarios/ana"), AGORA), "pago");
    t("compra boa: comprovante guardado com o uid", db.dados.get(`compras/${hashDoToken(TOKEN)}`).uid, "ana");
    t("compra boa: token inteiro NÃO é gravado", JSON.stringify([...db.dados.values()]).includes(TOKEN), false);
    t("compra boa: consumida no Google", r.corpo.confirmada, true);
    t("compra boa: consumo feito uma vez", g.chamadas.filter((c) => c.metodo === "POST" && c.url.endsWith(":consume")).length, 1);
    t("usa o token de acesso", g.chamadas.find((c) => c.url.includes("/purchases/")).auth, "Bearer ACESSO");
    t("pede o token de acesso uma vez só (cache)", g.chamadas.filter((c) => c.url.startsWith("https://oauth2")).length, 1);

    // mesmo token, mesma conta: não soma de novo
    const r2 = await processarCompra(base(db, g));
    t("repetir mesmo token: 200", r2.status, 200);
    t("repetir mesmo token: não soma de novo", db.dados.get("usuarios/ana").planoAte.getTime(), AGORA + 90 * DIA);
    t("repetir mesmo token: marcado jaLiberado", r2.corpo.jaLiberado, true);

    // mesmo token, OUTRA conta
    const r3 = await processarCompra(base(db, g, { uid: "bia" }));
    t("token de outra conta: 409", r3.status, 409);
    t("token de outra conta: bia sem plano", db.dados.has("usuarios/bia"), false);
}

// comprar de novo antes de acabar soma
{
    const T2 = TOKEN + "2";
    const g = googleDeMentira({ compras: { [TOKEN]: compraPaga(), [T2]: compraPaga({ productId: "plannexus_passe" }) } });
    const db = bancoDeMentira();
    await processarCompra(base(db, g));
    const r = await processarCompra(base(db, g, { token: T2, produtoId: "plannexus_passe", agora: AGORA + 10 * DIA }));
    t("renovar antes de acabar soma", r.corpo.planoAte, new Date(AGORA + 90 * DIA + 30 * DIA).toISOString());
}

// pendente / cancelada / inexistente / produto trocado
{
    const g = googleDeMentira({ compras: { [TOKEN]: compraPaga({ purchaseState: 2 }) } });
    const db = bancoDeMentira();
    const r = await processarCompra(base(db, g));
    t("pendente: 202", r.status, 202);
    t("pendente: nada liberado", db.dados.size, 0);
}
{
    const g = googleDeMentira({ compras: { [TOKEN]: compraPaga({ purchaseState: 1 }) } });
    const db = bancoDeMentira();
    const r = await processarCompra(base(db, g));
    t("cancelada: 400", r.status, 400);
    t("cancelada: nada liberado", db.dados.size, 0);
}
{
    const g = googleDeMentira({ compras: {} });
    const db = bancoDeMentira();
    const r = await processarCompra(base(db, g));
    t("token inventado: 400", r.status, 400);
    t("token inventado: nada liberado", db.dados.size, 0);
}
{   // comprou o PASSE (barato) mas diz que é o ANUAL
    const g = googleDeMentira({ compras: { [TOKEN]: compraPaga({ productId: "plannexus_passe" }) } });
    const db = bancoDeMentira();
    const r = await processarCompra(base(db, g, { produtoId: "plannexus_anual" }));
    t("passe vendido como anual: recusa", r.status, 400);
    t("passe vendido como anual: nada liberado", db.dados.size, 0);
}
{   // o Google responde com productId diferente do pedido
    const g = googleDeMentira({ compras: { [TOKEN]: compraPaga({ productId: "plannexus_anual" }) } });
    g.buscar.bind(null);
    const cl = cliente(g);
    const orig = cl.consultar;
    cl.consultar = async () => compraPaga({ productId: "plannexus_passe" });
    const db = bancoDeMentira();
    const r = await processarCompra({ db, uid: "ana", produtoId: "plannexus_anual", token: TOKEN, play: cl, agora: AGORA });
    t("resposta com outro productId: recusa", r.status, 400);
}
{   // produto desconhecido direto na função
    const g = googleDeMentira();
    const r = await processarCompra(base(bancoDeMentira(), g, { produtoId: "constructor" }));
    t("produto desconhecido: 400", r.status, 400);
}

// falhas do Google
{
    const g = googleDeMentira({ tokenOk: false });
    let erro = null;
    try { await processarCompra(base(bancoDeMentira(), g)); } catch (e) { erro = e.tipo; }
    t("conta de serviço recusada -> erro de config", erro, "config");
}
{
    const g = googleDeMentira({ statusGet: 403 });
    let erro = null;
    try { await processarCompra(base(bancoDeMentira(), g)); } catch (e) { erro = e.tipo; }
    t("403 do Play -> erro de config", erro, "config");
}
{
    const g = googleDeMentira({ statusGet: 503 });
    let erro = null;
    try { await processarCompra(base(bancoDeMentira(), g)); } catch (e) { erro = e.tipo; }
    t("503 do Play -> indisponível (app tenta de novo)", erro, "indisponivel");
}
{
    const g = { buscar: async () => { throw new Error("sem rede"); }, chamadas: [] };
    let erro = null;
    try { await processarCompra(base(bancoDeMentira(), g)); } catch (e) { erro = e.tipo; }
    t("sem rede -> indisponível", erro, "indisponivel");
}

// consumo falha: o plano continua liberado, e uma nova tentativa fecha a compra
{
    const g = googleDeMentira({ compras: { [TOKEN]: compraPaga() } });
    const buscarOriginal = g.buscar;
    let quebrar = true;
    g.buscar = async (url, op) => (quebrar && url.includes(":consume") ? { ok: false, status: 500, json: async () => ({}) } : buscarOriginal(url, op));
    const db = bancoDeMentira();
    const r = await processarCompra(base(db, g));
    t("consumo falhou: plano liberado mesmo assim", r.status === 200 && db.dados.get("usuarios/ana").plano === "temporada", true);
    t("consumo falhou: ainda tenta confirmar (acknowledge)", r.corpo.confirmada, true);
    t("consumo falhou: caiu no acknowledge", g.chamadas.some((c) => c.url.endsWith(":acknowledge")), true);
}

// o token de acesso é pedido de novo quando vence
{
    const g = googleDeMentira({ compras: { [TOKEN]: compraPaga() } });
    let agora = AGORA;
    const cl = criarClientePlay({ conta, buscar: g.buscar, agora: () => agora });
    await cl.consultar("plannexus_temporada", TOKEN);
    agora += 30 * 60000;
    await cl.consultar("plannexus_temporada", TOKEN);
    t("acesso ainda válido: reaproveita", g.chamadas.filter((c) => c.url.startsWith("https://oauth2")).length, 1);
    agora += 40 * 60000;
    await cl.consultar("plannexus_temporada", TOKEN);
    t("acesso vencido: pede outro", g.chamadas.filter((c) => c.url.startsWith("https://oauth2")).length, 2);
}

// o token vai codificado na URL
{
    const g = googleDeMentira({ compras: {} });
    await cliente(g).consultar("plannexus_passe", "a.b-c_d" + "x".repeat(20));
    const url = g.chamadas.find((c) => c.url.includes("/purchases/")).url;
    t("URL usa o pacote do app", url.includes("/applications/com.lurydev.plannexus/"), true);
}

t("catálogo: 3 produtos com 30/90/365 dias", Object.values(PRODUTOS).map((p) => p.dias), [30, 90, 365]);

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
