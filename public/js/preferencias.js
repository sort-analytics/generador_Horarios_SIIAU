// Preferencias plegadas en <details id="preferencias">.
// Este archivo solo (1) mantiene al día el resumen que se ve con la sección cerrada y
// (2) abre la sección si el formulario encuentra un campo inválido adentro.
// No cambia qué se manda al backend: eso lo sigue leyendo el submit de siiauForm.

// Texto de los días: con los 7 marcados o ninguno (el backend no filtra) es "Todos los días";
// si no, las 3 primeras letras de cada uno: "Lun, Mié, Vie".
function resumenDias(dias) {
    if (dias.length === 0 || dias.length === 7) return 'Todos los días';
    return dias.map(dia => dia.slice(0, 3)).join(', ');
}

// "Sin preferencias de profesores", o cuántos se marcaron: "2 preferidos · 1 excluido".
function resumenProfesores(deseados, excluidos) {
    if (deseados === 0 && excluidos === 0) return 'Sin preferencias de profesores';
    const partes = [];
    if (deseados > 0) partes.push(`${deseados} ${deseados === 1 ? 'preferido' : 'preferidos'}`);
    if (excluidos > 0) partes.push(`${excluidos} ${excluidos === 1 ? 'excluido' : 'excluidos'}`);
    return partes.join(' · ');
}

// Lee el estado actual de los campos y arma el resumen completo.
function actualizarResumenPreferencias() {
    const dias = Array.from(document.querySelectorAll('.availability-day:checked')).map(c => c.value);
    const inicio = document.getElementById('horaInicio').value;
    const fin = document.getElementById('horaFin').value;
    const max = document.getElementById('maxResultados').value;
    const deseados = document.querySelectorAll('.chk-deseados:checked').length;
    const excluidos = document.querySelectorAll('.chk-excluidos:checked').length;

    document.getElementById('preferenciasResumen').textContent = [
        resumenDias(dias),
        `${inicio || '—'}–${fin || '—'}`,
        `${max} horarios`,
        resumenProfesores(deseados, excluidos),
    ].join(' · ');
}

const seccionPreferencias = document.getElementById('preferencias');

// Un solo listener en el <details>: los eventos 'change' e 'input' suben desde cualquier
// campo de adentro, incluidas las casillas de profesores que cargarProfesores crea después.
seccionPreferencias.addEventListener('change', actualizarResumenPreferencias);
seccionPreferencias.addEventListener('input', actualizarResumenPreferencias);

// cargarProfesores reemplaza las listas sin disparar 'change' (p. ej. si un profesor ya no
// sale al quitar una materia); observamos esos cambios para que el conteo no quede viejo.
const observador = new MutationObserver(actualizarResumenPreferencias);
observador.observe(document.getElementById('profesoresDeseados'), { childList: true });
observador.observe(document.getElementById('profesoresExcluidos'), { childList: true });

// Si "Hasta" es antes que "Desde" con la sección cerrada, el navegador no puede mostrar el
// mensaje sobre un campo oculto y el botón parece no hacer nada. 'invalid' no burbujea,
// por eso se escucha en fase de captura (el true) sobre el formulario.
document.getElementById('siiauForm').addEventListener('invalid', (e) => {
    if (seccionPreferencias.contains(e.target)) seccionPreferencias.open = true;
}, true);

// Este script se carga al final del <body>, así que los campos ya existen.
actualizarResumenPreferencias();
