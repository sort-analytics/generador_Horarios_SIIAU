// Capa decorativa de parches bordados (diseño B).
//
// Por qué los SVG van EN LÍNEA y no como <img>: un SVG usado como <img> es un documento
// aislado que no ve las fuentes de la página, así que "CAMPUS", "07" u "O(nᵐ)" saldrían en
// la fuente de respaldo. Insertado en línea, el SVG es parte del documento y su
// font-family="Graduate" / "Alfa Slab One" usa las fuentes que carga Google Fonts.
//
// La capa es solo decoración: aria-hidden, sin eventos de puntero (css/tema.css) y,
// si algo falla, la página funciona igual sin parches.

// Relativa a ESTE archivo (js/parches.js) y no a la página: así funciona igual en la página
// principal y en /aboutproject/. document.currentScript solo existe mientras corre el script.
const CARPETA_PARCHES = new URL('../img/parches/', document.currentScript.src).href;
// El mockup aprobado mide 1640 px de alto; posiciones.json usa esa referencia.
const ALTO_MOCKUP = 1640;
// Los parches del final del mockup (top ≥ 1400 px) se anclan abajo, para que sigan junto
// al pie cuando la página crece (por ejemplo, al mostrar horarios).
const TOP_PARA_ANCLAR_ABAJO = 1400;

// Convierte el texto de un archivo .svg en un elemento listo para insertar.
// DOMParser (y no innerHTML) para tratarlo como SVG/XML; los archivos son nuestros,
// pero igual se quitan <script> por si alguien agrega uno por error.
function svgDesdeTexto(texto) {
    const doc = new DOMParser().parseFromString(texto, 'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('SVG inválido');
    doc.querySelectorAll('script').forEach(s => s.remove());
    return document.importNode(doc.documentElement, true);
}

// En línea, los id del SVG comparten espacio con los de la página (y con los de otros
// parches). Se les pone un prefijo y se actualizan las referencias a ellos
// (href="#id" de <textPath> o url(#id) en rellenos).
function prefijarIds(svg, prefijo) {
    svg.querySelectorAll('[id]').forEach(el => {
        const viejo = el.id;
        const nuevo = `${prefijo}-${viejo}`;
        el.id = nuevo;
        svg.querySelectorAll('*').forEach(nodo => {
            for (const attr of nodo.attributes) {
                if (attr.value === `#${viejo}`) attr.value = `#${nuevo}`;
                else if (attr.value.includes(`url(#${viejo})`)) {
                    attr.value = attr.value.replaceAll(`url(#${viejo})`, `url(#${nuevo})`);
                }
            }
        });
    });
}

// Crea el contenedor de un parche con la posición y rotación de posiciones.json.
function crearParche(svg, estilo, archivo) {
    const parche = document.createElement('div');
    parche.className = 'parche';
    // El nombre del archivo permite que el CSS oculte un parche concreto en ciertos anchos.
    parche.dataset.archivo = archivo.replace('.svg', '');
    parche.style.cssText = estilo;   // p. ej. "left: 2%; top: 36px; transform: rotate(-10deg)"

    const top = parseFloat(parche.style.top);
    if (top >= TOP_PARA_ANCLAR_ABAJO) {
        // Misma distancia al borde inferior que en el mockup: 1640 − top − alto del SVG.
        const alto = Number(svg.getAttribute('height')) || 0;
        parche.style.top = '';
        parche.style.bottom = `${ALTO_MOCKUP - top - alto}px`;
    }
    parche.appendChild(svg);
    return parche;
}

async function iniciarParches() {
    // Solo con el diseño B activo: sin la clase tema-b no hay capa.
    if (!document.body.classList.contains('tema-b')) return;

    const capa = document.createElement('div');
    capa.className = 'tema-parches';
    capa.setAttribute('aria-hidden', 'true');   // decoración: los lectores de pantalla la ignoran
    document.body.prepend(capa);

    try {
        const posiciones = await (await fetch(`${CARPETA_PARCHES}posiciones.json`)).json();
        // Se piden todos a la vez; si uno falla, se omite y los demás se muestran.
        const resultados = await Promise.allSettled(posiciones.map(async ({ archivo }) => {
            const respuesta = await fetch(CARPETA_PARCHES + archivo);
            if (!respuesta.ok) throw new Error(`${archivo}: HTTP ${respuesta.status}`);
            return svgDesdeTexto(await respuesta.text());
        }));

        resultados.forEach((resultado, i) => {
            if (resultado.status !== 'fulfilled') {
                console.warn('Parche omitido:', resultado.reason);
                return;
            }
            const svg = resultado.value;
            prefijarIds(svg, `parche-${i}`);
            capa.appendChild(crearParche(svg, posiciones[i].estilo, posiciones[i].archivo));
        });
    } catch (error) {
        console.warn('No se pudieron cargar los parches:', error);   // la página sigue igual
    }
}

iniciarParches();
