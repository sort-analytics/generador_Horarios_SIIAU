"""Convierte los Excel de carreras (hoja "Materias_Unicas") en el JSON que usa el frontend.

Uso (desde la raíz del repo):
    pip install -r scripts/requirements.txt
    python scripts/convertir_carreras.py "D:/ruta/a/carreras-xlsx"
    python scripts/convertir_carreras.py "D:/ruta/a/carreras-xlsx" --solo-revisar   # no escribe

Cada Excel trae una carrera con las columnas: centro, ciclo, carrera, codigo, nombre.
El script NO inventa datos: lo que viene sucio se limpia (si la corrección es obvia, como
quitar espacios) o se deja fuera, y todo queda en el reporte que se imprime al final.

La salida es estable: el mismo Excel produce el mismo JSON byte por byte (no lleva fecha y
va ordenado), así el diff de git solo muestra lo que de verdad cambió.
"""
import argparse
import collections
import json
import re
import sys
from pathlib import Path

import openpyxl

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "public" / "carreras" / "cucei.json"
CARPETA_MALLAS = RAIZ / "public" / "mallas"

HOJA = "Materias_Unicas"
ENCABEZADO = ("centro", "ciclo", "carrera", "codigo", "nombre")

# Forma de las claves de SIIAU: 1–2 letras y 3–4 dígitos (I5288, IL355, CB224, V2455, MT101).
CLAVE_VALIDA = re.compile(r"^[A-Z]{1,2}[0-9]{3,4}$")

# Siglas del Excel → código de centro que usa SIIAU (el mismo del selector de index.html).
# Solo están los centros que traen sus siglas en ese selector; si aparece otro, la carrera
# se deja fuera y se reporta para agregarlo aquí a mano (no se adivina el código).
CENTROS = {
    "CUCEI": "D",
    "CUAAD": "A",
    "CUCBA": "B",
    "CUCEA": "C",
    "CUCS": "E",
    "CUCSH": "F",
    "SUV": "U",
}


class Reporte:
    """Junta lo que se limpió o se dejó fuera, por carrera, para imprimirlo al final."""

    def __init__(self):
        self.limpiado = collections.defaultdict(list)
        self.fuera = collections.defaultdict(list)

    def limpia(self, carrera, texto):
        self.limpiado[carrera].append(texto)

    def deja_fuera(self, carrera, texto):
        self.fuera[carrera].append(texto)


def leer_excel(ruta, reporte):
    """Devuelve (clave_carrera, nombre_carrera, centro, ciclo, materias) o None si no sirve."""
    prefijo = ruta.name.split("_-_")[0]   # "ICOM_-_INGENIERIA..." → "ICOM"
    libro = openpyxl.load_workbook(ruta, read_only=True, data_only=True)
    try:
        if HOJA not in libro.sheetnames:
            reporte.deja_fuera(prefijo, f"no tiene la hoja {HOJA} (hojas: {libro.sheetnames})")
            return None
        filas = list(libro[HOJA].iter_rows(values_only=True))
    finally:
        libro.close()

    encabezado = tuple(str(c).strip().lower() for c in (filas[0] if filas else ()) if c is not None)
    if encabezado[:5] != ENCABEZADO:
        reporte.deja_fuera(prefijo, f"encabezado distinto: {encabezado}")
        return None

    carreras, centros, ciclos = set(), set(), set()
    materias = {}          # clave → nombre
    en_conflicto = set()   # claves con dos nombres distintos: se dejan fuera
    for numero, fila in enumerate(filas[1:], start=2):
        celdas = [("" if c is None else str(c)) for c in (tuple(fila) + (None,) * 5)[:5]]
        limpias = [re.sub(r"\s+", " ", c).strip() for c in celdas]

        if not any(limpias):
            reporte.limpia(prefijo, f"fila {numero}: vacía, se quitó")
            continue
        if tuple(c.lower() for c in limpias) == ENCABEZADO:
            reporte.limpia(prefijo, f"fila {numero}: encabezado repetido, se quitó")
            continue
        if limpias != celdas:
            reporte.limpia(prefijo, f"fila {numero}: espacios de más, se recortaron")

        centro, ciclo, carrera, codigo, nombre = limpias
        if codigo != codigo.upper():
            reporte.limpia(prefijo, f"fila {numero}: clave {codigo!r} pasada a mayúsculas")
            codigo = codigo.upper()

        # La carrera de la fila debe ser la del archivo ("ICOM - INGENIERIA EN COMPUTACION").
        if not carrera.startswith(prefijo + " - "):
            reporte.deja_fuera(prefijo, f"fila {numero}: es de otra carrera ({carrera!r})")
            continue
        if not CLAVE_VALIDA.match(codigo):
            reporte.deja_fuera(prefijo, f"fila {numero}: clave rara {codigo!r} ({nombre})")
            continue
        if not nombre:
            reporte.deja_fuera(prefijo, f"fila {numero}: {codigo} sin nombre")
            continue

        if codigo in en_conflicto:
            reporte.deja_fuera(prefijo, f"fila {numero}: {codigo} otra vez ({nombre!r}); sigue fuera")
            continue
        if codigo in materias:
            if materias[codigo] == nombre:
                reporte.limpia(prefijo, f"fila {numero}: {codigo} repetida, se dejó una")
            else:
                # Dos nombres para la misma clave: no sabemos cuál es el bueno, se dejan fuera los dos.
                reporte.deja_fuera(prefijo, f"fila {numero}: {codigo} con nombres distintos "
                                            f"({materias[codigo]!r} / {nombre!r})")
                del materias[codigo]
                en_conflicto.add(codigo)
            continue

        materias[codigo] = nombre
        carreras.add(carrera)
        centros.add(centro)
        ciclos.add(ciclo)
    if not materias:
        reporte.deja_fuera(prefijo, "sin materias válidas")
        return None
    if len(centros) != 1 or len(ciclos) != 1 or len(carreras) != 1:
        reporte.deja_fuera(prefijo, f"mezcla centros {centros}, ciclos {ciclos} o carreras {carreras}")
        return None

    siglas = centros.pop()
    if siglas not in CENTROS:
        reporte.deja_fuera(prefijo, f"centro {siglas!r} sin código conocido (agrégalo a CENTROS)")
        return None

    nombre_carrera = carreras.pop().split(" - ", 1)[1]
    return prefijo, nombre_carrera, CENTROS[siglas], ciclos.pop(), materias


def a_json(carreras):
    """JSON legible y estable: una materia por renglón para que los diffs sean claros."""
    lineas = ["{", '  "fuente": "Excel Materias_Unicas del equipo (oferta por carrera), convertido con scripts/convertir_carreras.py",', '  "carreras": [']
    for i, c in enumerate(carreras):
        cabecera = {k: c[k] for k in ("clave", "nombre", "centro", "ciclo", "malla")}
        lineas.append("    {")
        for k, v in cabecera.items():
            lineas.append(f"      {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)},")
        lineas.append('      "materias": [')
        for j, m in enumerate(c["materias"]):
            coma = "," if j < len(c["materias"]) - 1 else ""
            lineas.append(f"        {json.dumps(m, ensure_ascii=False)}{coma}")
        lineas.append("      ]")
        lineas.append("    }" + ("," if i < len(carreras) - 1 else ""))
    lineas += ["  ]", "}", ""]
    return "\n".join(lineas)


def main():
    # Antes que nada: la consola de Windows no imprime "ó", "Ñ" ni "→" sin esto (ni en --help).
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("carpeta", type=Path, help="carpeta con los .xlsx")
    parser.add_argument("--solo-revisar", action="store_true", help="imprime el reporte sin escribir el JSON")
    parser.add_argument("--salida", type=Path, default=SALIDA, help=f"dónde escribir el JSON (por defecto {SALIDA.relative_to(RAIZ).as_posix()})")
    args = parser.parse_args()

    archivos = sorted(args.carpeta.glob("*.xlsx"))
    if not archivos:
        sys.exit(f"No hay archivos .xlsx en {args.carpeta}")

    # Carreras con malla clicable: las que tienen su archivo en public/mallas/ (icom.json → ICOM).
    con_malla = {p.stem.upper() for p in CARPETA_MALLAS.glob("*.json")}

    reporte = Reporte()
    carreras = []
    for ruta in archivos:
        leido = leer_excel(ruta, reporte)
        if leido is None:
            continue
        clave, nombre, centro, ciclo, materias = leido
        carreras.append({
            "clave": clave,
            "nombre": nombre,
            "centro": centro,
            "ciclo": ciclo,
            "malla": clave.lower() if clave in con_malla else None,
            "materias": [{"clave": k, "nombre": n} for k, n in sorted(materias.items(), key=lambda x: (x[1], x[0]))],
        })
    carreras.sort(key=lambda c: c["clave"])

    # ---- Reporte ----
    print(f"Excel leídos: {len(archivos)} | carreras en el JSON: {len(carreras)} | "
          f"materias: {sum(len(c['materias']) for c in carreras)}")
    print(f"Con malla clicable: {[c['clave'] for c in carreras if c['malla']]}")
    print(f"Centros: {dict(collections.Counter(c['centro'] for c in carreras))} | "
          f"ciclos: {dict(collections.Counter(c['ciclo'] for c in carreras))}")
    for titulo, datos in (("SE DEJÓ FUERA", reporte.fuera), ("SE LIMPIÓ", reporte.limpiado)):
        print(f"\n{titulo}:" + ("" if datos else " nada"))
        for carrera, cosas in sorted(datos.items()):
            for cosa in cosas:
                print(f"  {carrera}: {cosa}")

    if args.solo_revisar:
        print("\n(--solo-revisar: no se escribió el JSON)")
        return
    args.salida.parent.mkdir(parents=True, exist_ok=True)
    args.salida.write_text(a_json(carreras), encoding="utf-8", newline="\n")
    print(f"\nEscrito: {args.salida}")


if __name__ == "__main__":
    main()
