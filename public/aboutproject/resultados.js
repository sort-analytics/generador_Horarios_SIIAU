// Llena la página "Sobre el proyecto" con resultados.json (lo genera scripts/experimentos.py).
// Regla: ningún número de los experimentos se escribe a mano; todo sale de ese archivo,
// incluidas las frases de las conclusiones.

const RESULTADOS_URL = '/aboutproject/resultados.json';

// Colores de las series (validados con el validador de paletas: separación para daltonismo OK;
// la mostaza tiene poco contraste sobre blanco, por eso hay leyenda, etiquetas y tabla).
const SERIES = [
    { clave: 'backtracking', nombre: 'Backtracking con poda', color: '#2F64A8' },
    { clave: 'fuerza_bruta', nombre: 'Fuerza bruta', color: '#D4A017' },
];
const METRICAS = {
    tiempo_ms: { titulo: 'Tiempo por tamaño del problema', unidad: 'ms (mediana)' },
    comparaciones_de_empalme: { titulo: 'Comparaciones de empalme', unidad: 'comparaciones' },
    nodos_visitados: { titulo: 'Nodos visitados del árbol', unidad: 'nodos' },
};

const enteros = new Intl.NumberFormat('es-MX');
const fmtEntero = n => enteros.format(n);
const fmtMs = n => new Intl.NumberFormat('es-MX', { maximumFractionDigits: n < 10 ? 2 : 1 }).format(n);
const fmtVeces = n => `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(n)} veces`;
const nombreCaso = c => `${c.materias} × ${c.secciones_por_materia}`;
const fmtValor = (metrica, v) => metrica === 'tiempo_ms' ? `${fmtMs(v)} ms` : fmtEntero(v);

// ---------- Textos sueltos (metodología) ----------

function llenarDatos(datos) {
    const normales = datos.casos.filter(c => c.escenario === 'normal');
    const [y, m, d] = datos.fecha.split('-');
    const e = datos.entorno;
    const textos = {
        semilla: String(datos.semilla),
        repeticiones: String(datos.repeticiones),
        fecha: `${d}/${m}/${y}`,
        tamanos: normales.map(nombreCaso).join(', ').replace(/, ([^,]*)$/, ' y $1') +
            ` materias × secciones (de ${fmtEntero(normales[0].combinaciones_posibles)} a ` +
            `${fmtEntero(normales[normales.length - 1].combinaciones_posibles)} combinaciones posibles)`,
        entorno: `Python ${e.python} en ${e.sistema} (${e.arquitectura}, ${e.nucleos} núcleos)`,
    };
    document.querySelectorAll('[data-dato]').forEach(el => { el.textContent = textos[el.dataset.dato] ?? '—'; });
}

// ---------- Tabla ----------

function llenarTabla(datos) {
    const filas = datos.casos.map(c => {
        const fb = c.fuerza_bruta, bt = c.backtracking;
        const caso = c.escenario === 'normal' ? nombreCaso(c) : `${nombreCaso(c)} sin horarios (peor caso)`;
        const mismos = c.mismos_horarios === null
            ? 'No aplica: BT se detuvo en su límite'
            : (c.mismos_horarios ? 'Sí' : 'No');
        const celdas = [
            caso, fmtEntero(c.combinaciones_posibles), fmtEntero(c.horarios_validos),
            fmtMs(fb.tiempo_ms), fmtMs(bt.tiempo_ms),
            fmtEntero(fb.comparaciones_de_empalme), fmtEntero(bt.comparaciones_de_empalme),
            fmtEntero(fb.nodos_visitados), fmtEntero(bt.nodos_visitados),
            fmtEntero(bt.combinaciones_revisadas), mismos,
        ];
        const tr = document.createElement('tr');
        celdas.forEach((texto, i) => {
            const celda = document.createElement(i === 0 ? 'th' : 'td');
            if (i === 0) celda.scope = 'row';
            celda.textContent = texto;
            tr.appendChild(celda);
        });
        return tr;
    });
    document.querySelector('#tabla tbody').replaceChildren(...filas);
}

// ---------- Gráfica (SVG a mano, escala logarítmica) ----------

const SVG = 'http://www.w3.org/2000/svg';
function nodoSvg(etiqueta, atributos, texto) {
    const n = document.createElementNS(SVG, etiqueta);
    Object.entries(atributos).forEach(([k, v]) => n.setAttribute(k, v));
    if (texto !== undefined) n.textContent = texto;
    return n;
}

function dibujarGrafica(datos, metrica) {
    const casos = datos.casos.filter(c => c.escenario === 'normal');
    const contenedor = document.getElementById('grafica');
    const tooltip = document.getElementById('tooltip');
    document.getElementById('tituloGrafica').textContent = METRICAS[metrica].titulo;

    // Se dibuja al ancho real de la caja (y no con un viewBox fijo que el navegador estira),
    // así el texto queda a su tamaño verdadero en escritorio y en celular.
    const ancho = Math.max(300, Math.round(contenedor.clientWidth));
    const angosta = ancho < 520;   // en celular no caben las etiquetas al final de las líneas
    const alto = angosta ? 260 : 300, izq = 56, der = angosta ? 34 : 170, arriba = 26, abajo = 44;
    const valores = casos.flatMap(c => SERIES.map(s => c[s.clave][metrica]));
    // Escala logarítmica: los valores van de unidades a millones; en lineal los casos chicos no se verían.
    const decMin = Math.floor(Math.log10(Math.min(...valores)));
    const decMax = Math.ceil(Math.log10(Math.max(...valores)));
    const y = v => arriba + (decMax - Math.log10(v)) / (decMax - decMin) * (alto - arriba - abajo);
    const x = i => izq + (casos.length === 1 ? 0.5 : i / (casos.length - 1)) * (ancho - izq - der);

    const svg = nodoSvg('svg', { viewBox: `0 0 ${ancho} ${alto}`, width: ancho, height: alto, role: 'img',
        'aria-label': `${METRICAS[metrica].titulo}, escala logarítmica. Los valores exactos están en la tabla.` });

    // Cuadrícula y eje Y: una línea por potencia de 10, discretas.
    for (let k = decMin; k <= decMax; k++) {
        const yy = y(10 ** k);
        svg.appendChild(nodoSvg('line', { x1: izq, x2: ancho - der, y1: yy, y2: yy, class: 'ap-rejilla' }));
        svg.appendChild(nodoSvg('text', { x: izq - 8, y: yy + 4, 'text-anchor': 'end', class: 'ap-eje' }, fmtEntero(10 ** k)));
    }
    // Unidad arriba del eje Y (texto horizontal: más fácil de leer que girado).
    svg.appendChild(nodoSvg('text', { x: izq, y: arriba - 4, class: 'ap-eje', 'text-anchor': 'start' }, METRICAS[metrica].unidad));
    // Eje X: materias × secciones, y debajo cuántas combinaciones hay.
    casos.forEach((c, i) => {
        svg.appendChild(nodoSvg('text', { x: x(i), y: alto - abajo + 18, 'text-anchor': 'middle', class: 'ap-eje' }, nombreCaso(c)));
        svg.appendChild(nodoSvg('text', { x: x(i), y: alto - abajo + 34, 'text-anchor': 'middle', class: 'ap-eje ap-eje-chico' },
            `${fmtEntero(c.combinaciones_posibles)} comb.`));
    });

    // Una línea por estrategia, con puntos y etiqueta directa al final.
    const ultimos = [];
    SERIES.forEach(s => {
        const puntos = casos.map((c, i) => [x(i), y(c[s.clave][metrica])]);
        svg.appendChild(nodoSvg('path', { d: 'M' + puntos.map(p => p.join(',')).join('L'), class: 'ap-linea', stroke: s.color }));
        puntos.forEach(([px, py]) => svg.appendChild(nodoSvg('circle', { cx: px, cy: py, r: 5, fill: s.color, class: 'ap-punto' })));
        ultimos.push({ s, py: puntos[puntos.length - 1][1], px: puntos[puntos.length - 1][0] });
    });
    // Si las etiquetas finales quedan muy juntas, se separan para que no se encimen.
    ultimos.sort((a, b) => a.py - b.py);
    if (ultimos.length === 2 && ultimos[1].py - ultimos[0].py < 16) { ultimos[0].py -= 8; ultimos[1].py += 8; }
    // Etiquetas directas solo si caben; en pantallas angostas basta la leyenda de arriba.
    if (!angosta) ultimos.forEach(({ s, px, py }) =>
        svg.appendChild(nodoSvg('text', { x: px + 12, y: py + 4, class: 'ap-etiqueta' }, s.nombre)));

    // Zonas de hover más grandes que el punto: muestran los dos valores del caso.
    casos.forEach((c, i) => {
        const zona = nodoSvg('rect', { x: x(i) - 24, y: arriba, width: 48, height: alto - arriba - abajo,
            class: 'ap-zona', tabindex: 0,
            'aria-label': `${nombreCaso(c)}: ` + SERIES.map(s => `${s.nombre} ${fmtValor(metrica, c[s.clave][metrica])}`).join(', ') });
        const mostrar = () => {
            tooltip.replaceChildren();
            const titulo = document.createElement('strong');
            titulo.textContent = `${nombreCaso(c)} · ${fmtEntero(c.combinaciones_posibles)} combinaciones`;
            tooltip.appendChild(titulo);
            SERIES.forEach(s => {
                const linea = document.createElement('div');
                const muestra = document.createElement('i');
                muestra.className = 'ap-muestra'; muestra.style.background = s.color;
                linea.append(muestra, `${s.nombre}: ${fmtValor(metrica, c[s.clave][metrica])}`);
                tooltip.appendChild(linea);
            });
            const caja = contenedor.getBoundingClientRect(), padre = contenedor.offsetParent.getBoundingClientRect();
            const escala = 1;   // el SVG se dibuja a tamaño real: 1 unidad = 1 px
            tooltip.hidden = false;
            const izquierda = Math.min(caja.left - padre.left + x(i) * escala + 12, padre.width - tooltip.offsetWidth - 4);
            tooltip.style.left = `${Math.max(4, izquierda)}px`;
            tooltip.style.top = `${caja.top - padre.top + arriba * escala}px`;
        };
        zona.addEventListener('mouseenter', mostrar);
        zona.addEventListener('focus', mostrar);
        zona.addEventListener('mouseleave', () => { tooltip.hidden = true; });
        zona.addEventListener('blur', () => { tooltip.hidden = true; });
        svg.appendChild(zona);
    });

    contenedor.replaceChildren(svg);
}

const metricaElegida = () => document.querySelector('.ap-metricas button[aria-pressed="true"]').dataset.metrica;

function conectarBotones(datos) {
    document.querySelectorAll('.ap-metricas button').forEach(boton => {
        boton.addEventListener('click', () => {
            document.querySelectorAll('.ap-metricas button').forEach(b => b.setAttribute('aria-pressed', String(b === boton)));
            dibujarGrafica(datos, boton.dataset.metrica);
        });
    });
    // Como se dibuja al ancho real, se redibuja si cambia el tamaño de la ventana (con una pausa
    // corta para no redibujar decenas de veces mientras se arrastra el borde).
    let espera = null;
    window.addEventListener('resize', () => {
        clearTimeout(espera);
        espera = setTimeout(() => dibujarGrafica(datos, metricaElegida()), 150);
    });
}

// ---------- Conclusiones (frases con números del JSON) ----------

function escribirConclusiones(datos) {
    const normales = datos.casos.filter(c => c.escenario === 'normal');
    const chico = normales[0], grande = normales[normales.length - 1];
    const peor = datos.casos.find(c => c.escenario === 'sin_horarios');
    const todosIguales = normales.every(c => c.mismos_horarios === true);
    const razon = (c, m) => c.fuerza_bruta[m] / c.backtracking[m];

    const frases = [
        todosIguales
            ? `En los ${normales.length} casos con horarios, las dos estrategias encontraron exactamente los mismos horarios: la poda no pierde soluciones, solo evita trabajo inútil.`
            : 'En algún caso las estrategias no coincidieron; revisar los datos antes de concluir.',
        `En el caso más grande (${nombreCaso(grande)}, ${fmtEntero(grande.combinaciones_posibles)} combinaciones posibles) el backtracking hizo ` +
            `${fmtEntero(grande.backtracking.comparaciones_de_empalme)} comparaciones de empalme contra ${fmtEntero(grande.fuerza_bruta.comparaciones_de_empalme)} ` +
            `de la fuerza bruta (${fmtVeces(razon(grande, 'comparaciones_de_empalme'))} menos) y tardó ${fmtMs(grande.backtracking.tiempo_ms)} ms contra ` +
            `${fmtMs(grande.fuerza_bruta.tiempo_ms)} ms (${fmtVeces(razon(grande, 'tiempo_ms'))} menos).`,
        `La ventaja crece con el tamaño: en el caso más chico (${nombreCaso(chico)}) la fuerza bruta tardó ${fmtVeces(razon(chico, 'tiempo_ms'))} ` +
            `lo del backtracking; en el más grande, ${fmtVeces(razon(grande, 'tiempo_ms'))}. Con pocas combinaciones cualquier estrategia sirve.`,
        'Cuándo es pertinente cada una: la fuerza bruta solo como referencia para verificar resultados o con problemas muy chicos; ' +
            'el backtracking con poda es la opción para la aplicación, porque da los mismos horarios con mucho menos trabajo. ' +
            'Ninguna cambia el peor caso exponencial O(n^m): la poda ayuda en la práctica, no en la teoría.',
    ];
    document.getElementById('conclusionesMedidas').replaceChildren(...frases.map(t => {
        const li = document.createElement('li'); li.textContent = t; return li;
    }));

    if (peor) {
        document.getElementById('peorCaso').textContent =
            `Reproducido con datos sintéticos (${nombreCaso(peor)} sin horarios, ${fmtEntero(peor.combinaciones_posibles)} combinaciones y todas "válidas"): ` +
            `el backtracking revisó ${fmtEntero(peor.backtracking.combinaciones_revisadas)} combinaciones y ` +
            (peor.backtracking.se_detuvo_en_el_limite ? 'se detuvo en su límite de seguridad' : 'terminó') +
            `, después de visitar ${fmtEntero(peor.backtracking.nodos_visitados)} nodos. Sin empalmes no hay nada que podar: ` +
            'recorre casi el mismo árbol que la fuerza bruta.';
    }
}

// ---------- Arranque ----------

async function iniciarResultados() {
    try {
        const respuesta = await fetch(RESULTADOS_URL);
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const datos = await respuesta.json();
        llenarDatos(datos);
        llenarTabla(datos);
        dibujarGrafica(datos, 'tiempo_ms');
        conectarBotones(datos);
        escribirConclusiones(datos);
    } catch (error) {
        const aviso = document.getElementById('errorResultados');
        aviso.textContent = `No se pudieron cargar los resultados (${error.message}). Corre scripts/experimentos.py para generarlos.`;
        aviso.hidden = false;
    }
}

iniciarResultados();
