// Teste do campo emailVerificado de verificarToken (api/nexus.js).
// NÃO foi executado ao ser escrito (a biblioteca "jose" não estava instalada no ambiente).
// Para rodar:  npm install  &&  node tests/verificarToken.test.mjs
import { generateKeyPair, SignJWT, createLocalJWKSet, exportJWK } from "jose";
import { verificarToken } from "../api/nexus.js";

const PROJETO = "plannexus-teste";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), alg: "RS256", kid: "k1" };
const chaves = createLocalJWKSet({ keys: [jwk] });

const assinar = (extra = {}, { emissor = `https://securetoken.google.com/${PROJETO}`, audiencia = PROJETO } = {}) =>
    new SignJWT({ email: "a@b.com", ...extra })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setSubject("uid-1").setIssuer(emissor).setAudience(audiencia)
        .setIssuedAt().setExpirationTime("1h").sign(privateKey);

let falhas = 0;
const t = (nome, got, esp) => { const ok = JSON.stringify(got) === JSON.stringify(esp); if (!ok) falhas++; console.log(ok ? "OK  " : "FALHA", nome, ok ? "" : `-> ${JSON.stringify(got)} (esperado ${JSON.stringify(esp)})`); };
const rejeita = async (nome, p) => { try { await p; t(nome, "aceitou", "rejeitou"); } catch { t(nome, "rejeitou", "rejeitou"); } };

t("verificado", await verificarToken(await assinar({ email_verified: true }), PROJETO, chaves), { uid: "uid-1", email: "a@b.com", emailVerificado: true });
t("não verificado", (await verificarToken(await assinar({ email_verified: false }), PROJETO, chaves)).emailVerificado, false);
t("sem a claim", (await verificarToken(await assinar(), PROJETO, chaves)).emailVerificado, false);
t("claim como texto não vale", (await verificarToken(await assinar({ email_verified: "true" }), PROJETO, chaves)).emailVerificado, false);
await rejeita("emissor errado", verificarToken(await assinar({}, { emissor: "https://outro" }), PROJETO, chaves));
await rejeita("audiência errada", verificarToken(await assinar({}, { audiencia: "outro" }), PROJETO, chaves));
console.log(falhas ? `\n${falhas} falha(s)` : "\nTodos passaram"); process.exit(falhas ? 1 : 0);
