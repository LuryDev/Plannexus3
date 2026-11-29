// ==========================================================
//  js/limiteLogin.js  -  limite de tentativas de login: 5 por minuto
//
//  Janela deslizante: cada tentativa de entrar com e-mail e senha conta uma vez,
//  acertando ou errando. A 6ª dentro de 60 segundos espera a mais antiga "vencer".
//  Os horários ficam no localStorage, então recarregar a página não zera a conta.
//
//  Como usar (login.html e admin.html):
//      import { limiteLogin } from "./js/limiteLogin.js";
//      const espera = limiteLogin.segundosDeEspera();
//      if (espera > 0) { mostrar("Muitas tentativas. Tente de novo em " + espera + " s."); return; }
//      limiteLogin.registrar();
//      await signInWithEmailAndPassword(...);
//
//  IMPORTANTE - o que este limite é e o que não é:
//  O login é feito direto no Firebase Authentication, que é quem recebe a senha. Este
//  limite roda no navegador: segura erros de digitação em sequência e quem usa a tela do
//  app, mas NÃO impede quem fala direto com o Firebase ou limpa o armazenamento do navegador.
//  A proteção de verdade contra tentativa em massa é a do próprio Firebase (bloqueio
//  temporário "auth/too-many-requests" por IP e por conta), reforçada pelo App Check.
// ==========================================================

export const MAX_TENTATIVAS_POR_MINUTO = 5;
const JANELA_MS = 60 * 1000;
const CHAVE = "plannexus_tentativas_login";

// armazenamento do navegador, ou só memória se ele não deixar usar (modo privado, etc.)
function armazenamentoPadrao() {
    let memoria = null;
    return {
        ler() {
            try { return globalThis.localStorage.getItem(CHAVE); } catch (e) { return memoria; }
        },
        gravar(texto) {
            memoria = texto;
            try { globalThis.localStorage.setItem(CHAVE, texto); } catch (e) { /* fica só na memória */ }
        }
    };
}

export function criarLimitador({
    maximo = MAX_TENTATIVAS_POR_MINUTO,
    janelaMs = JANELA_MS,
    armazenamento = armazenamentoPadrao(),
    agora = () => Date.now()
} = {}) {

    // horários das tentativas ainda dentro da janela (ignora lixo e horários "do futuro")
    function recentes() {
        let lista = [];
        try {
            const lido = JSON.parse(armazenamento.ler() || "[]");
            if (Array.isArray(lido)) lista = lido;
        } catch (e) { /* conteúdo estragado: recomeça */ }
        const t = agora();
        return lista.filter((x) => typeof x === "number" && Number.isFinite(x) && x <= t && t - x < janelaMs).sort((a, b) => a - b);
    }

    return {
        // 0 = pode tentar agora; senão, quantos segundos faltam
        segundosDeEspera() {
            const lista = recentes();
            if (lista.length < maximo) return 0;
            const liberaEm = lista[lista.length - maximo] + janelaMs;   // quando a mais antiga que conta vence
            return Math.max(1, Math.ceil((liberaEm - agora()) / 1000));
        },

        // chame logo antes de mandar a senha ao Firebase
        registrar() {
            const lista = recentes();
            lista.push(agora());
            armazenamento.gravar(JSON.stringify(lista));
        }
    };
}

export const limiteLogin = criarLimitador();

// "Muitas tentativas. Tente de novo em 42 segundos."
export function textoDeEspera(segundos) {
    return "Muitas tentativas de login. Tente de novo em " + segundos + (segundos === 1 ? " segundo." : " segundos.");
}

// Escreve o aviso na tela e vai contando os segundos até liberar (some sozinho no fim).
let relogio = null;
export function mostrarEspera(elemento, limitador = limiteLogin) {
    if (relogio) clearInterval(relogio);
    function atualizar() {
        const falta = limitador.segundosDeEspera();
        if (falta <= 0) {
            clearInterval(relogio); relogio = null;
            elemento.textContent = "";
            return;
        }
        elemento.textContent = textoDeEspera(falta);
    }
    atualizar();
    relogio = setInterval(atualizar, 1000);
}

// Bloqueio temporário do próprio Firebase (vale por IP e por conta)
export const TEXTO_BLOQUEIO_FIREBASE =
    "O acesso foi bloqueado por alguns minutos por excesso de tentativas. Aguarde e tente de novo, ou use \"Esqueci a senha\".";
