// ==========================================================
//  COMPRAS (servidor)  -  Google Play Billing
//
//  Fluxo:
//    1. O app (dentro do Play Store / TWA) faz a compra e recebe um
//       "purchaseToken" do Google.
//    2. O app manda esse token para /api/compra (com o login da pessoa).
//    3. O servidor PERGUNTA AO GOOGLE se a compra é real e está paga.
//       Nunca confia no que o app diz.
//    4. Se for real, grava plano + planoAte em usuarios/{uid} e guarda o
//       token em compras/{hash}, para ele não valer duas vezes.
//    5. Por fim, "consome" a compra no Google (isso também a confirma, o
//       que precisa acontecer em até 3 dias, senão o Google devolve o
//       dinheiro) e libera o produto para ser comprado de novo depois.
//
//  Este arquivo não depende de nenhuma biblioteca (só do "crypto" do Node),
//  então dá para testar sem rede: tests/compra.test.mjs.
//
//  Variáveis (Vercel):
//    GOOGLE_PLAY_SERVICE_ACCOUNT  JSON da conta de serviço com acesso ao
//                                 Play Console (se faltar, usa a do Firebase)
// ==========================================================

import { createSign, createHash } from "node:crypto";
import { tipoDoPlano, paraMillis } from "./_plano.js";

export const PACOTE = "com.lurydev.plannexus";

// Os IDs são os que você cria no Play Console (Monetizar > Produtos > Produtos únicos).
// Os mesmos três IDs estão em js/compra.js. Mudou aqui, mude lá.
// Cada compra soma esses dias ao que a pessoa já tem.
export const PRODUTOS = {
    plannexus_passe:     { plano: "passe",     dias: 30 },
    plannexus_temporada: { plano: "temporada", dias: 90 },
    plannexus_anual:     { plano: "anual",     dias: 365 }
};

const DIA_MS = 24 * 60 * 60 * 1000;
const ESCOPO = "https://www.googleapis.com/auth/androidpublisher";
const URL_TOKEN = "https://oauth2.googleapis.com/token";
const URL_API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";

// ---------- validação do pedido ----------

// o token do Google tem só letras, números, ponto, traço e sublinhado
const TOKEN_OK = /^[A-Za-z0-9._\-]{20,1000}$/;

export function validarCorpo(corpo) {
    if (!corpo || typeof corpo !== "object") return { ok: false, erro: "Pedido inválido." };

    const produtoId = typeof corpo.produto === "string" ? corpo.produto : "";
    const token = typeof corpo.token === "string" ? corpo.token : "";

    if (!Object.prototype.hasOwnProperty.call(PRODUTOS, produtoId)) {
        return { ok: false, erro: "Plano desconhecido." };
    }
    if (!TOKEN_OK.test(token)) return { ok: false, erro: "Comprovante de compra inválido." };

    return { ok: true, produtoId, token };
}

// id do documento: o token nunca é gravado inteiro, só o resumo dele
export function hashDoToken(token) {
    return createHash("sha256").update(token).digest("hex");
}

// Soma os dias ao que a pessoa já tem: comprar de novo antes de acabar não perde nada.
export function calcularPlanoAte(dadosUsuario, dias, agora = Date.now()) {
    const ativo = tipoDoPlano(dadosUsuario, agora) === "pago";
    const base = ativo ? Math.max(agora, paraMillis(dadosUsuario.planoAte)) : agora;
    return new Date(base + dias * DIA_MS);
}

// ---------- conta de serviço do Google ----------

// aceita o JSON puro, com aspas por fora ou em base64 (igual ao Firebase em api/nexus.js)
export function lerContaDeServico(texto) {
    let t = String(texto || "").trim();
    if (!t) return null;
    try {
        if (t.startsWith('"') && t.endsWith('"')) t = JSON.parse(t);
        if (!t.startsWith("{")) t = Buffer.from(t, "base64").toString("utf8");
        const conta = JSON.parse(t);
        if (!conta.client_email || !conta.private_key) return null;
        conta.private_key = String(conta.private_key).replace(/\\n/g, "\n");
        return conta;
    } catch (e) {
        return null;
    }
}

const b64url = (x) => Buffer.from(x).toString("base64url");

export function assinarJwt(conta, agora = Date.now()) {
    const iat = Math.floor(agora / 1000);
    const cabeca = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const corpo = b64url(JSON.stringify({
        iss: conta.client_email, scope: ESCOPO, aud: URL_TOKEN, iat, exp: iat + 3600
    }));
    const assinatura = createSign("RSA-SHA256").update(`${cabeca}.${corpo}`).sign(conta.private_key, "base64url");
    return `${cabeca}.${corpo}.${assinatura}`;
}

// ---------- conversa com a API do Google Play ----------

export class ErroPlay extends Error {
    constructor(tipo, mensagem) { super(mensagem); this.tipo = tipo; }   // "config" | "indisponivel"
}

export function criarClientePlay({ conta, buscar = globalThis.fetch, pacote = PACOTE, agora = () => Date.now() }) {
    let acesso = null;   // { valor, venceEm }

    async function pedir(url, opcoes = {}) {
        let resposta;
        try {
            resposta = await buscar(url, { ...opcoes, signal: AbortSignal.timeout(10000) });
        } catch (e) {
            throw new ErroPlay("indisponivel", "Google Play fora do ar: " + e.message);
        }
        return resposta;
    }

    async function tokenDeAcesso() {
        if (acesso && acesso.venceEm - 60000 > agora()) return acesso.valor;

        const resposta = await pedir(URL_TOKEN, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
                assertion: assinarJwt(conta, agora())
            }).toString()
        });
        if (!resposta.ok) {
            throw new ErroPlay(resposta.status >= 500 ? "indisponivel" : "config",
                `Google recusou a conta de serviço (${resposta.status}).`);
        }
        const dados = await resposta.json();
        if (!dados.access_token) throw new ErroPlay("config", "Google não devolveu o token de acesso.");
        acesso = { valor: dados.access_token, venceEm: agora() + (Number(dados.expires_in) || 3000) * 1000 };
        return acesso.valor;
    }

    const caminho = (produtoId, token, sufixo = "") =>
        `${URL_API}/${encodeURIComponent(pacote)}/purchases/products/${encodeURIComponent(produtoId)}/tokens/${encodeURIComponent(token)}${sufixo}`;

    async function chamar(url, metodo) {
        const resposta = await pedir(url, {
            method: metodo,
            headers: { Authorization: "Bearer " + await tokenDeAcesso(), "Content-Type": "application/json" },
            body: metodo === "POST" ? "{}" : undefined
        });
        return resposta;
    }

    return {
        // devolve os dados da compra, ou null se o Google disser que ela não existe
        async consultar(produtoId, token) {
            const r = await chamar(caminho(produtoId, token), "GET");
            if (r.status === 400 || r.status === 404 || r.status === 410) return null;
            if (r.status === 401 || r.status === 403) {
                throw new ErroPlay("config", "A conta de serviço não tem permissão no Play Console.");
            }
            if (!r.ok) throw new ErroPlay("indisponivel", `Google Play respondeu ${r.status}.`);
            return r.json();
        },

        // "consumir" também confirma a compra, e deixa o produto comprável de novo
        async consumir(produtoId, token) {
            const r = await chamar(caminho(produtoId, token, ":consume"), "POST");
            return r.ok;
        },

        async confirmar(produtoId, token) {
            const r = await chamar(caminho(produtoId, token, ":acknowledge"), "POST");
            return r.ok;
        }
    };
}

// ---------- o coração: valida, libera, finaliza ----------
//
// Devolve { status, corpo } para a rota só repassar.
//   200 ok          plano liberado (ou já estava liberado por este mesmo token)
//   202 pendente    pagamento ainda não caiu (ex.: boleto, dinheiro): nada liberado
//   400             compra inexistente/cancelada
//   409             este comprovante já foi usado por OUTRA conta
export async function processarCompra({ db, uid, produtoId, token, play, agora = Date.now() }) {
    const produto = PRODUTOS[produtoId];
    if (!produto) return { status: 400, corpo: { erro: "Plano desconhecido." } };

    // 1) pergunta ao Google
    const compra = await play.consultar(produtoId, token);

    if (!compra) return { status: 400, corpo: { erro: "Não encontramos essa compra na Google Play." } };
    if (compra.productId && compra.productId !== produtoId) {
        return { status: 400, corpo: { erro: "Essa compra é de outro plano." } };
    }
    if (compra.purchaseState === 2) {
        return { status: 202, corpo: { pendente: true, mensagem: "Seu pagamento ainda está sendo processado. O plano é liberado assim que ele for aprovado." } };
    }
    if (compra.purchaseState !== 0) {
        return { status: 400, corpo: { erro: "Essa compra foi cancelada." } };
    }

    // 2) libera o plano, uma única vez por comprovante (transação = sem corrida)
    const refCompra = db.collection("compras").doc(hashDoToken(token));
    const refUsuario = db.collection("usuarios").doc(uid);

    const resultado = await db.runTransaction(async (t) => {
        const jaTem = await t.get(refCompra);
        const snapUsuario = await t.get(refUsuario);
        const dados = snapUsuario.exists ? snapUsuario.data() : null;

        if (jaTem.exists) {
            if (jaTem.data().uid !== uid) return { conflito: true };
            return { planoAte: dados && dados.planoAte, jaLiberado: true };
        }

        const planoAte = calcularPlanoAte(dados, produto.dias, agora);

        t.set(refCompra, {
            uid,
            produto: produtoId,
            plano: produto.plano,
            orderId: String(compra.orderId || ""),
            criadoEm: new Date(agora),
            planoAte
        });
        t.set(refUsuario, { plano: produto.plano, planoAte }, { merge: true });

        return { planoAte, jaLiberado: false };
    });

    if (resultado.conflito) {
        return { status: 409, corpo: { erro: "Esse comprovante já foi usado em outra conta." } };
    }

    // 3) fecha a compra no Google (se falhar, o app tenta de novo e cai aqui outra vez)
    let confirmada = compra.consumptionState === 1;
    if (!confirmada) {
        try {
            confirmada = await play.consumir(produtoId, token);
            if (!confirmada && compra.acknowledgementState !== 1) {
                confirmada = await play.confirmar(produtoId, token);
            }
        } catch (e) {
            console.error("Compra: não foi possível confirmar no Google:", e.message);
        }
    }

    return {
        status: 200,
        corpo: {
            ok: true,
            plano: produto.plano,
            planoAte: new Date(paraMillis(resultado.planoAte)).toISOString(),
            jaLiberado: resultado.jaLiberado,
            confirmada
        }
    };
}
