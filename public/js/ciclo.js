// Ciclo escolar automático según la fecha.
// Va en su propio archivo para no crecer index.html (y evitar conflictos con el equipo).
//
// Regla de SIIAU que usamos (AAAA = año):
//   enero–mayo       → AAAA10  (calendario A, en curso)
//   junio–octubre    → AAAA20  (calendario B)
//   noviembre–dic.   → (AAAA+1)10  (ya se inscribe el A del año siguiente)
// El verano (AAAA80) no se elige solo: queda como opción manual en "Opciones avanzadas".

// Recibe la fecha como parámetro (no usa new Date() adentro) para poder
// probarla con cualquier día, p. ej. cicloPorFecha(new Date(2026, 4, 31)).
function cicloPorFecha(fecha) {
    const anio = fecha.getFullYear();
    const mes = fecha.getMonth(); // 0 = enero … 11 = diciembre

    if (mes <= 4) return `${anio}10`;     // ene–may
    if (mes <= 9) return `${anio}20`;     // jun–oct
    return `${anio + 1}10`;               // nov–dic
}

// Texto legible del ciclo, igual que en las opciones del selector:
// 202710 → "Calendario 27 A", 202680 → "Ciclo de Verano 2026".
function nombreCiclo(ciclo) {
    const anio = ciclo.slice(0, 4);
    const tipo = ciclo.slice(4);
    if (tipo === '80') return `Ciclo de Verano ${anio}`;
    const letra = tipo === '10' ? 'A' : 'B';
    return `Calendario ${anio.slice(2)} ${letra}`;
}

// Pone el ciclo calculado en el <select id="ciclo"> y mantiene al día el
// resumen de "Opciones avanzadas".
function aplicarCicloAutomatico() {
    const select = document.getElementById('ciclo');
    const resumen = document.getElementById('cicloResumen');
    const ciclo = cicloPorFecha(new Date());

    // Si el ciclo no está en la lista (p. ej. en 2028), se agrega al inicio
    // para que la página no dependa de que alguien actualice el HTML cada año.
    if (!select.querySelector(`option[value="${ciclo}"]`)) {
        select.prepend(new Option(`${ciclo} - ${nombreCiclo(ciclo)}`, ciclo));
    }
    select.value = ciclo;

    // El resumen muestra el ciclo vigente aunque <details> esté cerrado,
    // así el alumno sabe qué se consulta sin abrir nada.
    const actualizarResumen = () => {
        resumen.textContent = `${select.value} (${nombreCiclo(select.value)})`;
    };
    actualizarResumen();
    select.addEventListener('change', actualizarResumen);

    // Los profesores dependen del ciclo: al cambiarlo hay que volver a pedirlos, si no
    // las listas mostrarían profesores de otro ciclo. cargarProfesores está en index.html;
    // aún no existe cuando corre este archivo, pero sí cuando el alumno cambia el selector.
    select.addEventListener('change', () => cargarProfesores());
}

// Este script se carga al final del <body>, así que el <select> ya existe.
aplicarCicloAutomatico();
