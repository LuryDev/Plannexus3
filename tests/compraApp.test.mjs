// Teste do módulo de compra do app (js/compra.js) com a Google Play de mentira.  node tests/compraApp.test.mjs
import { compraDisponivel, comprarPlano, recuperarCompras, PRODUTOS_PLAY } from "../js/compra.js";
import { PRODUTOS } from "../api/_compra.js";

let falhas = 0;
const t = (nome, got, esp) => { const ok = JSON.stringify(got) === JSON.stringify(esp); if (!ok) falhas++; console.log(ok ? "OK  " : "FALHA", nome, ok ? "" : `-> ${JSON.stringify(got)} (esperado ${JSON.stringify(esp)})`); };

// janela de mentira: "mostrar" decide o que a tela de pagamento da Google faz
function janela({ mostrar, compras = [], semServico = false, semApi = false } = {}) {
    const log = { pedidos: [], completou: [] };
    const w = {};
    if (!semApi) {
        w.getDigitalGoodsService = async () => { if (semServico) throw new Error("não é da Play"); return { listPurchases: async () => compras }; };
        w.PaymentRequest = class {
            constructor(metodos, detalhes) { log.pedidos.push({ metodos, detalhes }); }
            async show() {
                const d = await mostrar();
                return { details: d, complete: async (r) => { log.completou.push(r); } };
            }
        };
    }
    return { w, log };
}
const TOKEN = "t".repeat(40);

// os IDs do app e do servidor são os mesmos
t("ids do app = ids do servidor", Object.values(PRODUTOS_PLAY).sort(), Object.keys(PRODUTOS).sort());
t("navegador comum: sem compra", compraDisponivel({}), false);
t("app da Play: compra disponível", compraDisponivel(janela().w), true);

{   // compra boa
    const { w, log } = janela({ mostrar: async () => ({ purchaseToken: TOKEN }) });
    const enviados = [];
    const r = await comprarPlano("anual", { win: w, enviar: async (p, tk) => { enviados.push([p, tk]); return { status: 200, corpo: { ok: true, planoAte: "2027-11-29T12:00:00.000Z" } }; } });
    t("boa: estado ok", r.estado, "ok");
    t("boa: pediu o SKU certo", log.pedidos[0].metodos[0].data.sku, "plannexus_anual");
    t("boa: método é Play Billing", log.pedidos[0].metodos[0].supportedMethods, "https://play.google.com/billing");
    t("boa: mandou produto+token ao servidor", enviados, [["plannexus_anual", TOKEN]]);
    t("boa: completou com success", log.completou, ["success"]);
}
{   // token no formato antigo (details.token)
    const { w } = janela({ mostrar: async () => ({ token: TOKEN }) });
    let visto = null;
    await comprarPlano("passe", { win: w, enviar: async (p, tk) => { visto = tk; return { status: 200, corpo: { ok: true } }; } });
    t("aceita details.token (formato antigo)", visto, TOKEN);
}
{   // pessoa cancela
    const { w } = janela({ mostrar: async () => { const e = new Error("x"); e.name = "AbortError"; throw e; } });
    let chamou = false;
    const r = await comprarPlano("passe", { win: w, enviar: async () => { chamou = true; } });
    t("cancelou: estado", r.estado, "cancelado");
    t("cancelou: servidor nem foi chamado", chamou, false);
}
{   // servidor recusa
    const { w, log } = janela({ mostrar: async () => ({ purchaseToken: TOKEN }) });
    const r = await comprarPlano("passe", { win: w, enviar: async () => ({ status: 409, corpo: { erro: "Esse comprovante já foi usado em outra conta." } }) });
    t("recusada: estado erro com a mensagem", [r.estado, r.mensagem], ["erro", "Esse comprovante já foi usado em outra conta."]);
    t("recusada: completou com fail", log.completou, ["fail"]);
}
{   // pendente
    const { w, log } = janela({ mostrar: async () => ({ purchaseToken: TOKEN }) });
    const r = await comprarPlano("passe", { win: w, enviar: async () => ({ status: 202, corpo: { pendente: true, mensagem: "processando" } }) });
    t("pendente: estado", r.estado, "pendente");
    t("pendente: completou com unknown", log.completou, ["unknown"]);
}
{   // internet cai depois de pagar
    const { w, log } = janela({ mostrar: async () => ({ purchaseToken: TOKEN }) });
    const r = await comprarPlano("passe", { win: w, enviar: async () => { throw new Error("offline"); } });
    t("offline: estado erro", r.estado, "erro");
    t("offline: mensagem tranquiliza (pagamento não se perde)", /ele é liberado sozinho/.test(r.mensagem), true);
    t("offline: NÃO marca como falha na Google", log.completou, ["unknown"]);
}
{   // navegador / app sem Play Billing
    t("sem API: indisponível", (await comprarPlano("passe", { win: janela({ semApi: true }).w, enviar: async () => ({}) })).estado, "indisponivel");
    t("serviço recusa: indisponível", (await comprarPlano("passe", { win: janela({ semServico: true }).w, enviar: async () => ({}) })).estado, "indisponivel");
}
t("plano inventado", (await comprarPlano("vip", { win: janela().w, enviar: async () => ({}) })).estado, "erro");

// recuperar compras pendentes
{
    const { w } = janela({ compras: [
        { itemId: "plannexus_passe", purchaseToken: TOKEN },
        { itemId: "outro_produto", purchaseToken: TOKEN },
        { itemId: "plannexus_anual" },
        null
    ] });
    const enviados = [];
    const n = await recuperarCompras({ win: w, enviar: async (p, tk) => { enviados.push(p); return { status: 200, corpo: { ok: true } }; } });
    t("recupera: só as compras do Plannexus com token", enviados, ["plannexus_passe"]);
    t("recupera: conta 1", n, 1);
}
{
    const { w } = janela({ compras: [{ itemId: "plannexus_passe", purchaseToken: TOKEN }] });
    t("recupera: servidor fora do ar não quebra", await recuperarCompras({ win: w, enviar: async () => { throw new Error("x"); } }), 0);
    t("recupera: em navegador comum, 0", await recuperarCompras({ win: {}, enviar: async () => ({}) }), 0);
}

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
