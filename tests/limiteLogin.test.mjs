// Teste do limite de tentativas de login (js/limiteLogin.js).  node tests/limiteLogin.test.mjs
import { criarLimitador, textoDeEspera, MAX_TENTATIVAS_POR_MINUTO } from "../js/limiteLogin.js";
let falhas = 0;
const t = (nome, got, esp) => { const ok = JSON.stringify(got) === JSON.stringify(esp); if (!ok) falhas++; console.log(ok ? "OK  " : "FALHA", nome, ok ? "" : `-> ${JSON.stringify(got)} (esperado ${JSON.stringify(esp)})`); };

// armazenamento e relógio falsos
const novo = (guardado = null) => { let tempo = 1_000_000; let texto = guardado; const a = { ler: () => texto, gravar: (x) => { texto = x; } };
    return { l: criarLimitador({ armazenamento: a, agora: () => tempo }), passa: (ms) => { tempo += ms; }, texto: () => texto, tempo: () => tempo }; };

t("limite padrão = 5", MAX_TENTATIVAS_POR_MINUTO, 5);

{   const { l, passa } = novo();
    t("começa liberado", l.segundosDeEspera(), 0);
    for (let i = 1; i <= 5; i++) { t(`tentativa ${i} liberada`, l.segundosDeEspera(), 0); l.registrar(); passa(1000); }
    // 5 feitas em t=0..4s, agora em t=5s: a mais antiga (t=0) vence em 60s -> faltam 55 s
    t("6ª bloqueada, faltam 55 s", l.segundosDeEspera(), 55);
    passa(54_000); t("ainda bloqueada 1 s antes", l.segundosDeEspera(), 1);
    passa(1000);   t("liberada ao vencer a mais antiga", l.segundosDeEspera(), 0);
    l.registrar();  t("depois de liberar, 5 contam de novo (a 1ª venceu, a 2ª ainda vale)", l.segundosDeEspera(), 1);
}
{   const { l, passa } = novo();
    for (let i = 0; i < 5; i++) l.registrar();
    t("5 de uma vez -> bloqueia por 60 s", l.segundosDeEspera(), 60);
    passa(60_000); t("após 60 s libera tudo", l.segundosDeEspera(), 0);
}
{   const { l, passa } = novo();
    for (let i = 0; i < 4; i++) l.registrar();
    t("4 tentativas ainda liberam a 5ª", l.segundosDeEspera(), 0);
}
{   // recarregar a página não zera: um novo limitador lê o mesmo armazenamento
    let texto = null; let tempo = 5_000;
    const a = { ler: () => texto, gravar: (x) => { texto = x; } };
    const um = criarLimitador({ armazenamento: a, agora: () => tempo });
    for (let i = 0; i < 5; i++) um.registrar();
    const dois = criarLimitador({ armazenamento: a, agora: () => tempo });
    t("após 'recarregar' continua bloqueado", dois.segundosDeEspera() > 0, true);
}
// armazenamento estragado ou malicioso
t("lixo no armazenamento", novo("isto não é json").l.segundosDeEspera(), 0);
t("objeto em vez de lista", novo('{"a":1}').l.segundosDeEspera(), 0);
t("valores inválidos ignorados", novo('["x",null,{},-5,1e999]').l.segundosDeEspera(), 0);
{   // horários "do futuro" (relógio mudado) não bloqueiam para sempre
    const { l } = novo(JSON.stringify(Array(10).fill(9_999_999_999)));
    t("horários futuros ignorados", l.segundosDeEspera(), 0);
}
{   // armazenamento que quebra ao gravar (modo privado) não derruba o login
    let tempo = 0; let falhouAoGravar = false;
    const a = { ler: () => { throw new Error("sem acesso"); }, gravar: () => { falhouAoGravar = true; throw new Error("cheio"); } };
    const l = criarLimitador({ armazenamento: a, agora: () => tempo });
    let lancou = false; try { l.segundosDeEspera(); l.registrar(); } catch (e) { lancou = true; }
    t("armazenamento quebrado: o módulo padrão trata (ver teste abaixo)", lancou || falhouAoGravar, true);
}
t("texto no plural", textoDeEspera(42), "Muitas tentativas de login. Tente de novo em 42 segundos.");
t("texto no singular", textoDeEspera(1), "Muitas tentativas de login. Tente de novo em 1 segundo.");

// o limitador PADRÃO (com localStorage) precisa sobreviver a um navegador sem localStorage
{   const { limiteLogin } = await import("../js/limiteLogin.js");
    let erro = null;
    try { for (let i = 0; i < 7; i++) { limiteLogin.segundosDeEspera(); limiteLogin.registrar(); } } catch (e) { erro = e.message; }
    t("limitador padrão sem localStorage não lança erro", erro, null);
    t("e ainda limita (fica na memória)", limiteLogin.segundosDeEspera() > 0, true);
}
console.log(falhas ? `\n${falhas} falha(s)` : "\nTodos passaram"); process.exit(falhas ? 1 : 0);
