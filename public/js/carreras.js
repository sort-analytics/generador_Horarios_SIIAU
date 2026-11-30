// El catálogo de carreras se consulta en SIIAU por centro. Las materias de cada
// carrera se cargan bajo demanda para el ciclo seleccionado.
const CARRERAS_URL = 'carreras/cucei.json';
const carrerasPorClave = new Map();
const carrerasPorCentro = new Map();
const mallasPorClave = new Map();
let carrerasCuceiLocales = [];
let versionCargaCarreras = 0;

function textoOpcionCarrera(carrera) {
    return `${carrera.clave} · ${carrera.nombre}`;
}

function crearOpcionCarrera(carrera) {
    const opcion = new Option(textoOpcionCarrera(carrera), carrera.clave);
    opcion.dataset.malla = carrera.malla || '';
    return opcion;
}

function llenarSelectorCarreras(carreras, seleccionada = '') {
    const select = document.getElementById('carrera');
    const conMalla = carreras.filter(carrera => carrera.malla);
    const conOferta = carreras.filter(carrera => !carrera.malla);
    const fragmentos = [];

    if (conMalla.length) {
        const grupoMalla = document.createElement('optgroup');
        grupoMalla.label = 'Con malla curricular';
        conMalla.forEach(carrera => grupoMalla.appendChild(crearOpcionCarrera(carrera)));
        fragmentos.push(grupoMalla);
    }
    if (conOferta.length) {
        const grupoOferta = document.createElement('optgroup');
        grupoOferta.label = `Carreras de SIIAU · ciclo ${document.getElementById('ciclo').value}`;
        conOferta.forEach(carrera => grupoOferta.appendChild(crearOpcionCarrera(carrera)));
        fragmentos.push(grupoOferta);
    }

    select.replaceChildren(...fragmentos);
    if (seleccionada && carreras.some(carrera => carrera.clave === seleccionada)) {
        select.value = seleccionada;
    } else if (carreras.length) {
        select.value = carreras[0].clave;
    }
    select.disabled = carreras.length === 0;
}

async function cargarMetadatosCarrerasLocales() {
    try {
        const respuesta = await fetch(CARRERAS_URL);
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const datos = await respuesta.json();
        carrerasCuceiLocales = datos.carreras || [];
        carrerasCuceiLocales.forEach(carrera => {
            if (carrera.malla) mallasPorClave.set(carrera.clave, carrera.malla);
        });
    } catch (error) {
        console.warn('No se pudieron cargar los metadatos locales de mallas:', error);
    }
}

function mostrarEstadoCarreras(texto) {
    document.getElementById('busquedaResultados').replaceChildren();
    document.getElementById('busquedaEstado').textContent = texto;
}

async function cargarCarrerasDelCentro(centro = document.getElementById('centro').value) {
    await metadatosCarrerasListos;
    const miVersion = ++versionCargaCarreras;
    const select = document.getElementById('carrera');
    select.disabled = true;
    select.replaceChildren(new Option('Cargando carreras…', ''));
    mostrarEstadoCarreras('Cargando carreras del centro desde SIIAU…');

    try {
        let datos = carrerasPorCentro.get(centro);
        if (!datos) {
            const respuesta = await fetch(`/api/carreras?centro=${encodeURIComponent(centro)}`);
            const resultado = await respuesta.json();
            if (!respuesta.ok) throw new Error(resultado.detail || `HTTP ${respuesta.status}`);
            datos = resultado.carreras || [];
            carrerasPorCentro.set(centro, datos);
        }
        if (miVersion !== versionCargaCarreras) return;

        const carreras = datos.map(carrera => ({
            ...carrera,
            centro,
            ciclo: document.getElementById('ciclo').value,
            malla: centro === 'D' ? (mallasPorClave.get(carrera.clave) || '') : '',
            materias: null,
            materiasDinamicas: true,
        }));
        carrerasPorClave.clear();
        carreras.forEach(carrera => carrerasPorClave.set(carrera.clave, carrera));

        // ICOM conserva su malla curricular local; el resto se consulta a SIIAU.
        const preferida = centro === 'D' && carreras.some(carrera => carrera.clave === 'ICOM') ? 'ICOM' : '';
        llenarSelectorCarreras(carreras, preferida);
        if (carreras.length) {
            select.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
            mostrarEstadoCarreras(`SIIAU no devolvió carreras para el centro ${centro}.`);
        }
    } catch (error) {
        if (miVersion !== versionCargaCarreras) return;
        console.error('No se pudieron cargar las carreras de SIIAU:', error);
        if (centro === 'D' && carrerasCuceiLocales.length) {
            carrerasPorClave.clear();
            carrerasCuceiLocales.forEach(carrera => carrerasPorClave.set(carrera.clave, carrera));
            llenarSelectorCarreras(carrerasCuceiLocales, 'ICOM');
            select.dispatchEvent(new Event('change', { bubbles: true }));
            mostrarEstadoCarreras('No se pudo conectar con SIIAU; se muestran los datos locales de CUCEI.');
            return;
        }
        select.replaceChildren(new Option('No se pudieron cargar las carreras', ''));
        select.disabled = true;
        mostrarEstadoCarreras(`No se pudo consultar el catálogo de carreras: ${error.message}`);
    }
}

document.getElementById('centro').addEventListener('change', () => cargarCarrerasDelCentro());
const metadatosCarrerasListos = cargarMetadatosCarrerasLocales();
metadatosCarrerasListos.then(() => cargarCarrerasDelCentro());
