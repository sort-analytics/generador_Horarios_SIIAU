// Aviso cuando SIIAU publica las secciones de un ciclo pero todavía sin días ni horas.
//
// Por qué hace falta: sin horas no puede haber empalmes, así que el generador da todas
// las combinaciones por "compatibles" y los calendarios salen vacíos. Pasa, por ejemplo,
// en noviembre con el ciclo que viene (el que elige js/ciclo.js por la fecha).
// Se llama desde el submit de index.html justo después de pintar los resultados.

// true si TODAS las secciones de los horarios generados vienen sin días ni horas.
// Se pide "todas" y no "alguna": una materia en línea puede no tener horario y aun así
// el resto del horario sí sirve; ahí no hay que avisar.
function horariosSinDias(data) {
    const secciones = (data.horarios || []).flatMap(h => h.secciones || []);
    if (secciones.length === 0) return false;   // no se generó nada: ya hay otro mensaje
    return secciones.every(seccion =>
        !(seccion.horarios || []).some(r => (r.dias || []).length > 0 && r.hora_inicio && r.hora_fin)
    );
}

function revisarHorariosSinDias(data) {
    const aviso = document.getElementById('avisoSinHorarios');
    if (!horariosSinDias(data)) {
        aviso.hidden = true;
        return;
    }

    // data.ciclo es el ciclo que respondió el backend, no lo que diga el select ahora.
    const ciclo = String(data.ciclo || document.getElementById('ciclo').value);
    const anterior = cicloAnterior(ciclo);

    const texto = document.createElement('p');
    texto.textContent = `SIIAU todavía no publica los días y horas del ciclo ${ciclo} (${nombreCiclo(ciclo)}). ` +
        'Por eso estos horarios no se pueden comparar y los calendarios salen vacíos.';
    aviso.replaceChildren(texto);

    // Con verano no hay "ciclo anterior" definido: se deja solo el texto.
    if (anterior) {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = 'mt-3 min-h-[44px] px-4 rounded-lg bg-blue-900 hover:bg-blue-950 text-white font-semibold';
        boton.textContent = `Usar ${anterior} (${nombreCiclo(anterior)})`;
        boton.addEventListener('click', () => {
            seleccionarCiclo(anterior);   // cambia el select de Opciones avanzadas
            document.getElementById('siiauForm').requestSubmit();   // y vuelve a generar
        });
        aviso.appendChild(boton);
    }
    aviso.hidden = false;
}
