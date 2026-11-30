// Malla curricular clicable.
//
// Idea central: la malla NO guarda su propia lista de materias elegidas. La única fuente
// de verdad es materiasSet (definido en index.html). La malla solo:
//   1. cambia materiasSet cuando tocas una materia (alternarMateria), y
//   2. se repinta leyendo materiasSet (sincronizarMalla), que renderChips llama siempre.
// Así, quitar con la ✕ de un chip o escribir una clave a mano también se refleja aquí.

// Cada carrera tiene su archivo: ICOM → mallas/icom.json. Agregar INFO solo requiere
// su JSON y habilitar la opción en el selector; este código no cambia.
function urlDeMalla(carrera) {
    return `mallas/${carrera.toLowerCase()}.json`;
}
// CENTRO_DE_LA_MALLA ('D') ya lo define centro.js, que se carga antes. No se repite aquí:
// los const de primer nivel de todos los <script> comparten ámbito, y declararlo otra vez
// es un SyntaxError que impide que este archivo corra.
const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const ESPERA_PROFESORES_MS = 500;
// Mismo límite que el backend (api/index.py responde 422 con más de 10 materias).
// Avisamos aquí para que el alumno lo vea antes de dar clic en "Generar".
const MAX_MATERIAS = 10;

// ---------- Conexión con materiasSet / renderChips / cargarProfesores ----------

// Claves de las materias (botones) de una columna de semestre.
function clavesDeColumna(columna) {
    return Array.from(columna.querySelectorAll('.malla-materia')).map(b => b.dataset.clave);
}

// Pinta cada botón según esté o no en materiasSet. Se llama desde renderChips,
// que es por donde pasan todos los cambios (malla, input, pegar, ✕ del chip).
function sincronizarMalla() {
    document.querySelectorAll('.malla-materia').forEach(boton => {
        const elegida = materiasSet.has(boton.dataset.clave);
        boton.setAttribute('aria-pressed', elegida ? 'true' : 'false');
    });

    // Un semestre está "completo" si todas sus materias están en materiasSet.
    // Se calcula cada vez (no se guarda) para que siempre coincida con los chips.
    document.querySelectorAll('.malla-columna').forEach(columna => {
        const boton = columna.querySelector('.malla-semestre-boton');
        const completo = clavesDeColumna(columna).every(clave => materiasSet.has(clave));
        boton.setAttribute('aria-pressed', completo ? 'true' : 'false');
    });

    actualizarContador();
}

// "3 de 10 materias", o un aviso si se pasa del límite del generador.
// Vive aquí porque sincronizarMalla ya se llama en cada cambio de materiasSet.
function actualizarContador() {
    const contador = document.getElementById('contadorMaterias');
    const total = materiasSet.size;
    contador.classList.toggle('contador-excedido', total > MAX_MATERIAS);
    if (total === 0) {
        contador.textContent = '';   // ya se ve "No hay materias agregadas aún."
    } else if (total <= MAX_MATERIAS) {
        contador.textContent = `${total} de ${MAX_MATERIAS} materias`;
    } else {
        contador.textContent = `Llevas ${total} materias y el generador acepta máximo ${MAX_MATERIAS}: quita ${total - MAX_MATERIAS}.`;
    }
}

// cargarProfesores consulta SIIAU por TODAS las materias elegidas. Si alguien toca 6
// materias seguidas serían 6 consultas completas; con esta espera solo sale la última.
let temporizadorProfesores = null;
function programarCargaProfesores() {
    clearTimeout(temporizadorProfesores);
    temporizadorProfesores = setTimeout(() => cargarProfesores(), ESPERA_PROFESORES_MS);
}

// Al tocar una materia: se agrega o se quita de materiasSet. No se usa removerMateria()
// porque esa llama cargarProfesores al instante y nos saltaríamos la espera.
function alternarMateria(clave) {
    if (materiasSet.has(clave)) {
        materiasSet.delete(clave);
    } else {
        materiasSet.add(clave);
    }
    renderChips();               // chips al instante (y, adentro, sincronizarMalla)
    programarCargaProfesores();  // profesores después de la pausa
}

// Botón de semestre: si falta alguna materia del semestre, agrega todas;
// si ya estaban todas, las quita. Mismo camino que una materia suelta.
function alternarSemestre(columna) {
    const claves = clavesDeColumna(columna);
    const completo = claves.every(clave => materiasSet.has(clave));
    claves.forEach(clave => completo ? materiasSet.delete(clave) : materiasSet.add(clave));
    renderChips();
    programarCargaProfesores();
}

// ---------- Construcción de la malla (solo crea elementos; no guarda estado) ----------

function crearBotonMateria(materia) {
    const boton = document.createElement('button');
    boton.type = 'button';   // dentro de <form>: sin esto, tocarla enviaría el formulario
    boton.className = `malla-materia perfil-${materia.perfil || 'ninguno'}`;
    if (materia.area) boton.classList.add(`area-${materia.area}`);
    boton.dataset.clave = materia.clave;
    boton.setAttribute('aria-pressed', 'false');

    // textContent (no innerHTML) para que ningún texto del JSON se interprete como HTML.
    const nombre = document.createElement('span');
    nombre.className = 'malla-nombre';
    nombre.textContent = materia.nombre;
    const datos = document.createElement('span');
    datos.className = 'malla-datos';
    datos.textContent = `${materia.clave} · ${materia.creditos} cr.`;
    boton.append(nombre, datos);

    if (materia.nota) boton.title = materia.nota;   // p. ej. la duda de IL374
    boton.addEventListener('click', () => alternarMateria(materia.clave));
    return boton;
}

function crearTarjetaActividad(actividad) {
    const tarjeta = document.createElement('div');   // no es botón: no se inscribe
    tarjeta.className = 'malla-actividad';
    const nombre = document.createElement('strong');
    nombre.textContent = actividad.nombre;
    tarjeta.append(nombre, `${actividad.creditos} cr. · actividad, no se agrega al horario`);
    return tarjeta;
}

function crearTarjetaModulos(modulos) {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'malla-modulos';
    const titulo = document.createElement('strong');
    titulo.textContent = 'Módulos especializantes (elige 2, de 6.º a 9.º)';
    const nota = document.createElement('p');
    nota.textContent = 'Toca una materia para agregarla. Las que no tienen clave en el catálogo se agregan por clave cuando aparezcan en SIIAU.';

    const lista = document.createElement('ul');
    modulos.opciones.forEach(opcion => {
        const item = document.createElement('li');
        const nombreModulo = document.createElement('span');
        nombreModulo.className = 'malla-modulo-nombre';
        nombreModulo.textContent = `${opcion.numero}. ${opcion.nombre}`;
        item.appendChild(nombreModulo);

        opcion.materias.forEach(unidad => {
            if (unidad.clave) {
                // Mismo botón que las materias de los semestres: así sincronizarMalla,
                // alternarMateria, los chips y el contador funcionan igual sin código extra.
                // (No cuenta para ningún botón de semestre: esos solo miran su columna.)
                item.appendChild(crearBotonMateria(unidad));
            } else {
                // Sin clave confirmada (p. ej. Tecnologías emergentes): solo texto, no se puede elegir.
                const sinClave = document.createElement('span');
                sinClave.className = 'malla-sin-clave';
                sinClave.textContent = `${unidad.nombre} · sin clave`;
                item.appendChild(sinClave);
            }
        });
        lista.appendChild(item);
    });
    tarjeta.append(titulo, nota, lista);
    return tarjeta;
}

function crearLeyenda(malla) {
    const leyenda = document.getElementById('mallaLeyenda');
    const agregar = (claseMuestra, texto) => {
        const item = document.createElement('span');
        const muestra = document.createElement('i');
        muestra.className = claseMuestra;
        muestra.setAttribute('aria-hidden', 'true');
        item.append(muestra, texto);
        leyenda.appendChild(item);
    };
    // Los textos salen del propio JSON (perfiles y areas) para no repetirlos aquí.
    Object.entries(malla.perfiles).forEach(([clave, texto]) => agregar(`leyenda-fondo perfil-${clave}`, texto));
    agregar('leyenda-fondo perfil-ninguno', 'Sin perfil');
    Object.entries(malla.areas).forEach(([clave, texto]) => agregar(`leyenda-franja area-${clave}`, texto));
    agregar('leyenda-actividad', 'Actividad (no se inscribe)');
}

function construirMalla(malla) {
    const grid = document.getElementById('mallaGrid');
    for (let semestre = 1; semestre <= 9; semestre++) {
        const columna = document.createElement('div');
        columna.className = 'malla-columna';

        // El encabezado sigue siendo <h3> (estructura para lectores de pantalla) y adentro
        // lleva el botón. La etiqueta no cambia con el estado: eso lo dice aria-pressed.
        const encabezado = document.createElement('h3');
        encabezado.className = 'malla-semestre';
        const botonSemestre = document.createElement('button');
        botonSemestre.type = 'button';
        botonSemestre.className = 'malla-semestre-boton';
        botonSemestre.textContent = `SEM ${ROMANOS[semestre - 1]}`;
        botonSemestre.setAttribute('aria-label', `Semestre ${ROMANOS[semestre - 1]}: todas sus materias`);
        botonSemestre.setAttribute('aria-pressed', 'false');
        botonSemestre.addEventListener('click', () => alternarSemestre(columna));
        encabezado.appendChild(botonSemestre);
        columna.appendChild(encabezado);

        malla.materias
            .filter(m => m.semestre === semestre)
            .forEach(m => columna.appendChild(crearBotonMateria(m)));
        (malla.actividades || [])
            .filter(a => a.semestre === semestre)
            .forEach(a => columna.appendChild(crearTarjetaActividad(a)));

        grid.appendChild(columna);
    }
    if (malla.modulos) grid.appendChild(crearTarjetaModulos(malla.modulos));
    crearLeyenda(malla);
}

// ---------- Mostrar / ocultar según el centro ----------

// Fuera de CUCEI la malla no aplica (centro.js muestra el aviso para agregar por clave).
// Las materias que ya estaban elegidas se quedan en materiasSet: siguen siendo claves válidas.
// Una sola función decide qué se ve en la tarjeta, con dos datos:
//   - ¿la carrera elegida tiene malla? (data-malla de su <option>)
//   - ¿el centro es CUCEI? (la malla de ICOM es de su plan en CUCEI)
// El selector de carrera nunca se oculta: con 50+ carreras el alumno siempre debe poder cambiarla.
function actualizarVisibilidadMalla() {
    const opcion = document.getElementById('carrera').selectedOptions[0];
    const tieneMalla = Boolean(opcion && opcion.dataset.malla);
    const centroDeLaMalla = document.getElementById('centro').value === CENTRO_DE_LA_MALLA;
    const verMalla = tieneMalla && centroDeLaMalla;

    document.getElementById('mallaContenido').hidden = !verMalla;
    document.getElementById('mallaInstrucciones').hidden = !verMalla;
    // Sin malla se muestra la búsqueda en sus materias (js/busqueda.js) y el título lo dice.
    document.getElementById('busquedaMaterias').hidden = tieneMalla;
    document.getElementById('mallaTitulo').textContent =
        tieneMalla ? '1. Toca tus materias en la malla' : '1. Busca tus materias';
}

// Al cambiar de carrera: si tiene malla se carga su archivo; en todo caso se ajusta qué se ve.
function alCambiarCarrera() {
    const opcion = document.getElementById('carrera').selectedOptions[0];
    if (opcion && opcion.dataset.malla) cargarMalla(opcion.dataset.malla);
    actualizarVisibilidadMalla();
}

// ---------- Arranque ----------

// Carga (o vuelve a cargar) la malla de una carrera. Limpia lo anterior primero para
// que al cambiar de carrera no se mezclen columnas ni entradas de leyenda.
// Las materias ya elegidas se quedan en materiasSet: son claves válidas de cualquier carrera.
async function cargarMalla(carrera) {
    const grid = document.getElementById('mallaGrid');
    grid.replaceChildren();
    document.getElementById('mallaLeyenda').replaceChildren();
    try {
        const respuesta = await fetch(urlDeMalla(carrera));
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const malla = await respuesta.json();
        document.getElementById('mallaCarrera').textContent = malla.nombre;   // título desde el JSON
        construirMalla(malla);
        sincronizarMalla();   // pinta lo que ya estuviera en materiasSet
    } catch (error) {
        console.error('No se pudo cargar la malla:', error);
        // Sin JSON no hay nombre completo: se muestra la clave para no dejar el título anterior.
        document.getElementById('mallaCarrera').textContent = carrera;
        grid.textContent = 'No se pudo cargar la malla. Puedes agregar tus materias por clave.';
    }
}

function iniciarMalla() {
    actualizarVisibilidadMalla();
    document.getElementById('centro').addEventListener('change', actualizarVisibilidadMalla);

    document.getElementById('carrera').addEventListener('change', alCambiarCarrera);
    alCambiarCarrera();   // carga la malla de la carrera inicial (ICOM)
}

// Se carga al final del <body>: el contenedor ya existe. El fetch es asíncrono, así que
// para cuando el alumno toque algo, el script de index.html (materiasSet, renderChips…) ya corrió.
iniciarMalla();
