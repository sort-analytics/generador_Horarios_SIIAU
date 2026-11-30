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
    datos.textContent = materia.clave;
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
    if (palabras.length === 0) {
        const c = carreraEnBusqueda;
        estado.textContent = `${total} ${total === 1 ? 'materia' : 'materias'} de ${c.clave} en la oferta ${c.ciclo}. Toca una para agregarla.`;
    } else if (visibles === 0) {
        estado.textContent = `Ninguna materia coincide con "${input.value.trim()}".`;
    } else {
        estado.textContent = `${visibles} de ${total} ${visibles === 1 ? 'coincide' : 'coinciden'}.`;
    }
}

function mostrarBusqueda(carrera) {
    carreraEnBusqueda = carrera;
    document.getElementById('busquedaResultados').replaceChildren(...carrera.materias.map(crearBotonBusqueda));
    document.getElementById('buscarMateria').value = '';   // la búsqueda anterior era de otra carrera
    filtrarBusqueda();
    sincronizarMalla();   // marca las que ya estaban elegidas (p. ej. agregadas por clave)
}

function alCambiarCarreraBusqueda() {
    const select = document.getElementById('carrera');
    const opcion = select.selectedOptions[0];
    if (!opcion || opcion.dataset.malla) return;   // con malla no hay búsqueda
    const carrera = carrerasPorClave.get(select.value);
    if (carrera) mostrarBusqueda(carrera);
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
}

iniciarBusqueda();
