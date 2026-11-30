// Búsqueda de materias para carreras sin malla (datos de carreras/cucei.json).
//
// Cada resultado es un botón con la clase .malla-materia y data-clave, igual que en la malla.
// Por eso no hace falta código nuevo para elegir: alternarMateria() lo agrega o quita de
// materiasSet (y renderChips pinta el chip), y sincronizarMalla() marca aria-pressed.

// Para comparar sin importar acentos ni mayúsculas: "Cálculo" y "CALCULO" → "calculo".
function normalizarBusqueda(texto) {
    return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Carrera que se está mostrando (para el texto de estado).
let carreraEnBusqueda = null;
const materiasOfertaEnCurso = new Map();

function crearBotonBusqueda(materia) {
    const boton = document.createElement('button');
    boton.type = 'button';   // dentro de <form>: sin esto, tocarlo enviaría el formulario
    boton.className = 'malla-materia perfil-ninguno';
    boton.dataset.clave = materia.clave;
    // Texto ya normalizado (clave + nombre) para no recalcularlo en cada tecla.
    boton.dataset.texto = normalizarBusqueda(`${materia.clave} ${materia.nombre}`);
    boton.setAttribute('aria-pressed', 'false');

    const nombre = document.createElement('span');
    nombre.className = 'malla-nombre';
    nombre.textContent = materia.nombre;   // tal cual SIIAU (mayúsculas, sin acentos)
    const datos = document.createElement('span');
    datos.className = 'malla-datos';
    const secciones = Number(materia.secciones || 0);
    const cupos = Number(materia.cupos_disponibles || 0);
    datos.textContent = `${materia.clave} · ${secciones} ${secciones === 1 ? 'grupo' : 'grupos'} · ${cupos} ${cupos === 1 ? 'cupo disponible' : 'cupos disponibles'}`;
    boton.append(nombre, datos);

    boton.addEventListener('click', () => alternarMateria(materia.clave));
    return boton;
}

// Muestra solo los botones que tienen TODAS las palabras escritas, en cualquier orden:
// "calc dif" encuentra "CALCULO DIFERENCIAL E INTEGRAL"; "ib056" encuentra por clave.
function filtrarBusqueda() {
    const input = document.getElementById('buscarMateria');
    const palabras = normalizarBusqueda(input.value).split(/\s+/).filter(Boolean);
    const botones = document.getElementById('busquedaResultados').children;

    let visibles = 0;
    for (const boton of botones) {
        const coincide = palabras.every(p => boton.dataset.texto.includes(p));
        boton.hidden = !coincide;
        if (coincide) visibles++;
    }

    const total = botones.length;
    const estado = document.getElementById('busquedaEstado');
    if (total === 0) {
        estado.textContent = carreraEnBusqueda
            ? `SIIAU no reporta materias ofertadas para ${carreraEnBusqueda.clave} en el ciclo ${carreraEnBusqueda.ciclo}.`
            : '';
    } else if (palabras.length === 0) {
        const c = carreraEnBusqueda;
        estado.textContent = `${total} ${total === 1 ? 'materia' : 'materias'} de ${c.clave} en la oferta ${c.ciclo}. Toca una para agregarla.`;
    } else if (visibles === 0) {
        estado.textContent = `Ninguna materia coincide con "${input.value.trim()}".`;
    } else {
        estado.textContent = `${visibles} de ${total} ${visibles === 1 ? 'coincide' : 'coinciden'}.`;
    }
}

function mostrarBusqueda(carrera, preservarBusqueda = false) {
    carreraEnBusqueda = carrera;
    document.getElementById('busquedaResultados').replaceChildren(...carrera.materias.map(crearBotonBusqueda));
    if (!preservarBusqueda) document.getElementById('buscarMateria').value = '';
    filtrarBusqueda();
    sincronizarMalla();   // marca las que ya estaban elegidas (p. ej. agregadas por clave)
}

function carreraSigueSeleccionada(carrera, ciclo) {
    return document.getElementById('carrera').value === carrera.clave &&
        document.getElementById('centro').value === carrera.centro &&
        document.getElementById('ciclo').value === ciclo;
}

async function cargarMateriasOfertaCarrera(carrera, ciclo) {
    const claveCache = `${carrera.centro}|${ciclo}|${carrera.clave}`;
    if (materiasOfertaEnCurso.has(claveCache)) return materiasOfertaEnCurso.get(claveCache);

    const params = new URLSearchParams({
        centro: carrera.centro,
        ciclo,
        carrera: carrera.clave,
        nombre_carrera: carrera.nombre,
        _actualizar: Date.now().toString(),
    });
    const solicitud = (async () => {
        const respuesta = await fetch(`/api/carreras/materias?${params.toString()}`, { cache: 'no-store' });
        const datos = await respuesta.json();
        if (!respuesta.ok) throw new Error(datos.detail || `HTTP ${respuesta.status}`);
        return datos.materias || [];
    })();
    materiasOfertaEnCurso.set(claveCache, solicitud);
    try {
        return await solicitud;
    } finally {
        materiasOfertaEnCurso.delete(claveCache);
    }
}

async function alCambiarCarreraBusqueda() {
    const select = document.getElementById('carrera');
    const opcion = select.selectedOptions[0];
    if (!opcion || !select.value) {
        carreraEnBusqueda = null;
        document.getElementById('busquedaResultados').replaceChildren();
        return;
    }
    if (opcion.dataset.malla) return;   // con malla no hay búsqueda
    const carrera = carrerasPorClave.get(select.value);
    if (!carrera) return;

    const ciclo = document.getElementById('ciclo').value;
    if (Array.isArray(carrera.materias) && !carrera.materiasDinamicas) {
        carrera.ciclo = carrera.ciclo || ciclo;
        mostrarBusqueda(carrera);
        return;
    }

    const preservarBusqueda = carreraEnBusqueda?.clave === carrera.clave &&
        carreraEnBusqueda?.centro === carrera.centro && carreraEnBusqueda?.ciclo === ciclo;
    const textoBusqueda = document.getElementById('buscarMateria').value;
    carreraEnBusqueda = { ...carrera, ciclo };
    if (!preservarBusqueda) document.getElementById('buscarMateria').value = '';
    document.getElementById('busquedaResultados').replaceChildren();
    document.getElementById('busquedaEstado').textContent = `Cargando materias ofertadas de ${carrera.clave} para el ciclo ${ciclo}…`;
    const actualizar = document.getElementById('actualizarOfertaCarrera');
    actualizar.disabled = true;
    actualizar.textContent = 'Consultando SIIAU…';
    try {
        carrera.materias = await cargarMateriasOfertaCarrera(carrera, ciclo);
        carrera.ciclo = ciclo;
        carrera.materiasCiclo = ciclo;
        if (carreraSigueSeleccionada(carrera, ciclo)) {
            if (preservarBusqueda) document.getElementById('buscarMateria').value = textoBusqueda;
            mostrarBusqueda(carrera, preservarBusqueda);
        }
    } catch (error) {
        console.error('No se pudieron cargar las materias de la carrera:', error);
        if (carreraSigueSeleccionada(carrera, ciclo)) {
            carreraEnBusqueda = null;
            document.getElementById('busquedaEstado').textContent = `No se pudo consultar la oferta de ${carrera.clave}: ${error.message}`;
        }
    } finally {
        actualizar.disabled = false;
        actualizar.textContent = 'Actualizar oferta y cupos';
    }
}

function iniciarBusqueda() {
    const input = document.getElementById('buscarMateria');
    input.addEventListener('input', filtrarBusqueda);
    input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        // En un campo dentro de <form>, Enter envía el formulario (generaría horarios a media
        // búsqueda). Se evita; y si queda una sola materia, Enter la agrega. Solo agrega: si ya
        // estaba elegida no se toca (con click() se quitaría, y eso sorprende al presionar Enter).
        e.preventDefault();
        const visibles = [...document.getElementById('busquedaResultados').children].filter(b => !b.hidden);
        if (visibles.length === 1 && !materiasSet.has(visibles[0].dataset.clave)) visibles[0].click();
    });
    document.getElementById('carrera').addEventListener('change', alCambiarCarreraBusqueda);
    document.getElementById('ciclo').addEventListener('change', alCambiarCarreraBusqueda);
    document.getElementById('actualizarOfertaCarrera').addEventListener('click', alCambiarCarreraBusqueda);
}

iniciarBusqueda();
