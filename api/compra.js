// ==========================================================
//  /api/compra  -  libera o plano depois de uma compra na Google Play
//
//  POST { produto: "plannexus_passe" | "plannexus_temporada" | "plannexus_anual",
//         token: "<purchaseToken que a Google Play entregou ao app>" }
//  Cabeçalho: Authorization: Bearer <login do Firebase>
//
//  O servidor confirma a compra direto com o Google (nunca confia no app),
//  grava plano/planoAte em usuarios/{uid} e fecha a compra no Google Play.
//  A lógica toda está em _compra.js (testável sem rede).
//
//  Variáveis: FIREBASE_SERVICE_ACCOUNT e, de preferência,
//  GOOGLE_PLAY_SERVICE_ACCOUNT (conta de serviço liberada no Play Console).
// ==========================================================

import { iniciarFirebase, verificarToken } from "./nexus.js";
import { validarCorpo, processarCompra, criarClientePlay, lerContaDeServico, ErroPlay } from "./_compra.js";

let play = null;   // reaproveita o token de acesso do Google entre chamadas

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });

    if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
        return res.status(500).json({ erro: "Servidor não configurado." });
    }

    const conta = lerContaDeServico(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT);
    if (!conta) {
        console.error("Compra: conta de serviço do Google Play ausente ou inválida.");
        return res.status(500).json({ erro: "As compras ainda não foram configuradas no servidor." });
    }

    let fb;
    let usuario;
    try {
        fb = await iniciarFirebase();
        const cabecalho = String(req.headers.authorization || "");
        const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7) : "";
        usuario = await verificarToken(token, fb.projectId);
    } catch (erro) {
        return res.status(401).json({ erro: "Sessão inválida. Entre novamente." });
    }

    let corpo;
    try {
        corpo = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    } catch (e) {
        return res.status(400).json({ erro: "Pedido inválido." });
    }

    const pedido = validarCorpo(corpo);
    if (!pedido.ok) return res.status(400).json({ erro: pedido.erro });

    if (!play) play = criarClientePlay({ conta });

    try {
        const r = await processarCompra({
            db: fb.db, uid: usuario.uid, produtoId: pedido.produtoId, token: pedido.token, play
        });
        return res.status(r.status).json(r.corpo);
    } catch (erro) {
        console.error("Compra: falha:", erro.tipo || "", erro.message);
        if (erro instanceof ErroPlay && erro.tipo === "config") {
            return res.status(500).json({ erro: "As compras estão com um problema de configuração. Tente de novo mais tarde; seu pagamento não se perde." });
        }
        return res.status(503).json({ erro: "Não deu para confirmar sua compra agora. Tente de novo em instantes; seu pagamento não se perde." });
    }
}
