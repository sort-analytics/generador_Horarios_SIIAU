// Centro universitario: el selector está en "Opciones avanzadas" con CUCEI ("D") elegido.
// Este archivo mantiene al día el resumen y aclara dónde aplica la malla local.

// La malla curricular que mostramos es del plan de CUCEI.
const CENTRO_DE_LA_MALLA = 'D';

// Nombre corto para el resumen, sacado del texto de la opción:
//   "D - C.U. DE CS. EXACTAS E ING. (CUCEI)" → "CUCEI"   (si trae siglas entre paréntesis)
//   "3 - C. U. DE TLAJOMULCO"                → "C. U. DE TLAJOMULCO"   (si no, lo que va tras " - ")
function nombreCortoCentro(textoOpcion) {
    const siglas = textoOpcion.match(/\(([^)]+)\)\s*$/);
    if (siglas) return siglas[1];
    return textoOpcion.split(' - ').slice(1).join(' - ').trim();
}

function actualizarCentro() {
    const select = document.getElementById('centro');
    const opcion = select.options[select.selectedIndex];

    document.getElementById('centroResumen').textContent = nombreCortoCentro(opcion.textContent);

    // Fuera de CUCEI la malla local no corresponde; las carreras y oferta se consultan a SIIAU.
    const esOtroCentro = select.value !== CENTRO_DE_LA_MALLA;
    document.getElementById('avisoCentro').classList.toggle('hidden', !esOtroCentro);
}

// Este script se carga al final del <body>, así que el <select> ya existe.
document.getElementById('centro').addEventListener('change', actualizarCentro);

// Igual que con el ciclo: otro centro tiene otra oferta y otros profesores, así que se
// vuelven a pedir. (cargarProfesores está en index.html y ya existe cuando ocurre el cambio.)
document.getElementById('centro').addEventListener('change', () => cargarProfesores());
actualizarCentro();
