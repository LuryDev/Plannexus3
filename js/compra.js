// ==========================================================
//  js/compra.js  -  compra dos planos pela Google Play (dentro do app)
//
//  Funciona só no app instalado pela Play Store (Trusted Web Activity com
//  "Google Play Billing" ligado). No navegador comum não existe
//  getDigitalGoodsService, e aí a tela mostra "compre pelo app".
//
//  Fluxo:  PaymentRequest abre a tela de pagamento da Google
//          -> o app recebe o purchaseToken
//          -> manda para o servidor (/api/compra), que confere com o Google
//          -> só então a compra é dada como concluída para a Google.
//
//  O dinheiro nunca passa por aqui. O plano só é liberado pelo servidor.
// ==========================================================

export const BILLING = "https://play.google.com/billing";
export const LINK_DO_APP = "https://play.google.com/store/apps/details?id=com.lurydev.plannexus";

// Os IDs que você cria no Play Console. Mesmos três de api/_compra.js.
export const PRODUTOS_PLAY = {
    passe: "plannexus_passe",
    temporada: "plannexus_temporada",
    anual: "plannexus_anual"
};

export function compraDisponivel(win = window) {
    return typeof win.getDigitalGoodsService === "function" && typeof win.PaymentRequest === "function";
}

async function servicoPlay(win) {
    if (!compraDisponivel(win)) return null;
    try {
        return await win.getDigitalGoodsService(BILLING);
    } catch (e) {
        return null;   // o app não foi empacotado com Play Billing, ou não veio da Play Store
    }
}

// "enviar(produtoId, token)" fala com o servidor e devolve { status, corpo }
// (quem chama sabe o login da pessoa; este módulo não).
// Devolve sempre { estado, mensagem } com estado:
//   "ok" | "pendente" | "cancelado" | "indisponivel" | "erro"
export async function comprarPlano(idPlano, { enviar, win = window } = {}) {
    const produtoId = PRODUTOS_PLAY[idPlano];
    if (!produtoId) return { estado: "erro", mensagem: "Plano desconhecido." };

    const servico = await servicoPlay(win);
    if (!servico) {
        return { estado: "indisponivel", mensagem: "A compra só funciona no app Plannexus instalado pela Google Play." };
    }

    let resposta;
    try {
        const pedido = new win.PaymentRequest(
            [{ supportedMethods: BILLING, data: { sku: produtoId } }],
            { total: { label: "Total", amount: { currency: "USD", value: "0" } } }   // exigido pela API, ignorado pela Play
        );
        resposta = await pedido.show();
    } catch (e) {
        if (e && (e.name === "AbortError" || e.name === "NotAllowedError")) {
            return { estado: "cancelado", mensagem: "Compra cancelada. Nada foi cobrado." };
        }
        return { estado: "erro", mensagem: "Não foi possível abrir a tela de pagamento da Google Play." };
    }

    const detalhes = (resposta && resposta.details) || {};
    const token = detalhes.purchaseToken || detalhes.token || "";

    let r;
    try {
        r = await enviar(produtoId, token);
    } catch (e) {
        await resposta.complete("unknown").catch(() => {});
        return { estado: "erro", mensagem: "Seu pagamento passou, mas não conseguimos liberar o plano agora. Abra esta tela de novo daqui a pouco: ele é liberado sozinho." };
    }

    if (r.status === 200 && r.corpo && r.corpo.ok) {
        await resposta.complete("success").catch(() => {});
        return { estado: "ok", mensagem: "Plano liberado! Obrigado por apoiar o Plannexus.", planoAte: r.corpo.planoAte };
    }
    if (r.status === 202) {
        await resposta.complete("unknown").catch(() => {});
        return { estado: "pendente", mensagem: (r.corpo && r.corpo.mensagem) || "Seu pagamento ainda está sendo processado." };
    }

    await resposta.complete("fail").catch(() => {});
    return { estado: "erro", mensagem: (r.corpo && r.corpo.erro) || "Não foi possível confirmar a compra." };
}

// Compras que a Google já cobrou mas o servidor ainda não registrou
// (a internet caiu, o app fechou no meio...). Chamar ao abrir a tela de planos.
// Devolve quantas foram liberadas.
export async function recuperarCompras({ enviar, win = window } = {}) {
    const servico = await servicoPlay(win);
    if (!servico || typeof servico.listPurchases !== "function") return 0;

    let compras = [];
    try { compras = await servico.listPurchases(); } catch (e) { return 0; }

    const porId = Object.fromEntries(Object.entries(PRODUTOS_PLAY).map(([plano, id]) => [id, plano]));
    let liberadas = 0;

    for (const c of compras || []) {
        if (!c || !porId[c.itemId] || !c.purchaseToken) continue;
        try {
            const r = await enviar(c.itemId, c.purchaseToken);
            if (r.status === 200 && r.corpo && r.corpo.ok) liberadas++;
        } catch (e) { /* tenta de novo na próxima abertura */ }
    }
    return liberadas;
}
