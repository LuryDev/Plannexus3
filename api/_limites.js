// ==========================================================
//  LIMITES DAS ROTAS PÚBLICAS (sem login)
//
//  Quem tem o link de um evento pode confirmar presença sem conta. O campo-isca
//  e a trava por aparelho barram robôs simples, mas não quem troca de e-mail e de
//  aparelho a cada pedido. Este teto limita o estrago: um evento não aceita mais
//  que MAX_CONFIRMACOES_POR_EVENTO respostas (sim ou não) pelo link público.
//  1000 cobre com folga um casamento grande; mude aqui se precisar de mais.
//
//  (arquivo sem dependências, para ser fácil de testar)
// ==========================================================

export const MAX_CONFIRMACOES_POR_EVENTO = 1000;

export async function confirmacoesAtingiramLimite(db, eventoId, max = MAX_CONFIRMACOES_POR_EVENTO) {
    const resposta = await db.collection("presencas").where("eventoId", "==", eventoId).count().get();
    return resposta.data().count >= max;
}
