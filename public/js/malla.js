// Malla curricular clicable.
//
// Idea central: la malla NO guarda su propia lista de materias elegidas. La única fuente
// de verdad es materiasSet (definido en index.html). La malla solo:
//   1. cambia materiasSet cuando tocas una materia (alternarMateria), y
//   2. se repinta leyendo materiasSet (sincronizarMalla), que renderChips llama siempre.
// Así, quitar con la ✕ de un chip o escribir una clave a mano también se refleja aquí.

const MALLA_URL = 'mallas/icom.json';   // el selector de carrera (commit aparte) cambiará esto
// CENTRO_DE_LA_MALLA ('D') ya lo define centro.js, que se carga antes. No se repite aquí:
// los const de primer nivel de todos los <script> comparten ámbito, y declararlo otra vez
// es un SyntaxError que impide que este archivo corra.
const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const ESPERA_PROFESORES_MS = 500;

// ---------- Conexión con materiasSet / renderChips / cargarProfesores ----------

// Pinta cada botón según esté o no en materiasSet. Se llama desde renderChips,
// que es por donde pasan todos los cambios (malla, input, pegar, ✕ del chip).
function sincronizarMalla() {
    document.querySelectorAll('.malla-materia').forEach(boton => {
        const elegida = materiasSet.has(boton.dataset.clave);
        boton.setAttribute('aria-pressed', elegida ? 'true' : 'false');
    });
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
    nota.textContent = 'La malla no trae sus claves: búscalas en SIIAU y agrégalas por clave.';

    const lista = document.createElement('ul');
    modulos.opciones.forEach(opcion => {
        const item = document.createElement('li');
        const unidades = document.createElement('span');
        unidades.textContent = opcion.materias.map(u => u.nombre).join(' · ');
        item.append(`${opcion.numero}. ${opcion.nombre}`, unidades);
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

        const encabezado = document.createElement('h3');
        encabezado.className = 'malla-semestre';
        encabezado.textContent = `SEM ${ROMANOS[semestre - 1]}`;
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
function actualizarVisibilidadMalla() {
    const centro = document.getElementById('centro').value;
    document.getElementById('malla').hidden = centro !== CENTRO_DE_LA_MALLA;
}

// ---------- Arranque ----------

async function iniciarMalla() {
    actualizarVisibilidadMalla();
    document.getElementById('centro').addEventListener('change', actualizarVisibilidadMalla);
    try {
        const respuesta = await fetch(MALLA_URL);
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        construirMalla(await respuesta.json());
        sincronizarMalla();   // por si ya había materias en materiasSet antes de que llegara el JSON
    } catch (error) {
        console.error('No se pudo cargar la malla:', error);
        document.getElementById('mallaGrid').textContent =
            'No se pudo cargar la malla. Puedes agregar tus materias por clave.';
    }
}

// Se carga al final del <body>: el contenedor ya existe. El fetch es asíncrono, así que
// para cuando el alumno toque algo, el script de index.html (materiasSet, renderChips…) ya corrió.
iniciarMalla();
