// Selector de carrera con todas las carreras de carreras/cucei.json
// (lo genera scripts/convertir_carreras.py a partir de los Excel del equipo).
//
// Orden: primero las que tienen malla clicable (hoy ICOM), luego las demás por clave.
// Cada <option> lleva data-malla: js/malla.js la usa para saber si carga una malla o no.
// Si el JSON no carga, se queda la opción de ICOM escrita en index.html y todo sigue igual.

const CARRERAS_URL = 'carreras/cucei.json';

// Datos de cada carrera por clave ("INFO" → {nombre, centro, ciclo, malla, materias}).
// Lo usarán el cambio automático de centro y la búsqueda de materias.
const carrerasPorClave = new Map();

// "INFO · INGENIERIA INFORMATICA (54 materias)". El nombre va tal cual viene de SIIAU
// (en mayúsculas y a veces cortado): no se completa ni se acentúa para no inventar datos.
function textoOpcionCarrera(carrera) {
    const n = carrera.materias.length;
    return `${carrera.clave} · ${carrera.nombre} (${n} ${n === 1 ? 'materia' : 'materias'})`;
}

function crearOpcionCarrera(carrera) {
    const opcion = new Option(textoOpcionCarrera(carrera), carrera.clave);
    opcion.dataset.malla = carrera.malla || '';
    return opcion;
}

function llenarSelectorCarreras(carreras) {
    const select = document.getElementById('carrera');
    const elegida = select.value;   // conservar la carrera elegida (ICOM al cargar)

    const conMalla = carreras.filter(c => c.malla);
    const sinMalla = carreras.filter(c => !c.malla).sort((a, b) => a.clave.localeCompare(b.clave));

    // Si todas vienen del mismo ciclo, se dice en el grupo: "Materias en la oferta 2026B".
    const ciclos = [...new Set(sinMalla.map(c => c.ciclo))];
    const etiquetaOferta = ciclos.length === 1 ? `Materias en la oferta ${ciclos[0]}` : 'Materias en la oferta';

    const grupoMalla = document.createElement('optgroup');
    grupoMalla.label = 'Con malla curricular';
    conMalla.forEach(c => grupoMalla.appendChild(crearOpcionCarrera(c)));

    const grupoOferta = document.createElement('optgroup');
    grupoOferta.label = etiquetaOferta;
    sinMalla.forEach(c => grupoOferta.appendChild(crearOpcionCarrera(c)));

    select.replaceChildren(grupoMalla, grupoOferta);
    // Sigue elegida la misma carrera; no se dispara 'change' porque no cambió nada.
    if (carrerasPorClave.has(elegida)) select.value = elegida;
}

async function iniciarCarreras() {
    try {
        const respuesta = await fetch(CARRERAS_URL);
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const datos = await respuesta.json();
        datos.carreras.forEach(c => carrerasPorClave.set(c.clave, c));
        llenarSelectorCarreras(datos.carreras);
    } catch (error) {
        // Sin el JSON queda solo ICOM (escrita en index.html): la página funciona igual.
        console.warn('No se pudieron cargar las carreras:', error);
    }
}

iniciarCarreras();
