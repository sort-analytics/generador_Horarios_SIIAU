"""Experimentos: fuerza bruta contra el backtracking real del proyecto.

Uso (desde la raíz del repo):
    pip install -r requirements.txt        # las mismas dependencias de la API
    python scripts/experimentos.py         # escribe public/aboutproject/resultados.json
    python scripts/experimentos.py --salida otra/ruta.json   # para probar sin tocar public/

Qué compara:
  - Fuerza bruta: arma TODAS las combinaciones (una sección por materia, producto cartesiano)
    y después descarta las que tienen empalme.
  - Backtracking con poda: `generar_combinaciones` de api/index.py, importado tal cual (no se
    modifica api/). Elige materia por materia y corta la rama en cuanto hay un empalme.

Las dos usan la misma función de empalmes (`secciones_se_empalman`) y la misma puntuación, así
que la diferencia medida es solo la estrategia.

Datos sintéticos con semilla fija (se pueden reproducir). No se mide con SIIAU real porque ahí
el tiempo lo domina la red (una consulta por materia) y cambia en cada corrida.
"""
import itertools
import json
import os
import platform
import random
import statistics
import sys
import time
from datetime import datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import api.index as api   # noqa: E402  (se importa después de ajustar sys.path)

SALIDA = RAIZ / "public" / "aboutproject" / "resultados.json"
SEMILLA = 42
REPETICIONES = 3          # el tiempo que se publica es la mediana de estas corridas
LIMITE_RESULTADOS = 50    # lo mismo que pide la página como máximo

# (materias, secciones por materia). Crecen como n^m: de 125 a 117,649 combinaciones.
TAMANOS = [(3, 5), (4, 6), (5, 6), (6, 7)]

# Patrones típicos de CUCEI: 2 días a la semana, bloques de 2 horas (07:00–08:55, 09:00–10:55…).
PATRONES_DIAS = [["Lunes", "Miércoles"], ["Martes", "Jueves"]]
INICIOS = [7, 9, 11, 13, 15, 17, 19]


def generar_datos(materias, secciones, aleatorio, con_horarios=True):
    """Oferta sintética con el mismo formato que devuelve extraer_oferta_siiau."""
    resultados, nrc = {}, 100000
    for i in range(materias):
        clave = f"M{i + 1:03d}"
        lista = []
        for s in range(secciones):
            nrc += 1
            inicio = aleatorio.choice(INICIOS)
            horarios = [{
                "dias": aleatorio.choice(PATRONES_DIAS),
                "hora_inicio": f"{inicio:02d}00",
                "hora_fin": f"{inicio + 1:02d}55",
            }] if con_horarios else []   # sin horarios = lo que publicó SIIAU para 202710
            lista.append({
                "nrc": str(nrc), "clave": clave, "seccion": f"D{s + 1:02d}",
                "profesores": [f"PROFESOR {aleatorio.randint(1, 30)}"],
                "disponibles": aleatorio.randint(1, 40),   # >0: el generador ignora secciones llenas
                "horarios": horarios,
            })
        resultados[clave] = lista
    return list(resultados), resultados


def fuerza_bruta(materias, resultados, limite):
    """Referencia: genera las n^m combinaciones completas y luego revisa empalmes."""
    opciones = [resultados[m] for m in materias]
    validas, revisadas = [], 0
    for combinacion in itertools.product(*opciones):
        revisadas += 1
        hay_empalme = any(api.secciones_se_empalman(a, b) for a, b in itertools.combinations(combinacion, 2))
        if not hay_empalme:
            validas.append({"secciones": list(combinacion), **api.puntuar_horario(list(combinacion), set())})
    validas.sort(key=lambda h: (h["puntuacion"], h["minutos_libres"], h["dias_con_clase"]))
    return validas[:limite], revisadas, len(validas)


def backtracking(materias, resultados, limite):
    """La estrategia del proyecto, sin cambios: api.generar_combinaciones."""
    return api.generar_combinaciones(materias, resultados, None, None, None, set(), set(), limite)


def medir_tiempo(funcion, *argumentos):
    tiempos = []
    for _ in range(REPETICIONES):
        inicio = time.perf_counter()
        funcion(*argumentos)
        tiempos.append(time.perf_counter() - inicio)
    return statistics.median(tiempos) * 1000   # milisegundos


def contar(funcion, *argumentos):
    """Corrida aparte (no cronometrada) para contar trabajo sin tocar api/:
       - comparaciones: llamadas a secciones_se_empalman (se envuelve con un contador);
       - nodos: llamadas a la función interna `explorar` (se observan con sys.setprofile)."""
    cuenta = {"comparaciones": 0, "nodos": 0}
    original = api.secciones_se_empalman

    def con_contador(a, b):
        cuenta["comparaciones"] += 1
        return original(a, b)

    def observar(marco, evento, _arg):
        if evento == "call" and marco.f_code.co_name == "explorar":
            cuenta["nodos"] += 1

    api.secciones_se_empalman = con_contador   # explorar busca el nombre en el módulo al llamarlo
    sys.setprofile(observar)
    try:
        resultado = funcion(*argumentos)
    finally:
        sys.setprofile(None)
        api.secciones_se_empalman = original
    return resultado, cuenta


def nrcs(horarios):
    """Cada horario como el conjunto de sus NRC, para comparar resultados de ambas estrategias."""
    return {tuple(sorted(s["nrc"] for s in h["secciones"])) for h in horarios}


def correr_caso(materias, secciones, aleatorio, escenario):
    lista, resultados = generar_datos(materias, secciones, aleatorio, con_horarios=(escenario == "normal"))
    posibles = secciones ** materias

    # Conteos y verificación con límite enorme: así ambas devuelven TODOS los horarios válidos.
    (fb_todos, fb_revisadas, fb_validas), fb_cuenta = contar(fuerza_bruta, lista, resultados, 10 ** 9)
    (bt_todos, bt_evaluadas, bt_limitada), bt_cuenta = contar(backtracking, lista, resultados, 10 ** 9)

    caso = {
        "escenario": escenario,
        "materias": materias,
        "secciones_por_materia": secciones,
        "combinaciones_posibles": posibles,
        "horarios_validos": fb_validas,
        "fuerza_bruta": {
            "tiempo_ms": round(medir_tiempo(fuerza_bruta, lista, resultados, LIMITE_RESULTADOS), 2),
            # Misma unidad que el backtracking (nodos del árbol materia por materia): el producto
            # cartesiano recorre el árbol COMPLETO, 1 + n + n² + … + nᵐ nodos, sin podar ninguno.
            # Si solo se contaran las hojas (nᵐ), parecería que hace menos trabajo que el backtracking.
            "nodos_visitados": sum(secciones ** k for k in range(materias + 1)),
            "combinaciones_revisadas": fb_revisadas,
            "comparaciones_de_empalme": fb_cuenta["comparaciones"],
        },
        "backtracking": {
            "tiempo_ms": round(medir_tiempo(backtracking, lista, resultados, LIMITE_RESULTADOS), 2),
            "nodos_visitados": bt_cuenta["nodos"],
            "combinaciones_revisadas": bt_evaluadas,
            "comparaciones_de_empalme": bt_cuenta["comparaciones"],
            "se_detuvo_en_el_limite": bt_limitada,
        },
        # Si el backtracking no llegó a su límite, debe encontrar exactamente los mismos horarios.
        "mismos_horarios": (nrcs(fb_todos) == nrcs(bt_todos)) if not bt_limitada else None,
    }
    return caso


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    salida = Path(sys.argv[sys.argv.index("--salida") + 1]) if "--salida" in sys.argv else SALIDA
    aleatorio = random.Random(SEMILLA)
    casos = []
    for materias, secciones in TAMANOS:
        print(f"Midiendo {materias} materias × {secciones} secciones…", flush=True)
        casos.append(correr_caso(materias, secciones, aleatorio, "normal"))
    # Peor caso real: secciones sin días ni horas (ciclo 202710 en nov 2026). Nada se empalma,
    # la poda no corta y el backtracking recorre todo hasta su límite.
    materias, secciones = TAMANOS[-1]
    print(f"Midiendo peor caso (sin horarios) {materias} × {secciones}…", flush=True)
    casos.append(correr_caso(materias, secciones, aleatorio, "sin_horarios"))

    datos = {
        "generado_con": "scripts/experimentos.py",
        "fecha": datetime.now().strftime("%Y-%m-%d"),   # fecha local de la máquina que midió
        "semilla": SEMILLA,
        "repeticiones": REPETICIONES,
        "limite_resultados": LIMITE_RESULTADOS,
        # Sin nombre de la máquina: solo lo que ayuda a interpretar los tiempos.
        "entorno": {
            "python": platform.python_version(),
            "sistema": f"{platform.system()} {platform.release()}",
            "arquitectura": platform.machine(),
            "nucleos": os.cpu_count(),
        },
        "casos": casos,
    }
    salida.parent.mkdir(parents=True, exist_ok=True)
    salida.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

    print("\nmaterias×secc  posibles  válidos | FB ms    BT ms   | FB comp.   BT comp.  | BT nodos  límite | mismos")
    for c in casos:
        fb, bt = c["fuerza_bruta"], c["backtracking"]
        print(f"{c['materias']}×{c['secciones_por_materia']} {c['escenario'][:6]:6} {c['combinaciones_posibles']:>8} {c['horarios_validos']:>8} | "
              f"{fb['tiempo_ms']:>8} {bt['tiempo_ms']:>8} | {fb['comparaciones_de_empalme']:>9} {bt['comparaciones_de_empalme']:>9} | "
              f"{bt['nodos_visitados']:>8} {str(bt['se_detuvo_en_el_limite']):>6} | {c['mismos_horarios']}")
    print(f"\nEscrito: {salida}")


if __name__ == "__main__":
    main()
