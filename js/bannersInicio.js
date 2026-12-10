/* =====================================================================
   BANNERS DO INÍCIO  (carrossel do topo da página inicial)
   ---------------------------------------------------------------------
   Regras:
   - O banner de "Bem-vindo(a)" é sempre o primeiro e não sai daqui.
   - O Nexus (mascote flutuante) dos banners novos é o MESMO do banner de
     boas-vindas: mesma animação, tamanho e posição (canto direito). Por isso
     a imagem deve ser feita SEM o Nexus e com o lado direito livre para ele
     (PC: não colocar nada importante a partir de 900 px da esquerda;
     celular: a partir de 430 px da esquerda, na arte de 700 px).
   - Dá para adicionar até 2 banners novos (no máximo 3 no total, contando
     com o de boas-vindas). Se escrever mais de 2, só os 2 primeiros valem.
   - Um banner novo só entra se tiver uma imagem (e se ela abrir). Sem
     imagem, ele é ignorado.
   - Sem nenhum banner novo: aparece só o de boas-vindas, parado, sem
     botões.
   - Com 1 ou 2 banners novos: o carrossel passa sozinho, sem parar
     (volta ao primeiro depois do último), e tem o botão ">" para passar
     na hora. Os pontinhos também podem ser tocados.
   - Quem ativou "Menos movimento" nas Preferências não tem a troca
     automática; só passa pelo botão.
   - Um banner pode ter um BOTÃO (campo "botao": texto + link). O botão é
     texto de verdade em cima da imagem (dourado, canto inferior esquerdo),
     então a arte deve deixar um espaço livre ali (veja os banners de Natal).
   - Natal: os banners novos mostram o Nexus de gorro (fotos/nexus-gorro.png).
     Para tirar o gorro depois do Natal, deixe NEXUS_DOS_BANNERS vazio ("").
   ===================================================================== */

var BANNERS_NOVOS = [

    /* ---- BANNER 2 ---------------------------------------------------
       TAMANHO ACEITO (o banner do início tem estas medidas):
         • PC / site ........ 1400 x 380 px  (use 2800 x 760 para ficar nítido)
         • Celular .......... 700 x 330 px   (use 1400 x 660 para ficar nítido)
       Formatos: JPG, PNG ou WebP, até ~300 KB cada.
       "imagem"        -> obrigatória (versão para PC; também serve no celular
                          se não houver "imagemCelular", mas as laterais são cortadas)
       "imagemCelular" -> opcional (versão própria para telas até 480 px, celular)
       "descricao"     -> texto para leitores de tela (acessibilidade)
       "link"          -> opcional: endereço que abre ao tocar no banner
       "botao"         -> opcional: { texto: "...", link: "pagina.html?x=1" }
       Exemplo: imagem: "fotos/banner-natal.jpg"
       ------------------------------------------------------------------ */
    { imagem: "fotos/banner-natal-boas-festas-pc.jpg", imagemCelular: "fotos/banner-natal-boas-festas-celular.jpg", descricao: "Boas Festas! O Plannexus deseja um Natal cheio de alegria e organização.", link: "" },

    /* ---- BANNER 3 ---------------------------------------------------
       Mesmas medidas do banner 2: PC 1400 x 380 px, celular 700 x 330 px.
       Natal: o botão abre "Criar evento" já na categoria Natal e preenchido.
       ------------------------------------------------------------------ */
    { imagem: "fotos/banner-natal-categoria-pc.jpg", imagemCelular: "fotos/banner-natal-categoria-celular.jpg", descricao: "Nova categoria de evento no Plannexus: Natal. Organize seu Natal conosco!", link: "",
      botao: { texto: "Criar evento de Natal", link: "criarEvento.html?categoria=Natal" } }
];

var NEXUS_DOS_BANNERS = "fotos/nexus-gorro.png";   // Nexus de gorro nos banners novos ("" = o Nexus de sempre)

var BANNERS_MAXIMO_NOVOS = 2;      // limite: 3 no total (1 de boas-vindas + 2 novos)
var BANNERS_INTERVALO_MS = 5000;   // tempo de cada banner (5 segundos)


/* ===================== daqui para baixo não precisa mexer ===================== */
(function () {
    var base = document.querySelector("section.banner");
    if (!base) return;

    var candidatos = (BANNERS_NOVOS || []).slice(0, BANNERS_MAXIMO_NOVOS).filter(function (b) {
        return b && typeof b.imagem === "string" && b.imagem.trim() !== "";
    });
    if (!candidatos.length) return;   // sem banner novo: fica só o de boas-vindas

    // confere se cada imagem realmente abre; as que falharem são descartadas
    var validos = new Array(candidatos.length);
    var pendentes = candidatos.length;

    candidatos.forEach(function (b, i) {
        var teste = new Image();
        teste.onload = function () { validos[i] = b; fim(); };
        teste.onerror = function () { validos[i] = null; fim(); };
        teste.src = b.imagem.trim();
    });

    function fim() {
        pendentes--;
        if (pendentes === 0) montar(validos.filter(Boolean));
    }

    function linkSeguro(url) {
        url = String(url || "").trim();
        return /^(https?:\/\/|[\w\-./]+\.html?(\?.*)?$)/i.test(url) ? url : "";
    }

    function montar(lista) {
        if (!lista.length) return;

        var estilo = document.createElement("style");
        estilo.textContent =
            ".banner[hidden]{display:none!important}" +
            ".banner.banner-extra::before{display:none}" +
            ".banner.banner-extra a:not(.banner-cta),.banner.banner-extra picture{position:absolute;inset:0;display:block}" +
            ".banner.banner-extra img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:left center;opacity:1;z-index:0;transform:none;animation:none}" +
            ".banner.banner-entra{animation:bannerEntra .55s ease}" +
            "@keyframes bannerEntra{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}" +
            ".banner-ctrl{position:absolute;right:12px;bottom:10px;z-index:20;display:flex;align-items:center;gap:6px;padding:4px 5px 4px 10px;border-radius:999px;background:rgba(25,10,70,.45);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}" +
            ".banner-ctrl .pt{width:8px;height:8px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.55);cursor:pointer}" +
            ".banner-ctrl .pt.on{background:#fff;width:18px;border-radius:8px}" +
            ".banner-ctrl .prox{width:30px;height:30px;border:0;border-radius:50%;background:rgba(255,255,255,.9);color:#4d2fb8;font-size:22px;font-weight:700;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}" +
            ".banner-ctrl .prox:active{transform:scale(.92)}" +
            "@media (max-width:768px){.banner-ctrl{top:8px;bottom:auto;right:8px;gap:5px;padding:3px 4px 3px 8px}.banner-ctrl .pt{width:6px;height:6px}.banner-ctrl .pt.on{width:14px}.banner-ctrl .prox{width:24px;height:24px;font-size:18px}}";
        if (NEXUS_DOS_BANNERS) {
            // só troca a imagem: fotos/nexus-gorro.png tem o mesmo enquadramento (698x698) do mascote, então tamanho e posição ficam iguais
            // "translate" (propriedade própria, não mexe na animação de flutuar) desce um pouco o Nexus para o gorro não ser cortado em cima
            estilo.textContent += ".banner.banner-extra::after{background-image:url(\"" + NEXUS_DOS_BANNERS + "\");translate:0 6%}" +
                "@media (min-width:481px) and (max-width:1023px){.banner.banner-extra::after{translate:0 10%}}" +
                "@media (min-width:1024px){.banner.banner-extra::after{translate:none}}";
        }
        estilo.textContent +=
            ".banner-cta{position:absolute;z-index:6;left:20%;bottom:11%;display:flex;align-items:center;gap:4px;height:30px;padding:0 11px;border-radius:999px;" +
                "background:linear-gradient(180deg,#f7e2a0,#e0aa3a);color:#6e0818;font:800 10px/1 Poppins,Arial,sans-serif;white-space:nowrap;text-decoration:none;" +
                "box-shadow:0 6px 12px rgba(40,0,0,.35)}" +
            ".banner-cta span{font-size:1.3em;line-height:1}" +
            ".banner-cta:active{transform:scale(.96)}" +
            ".banner-cta:focus-visible{outline:3px solid #fff;outline-offset:2px}" +
            "@media (min-width:481px){.banner-cta{left:15.5%;bottom:7%;height:13.5%;min-height:26px;padding:0 14px;font-size:10.5px}}" +
            "@media (min-width:769px){.banner-cta{padding:0 20px;font-size:13px}}" +
            "@media (min-width:1200px){.banner-cta{height:14.5%;padding:0 28px;font-size:17px}}" +
            "@media (min-width:1600px){.banner-cta{font-size:19px}}";
        document.head.appendChild(estilo);

        var slides = [base];

        lista.forEach(function (b) {
            var s = document.createElement("section");
            s.className = "banner banner-extra";
            s.hidden = true;

            var pic = document.createElement("picture");
            if (b.imagemCelular && String(b.imagemCelular).trim()) {
                var src = document.createElement("source");
                src.media = "(max-width: 480px)";
                src.srcset = String(b.imagemCelular).trim();
                pic.appendChild(src);
            }
            var img = document.createElement("img");
            img.src = b.imagem.trim();
            img.alt = b.descricao || "";
            pic.appendChild(img);

            var alvo = linkSeguro(b.link);
            if (alvo) {
                var a = document.createElement("a");
                a.href = alvo;
                if (/^https?:/i.test(alvo)) { a.target = "_blank"; a.rel = "noopener"; }
                a.appendChild(pic);
                s.appendChild(a);
            } else {
                s.appendChild(pic);
            }

            var cta = b.botao && b.botao.texto && linkSeguro(b.botao.link) ? b.botao : null;
            if (cta) {
                var bt = document.createElement("a");
                bt.className = "banner-cta";
                bt.href = linkSeguro(cta.link);
                bt.appendChild(document.createTextNode(cta.texto + " "));
                var seta = document.createElement("span");
                seta.setAttribute("aria-hidden", "true");
                seta.innerHTML = "&#8250;";
                bt.appendChild(seta);
                s.appendChild(bt);
            }

            slides[slides.length - 1].parentNode.insertBefore(s, slides[slides.length - 1].nextSibling);
            slides.push(s);
        });

        var atual = 0, timer = null;

        slides.forEach(function (s, idx) {
            var c = document.createElement("div");
            c.className = "banner-ctrl";
            c.setAttribute("role", "group");
            c.setAttribute("aria-label", "Controles do carrossel de banners");

            slides.forEach(function (_, j) {
                var p = document.createElement("button");
                p.type = "button";
                p.className = "pt" + (j === idx ? " on" : "");
                p.setAttribute("aria-label", "Ir para o banner " + (j + 1));
                p.addEventListener("click", function () { ir(j, true); });
                c.appendChild(p);
            });

            var n = document.createElement("button");
            n.type = "button";
            n.className = "prox";
            n.setAttribute("aria-label", "Próximo banner");
            n.innerHTML = "&#8250;";
            n.addEventListener("click", function () { ir(atual + 1, true); });
            c.appendChild(n);

            s.appendChild(c);
        });

        function ir(i, manual) {
            atual = (i + slides.length) % slides.length;
            slides.forEach(function (s, k) {
                s.hidden = k !== atual;
                s.classList.remove("banner-entra");
            });
            slides[atual].classList.add("banner-entra");
            if (manual) agendar();
        }

        function semMovimento() {
            return document.documentElement.classList.contains("menos-movimento") ||
                (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
        }

        function agendar() {
            clearTimeout(timer);
            if (semMovimento() || document.hidden) return;
            timer = setTimeout(function () { ir(atual + 1, false); agendar(); }, BANNERS_INTERVALO_MS);
        }

        document.addEventListener("visibilitychange", function () {
            if (document.hidden) clearTimeout(timer); else agendar();
        });

        agendar();
    }
})();
