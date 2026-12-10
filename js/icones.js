// ==========================================================
//  ÍCONE DE CADA TIPO DE EVENTO (Font Awesome)
//  Carregado com <script src="js/icones.js"> (script normal)
// ==========================================================

const ICONES_EVENTO = {
    "Casamento": "fa-heart",
    "Aniversário": "fa-cake-candles",
    "Formatura": "fa-graduation-cap",
    "Evento Corporativo": "fa-briefcase",
    "Chá de Bebê": "fa-baby",
    "Natal": "fa-gorro-natal",
    "Outro": "fa-star"
};

// "Casamento" -> "fa-solid fa-heart"  (tipo desconhecido/antigo -> calendário)
function iconeDoEvento(categoria) {
    return "fa-solid " + (ICONES_EVENTO[categoria] || "fa-calendar-days");
}

// Gorro de Natal: o Font Awesome gratuito não tem esse ícone, então desenhamos um (uma cor só, como os outros).
// Usado como <i class="fa-solid fa-gorro-natal"></i>; a cor vem do texto, igual aos demais ícones.
(function () {
    if (document.getElementById("estilo-gorro-natal")) return;
    const forma = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M4 23C5 12 11 4 19 4c5 0 8 4 8 9-2-1.500-4.500-.5-5 2l2 8z'/%3E%3Crect x='2' y='21.500' width='28' height='7.500' rx='3.750'/%3E%3Ccircle cx='27.500' cy='12.500' r='3.800'/%3E%3C/svg%3E\")";
    const estilo = document.createElement("style");
    estilo.id = "estilo-gorro-natal";
    estilo.textContent =
        ".fa-gorro-natal::before{content:''!important;display:inline-block;width:1em;height:1em;vertical-align:-.125em;" +
        "background-color:currentColor;-webkit-mask:" + forma + " center/contain no-repeat;mask:" + forma + " center/contain no-repeat}";
    document.head.appendChild(estilo);
})();
