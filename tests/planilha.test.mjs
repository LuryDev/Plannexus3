// Testa a função cel() que monta a planilha de convidados (extraída direto de convidados.html).
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../convidados.html", import.meta.url), "utf8");
const trecho = /const cel = \(v\) => \{[\s\S]*?\n            \};/.exec(html);
if (!trecho) { console.log("FALHA: não achei cel() em convidados.html"); process.exit(1); }
const cel = new Function(trecho[0] + "; return cel;")();
let falhas = 0;
const t = (nome, got, esp) => { const ok = got === esp; if (!ok) falhas++; console.log(ok ? "OK  " : "FALHA", nome, ok ? "" : `-> ${got} (esperado ${esp})`); };
t("nome normal", cel("Maria Souza"), '"Maria Souza"');
t("número passa direto", cel(3), '"3"');
t("zero", cel(0), '"0"');
t("fórmula =", cel('=HYPERLINK("http://x","clique")'), `"'=HYPERLINK(""http://x"",""clique"")"`);
t("fórmula DDE", cel("=cmd|' /C calc'!A0"), `"'=cmd|' /C calc'!A0"`);
t("começa com +", cel("+55 11 99999"), `"'+55 11 99999"`);
t("começa com -", cel("-2+3"), `"'-2+3"`);
t("começa com @", cel("@SUM(1)"), `"'@SUM(1)"`);
t("começa com tab", cel("\t=1+1"), `"'\t=1+1"`);
t("= no meio não muda", cel("a=b"), '"a=b"');
t("aspas duplicadas", cel('Zé "Zeca"'), '"Zé ""Zeca"""');
t("vazio/null", cel(null), '""');
console.log(falhas ? `\n${falhas} falha(s)` : "\nTodos passaram"); process.exit(falhas ? 1 : 0);
