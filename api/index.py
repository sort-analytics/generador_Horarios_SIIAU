from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator
from typing import Dict, List, Optional, Set, Tuple, Union
import requests
import re
import unicodedata
from datetime import datetime, timezone
from bs4 import BeautifulSoup

app = FastAPI(title="SIIAU Oferta Académica API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

URL_SIIAU = "https://siiauescolar.siiau.udg.mx/wal/sspseca.consulta_oferta"
URL_LISTA_CARRERAS = "https://siiauescolar.siiau.udg.mx/wal/sspseca.lista_carreras"
FALLBACK_CENTROS = [
    {"val": "A", "text": "A - Centro Universitario de Arte, Arquitectura y Diseño (CUAAD)"},
    {"val": "B", "text": "B - Centro Universitario de Ciencias Biológicas y Agropecuarias (CUCBA)"},
    {"val": "C", "text": "C - Centro Universitario de Ciencias Económico Administrativas (CUCEA)"},
    {"val": "D", "text": "D - Centro Universitario de Ciencias Exactas e Ingenierías (CUCEI)"},
    {"val": "E", "text": "E - Centro Universitario de Ciencias de la Salud (CUCS)"},
    {"val": "F", "text": "F - Centro Universitario de Ciencias Sociales y Humanidades (CUCSH)"},
    {"val": "G", "text": "G - Centro Universitario de los Altos (CUALTOS)"},
    {"val": "6", "text": "6 - Centro Universitario de Chapala (CUCHAPALA)"},
    {"val": "H", "text": "H - Centro Universitario de la Ciénega (CUCIÉNEGA)"},
    {"val": "I", "text": "I - Centro Universitario de la Costa (CUCOSTA)"},
    {"val": "J", "text": "J - Centro Universitario de la Costa Sur (CUCSUR)"},
    {"val": "4", "text": "4 - Centro Universitario de Guadalajara (CUGDL)"},
    {"val": "U", "text": "U - Centro Universitario de los Lagos (CULAGOS)"},
    {"val": "N", "text": "N - Centro Universitario del Norte (CUNORTE)"},
    {"val": "K", "text": "K - Centro Universitario del Sur (CUSUR)"},
    {"val": "3", "text": "3 - Centro Universitario de Tlajomulco (CUTLAJOMULCO)"},
    {"val": "5", "text": "5 - Centro Universitario de Tlaquepaque (CUTLAQUEPAQUE)"},
    {"val": "Z", "text": "Z - Centro Universitario de Tonalá (CUTONALÁ)"},
    {"val": "M", "text": "M - Centro Universitario de los Valles (CUVALLES)"},
    {"val": "O", "text": "O - CUCEI, sede Valles"},
    {"val": "P", "text": "P - CUCSUR, sede Valles"},
    {"val": "Q", "text": "Q - CUCEI, sede Norte"},
    {"val": "X", "text": "X - Sistema de Universidad Virtual"},
]
FALLBACK_CICLOS = [{"val": "202620", "text": "202620 - Calendario 26 B"}, {"val": "202710", "text": "202710 - Calendario 27 A"}, {"val": "202680", "text": "202680 - Ciclo de Verano 2026"}, {"val": "202610", "text": "202610 - Calendario 26 A"}, {"val": "202580", "text": "202580 - Ciclo de Verano 2025"}, {"val": "202520", "text": "202520 - Calendario 25 B"}, {"val": "202510", "text": "202510 - Calendario 25 A"}]

def parsear_dias(dias_raw: str) -> List[str]:
    letras = {"L": "Lunes", "M": "Martes", "I": "Miércoles", "X": "Miércoles", "J": "Jueves", "V": "Viernes", "S": "Sábado", "D": "Domingo"}
    encontrados = []
    for token in re.findall(r"[A-ZÁÉÍÓÚÑ]+", (dias_raw or "").upper()):
        dia = letras.get(token) or (letras.get(token[0]) if len(token) == 1 else None)
        if dia and dia not in encontrados:
            encontrados.append(dia)
    return encontrados

DIAS_ALIASES = {"L": "Lunes", "LU": "Lunes", "LUN": "Lunes", "LUNES": "Lunes", "M": "Martes", "MA": "Martes", "MAR": "Martes", "MARTES": "Martes", "I": "Miércoles", "X": "Miércoles", "MI": "Miércoles", "MIE": "Miércoles", "MIERCOLES": "Miércoles", "J": "Jueves", "JU": "Jueves", "JUE": "Jueves", "JUEVES": "Jueves", "V": "Viernes", "VI": "Viernes", "VIE": "Viernes", "VIERNES": "Viernes", "S": "Sábado", "SA": "Sábado", "SAB": "Sábado", "SABADO": "Sábado", "D": "Domingo", "DO": "Domingo", "DOM": "Domingo", "DOMINGO": "Domingo"}

def normalizar_materia(raw: str) -> str:
    clave = (raw or "").strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{2,12}", clave): raise ValueError("La clave debe tener entre 2 y 12 letras o números, sin espacios ni símbolos.")
    return clave

def parsear_hora(valor: str) -> Optional[int]:
    if not valor: return None
    match = re.fullmatch(r"\s*(\d{1,2}):?(\d{2})\s*", str(valor))
    if not match: return None
    hora, minuto = int(match.group(1)), int(match.group(2))
    if hora > 23 or minuto > 59: return None
    return hora * 60 + minuto

def seccion_cumple_disponibilidad(seccion: dict, dias: Optional[Set[str]], inicio: Optional[int], fin: Optional[int]) -> bool:
    for horario in seccion.get("horarios", []):
        dias_clase = set(horario.get("dias") or parsear_dias(horario.get("dias_raw", "")))
        hora_inicio = parsear_hora(horario.get("hora_inicio", ""))
        hora_fin = parsear_hora(horario.get("hora_fin", ""))
        if not dias_clase or hora_inicio is None or hora_fin is None or hora_inicio >= hora_fin: return False
        if dias and dias_clase and not dias_clase.issubset(dias): return False
        if inicio is not None and hora_inicio < inicio: return False
        if fin is not None and hora_fin > fin: return False
    return True

def secciones_se_empalman(a: dict, b: dict) -> bool:
    for ha in a.get("horarios", []):
        dias_a = set(ha.get("dias") or parsear_dias(ha.get("dias_raw", "")))
        ia, fa = parsear_hora(ha.get("hora_inicio", "")), parsear_hora(ha.get("hora_fin", ""))
        if not dias_a or ia is None or fa is None: continue
        for hb in b.get("horarios", []):
            dias_b = set(hb.get("dias") or parsear_dias(hb.get("dias_raw", "")))
            ib, fb = parsear_hora(hb.get("hora_inicio", "")), parsear_hora(hb.get("hora_fin", ""))
            if dias_a.intersection(dias_b) and ib is not None and fb is not None and ia < fb and ib < fa: return True
    return False

def puntuar_horario(secciones: List[dict], profesores_deseados: Set[str]) -> dict:
    por_dia: Dict[str, List[Tuple[int, int]]] = {}
    profesores = {p.casefold() for sec in secciones for p in sec.get("profesores", [])}
    for sec in secciones:
        for h in sec.get("horarios", []):
            inicio, fin = parsear_hora(h.get("hora_inicio", "")), parsear_hora(h.get("hora_fin", ""))
            if inicio is None or fin is None: continue
            for dia in h.get("dias") or parsear_dias(h.get("dias_raw", "")): por_dia.setdefault(dia, []).append((inicio, fin))
    huecos, amplitud = 0, 0
    for tramos in por_dia.values():
        tramos.sort()
        amplitud += tramos[-1][1] - tramos[0][0]
        fin_anterior = tramos[0][1]
        for inicio, fin in tramos[1:]:
            if inicio > fin_anterior: huecos += inicio - fin_anterior
            fin_anterior = max(fin_anterior, fin)
    coincidencias = sum(1 for prof in profesores_deseados if any(prof in p for p in profesores))
    lugares = sum(1 for sec in secciones if sec.get("disponibles", 0) > 0)
    cupos_disponibles = sum(max(0, sec.get("disponibles", 0)) for sec in secciones)
    # Un desempate pequeño favorece horarios con más lugares reportados sin dominar los demás criterios.
    score = huecos + amplitud * 0.05 + len(por_dia) * 25 - coincidencias * 120 - lugares * 5 - min(cupos_disponibles, 100) * 0.1
    return {"puntuacion": round(score, 2), "minutos_libres": huecos, "dias_con_clase": len(por_dia), "minutos_de_jornada": amplitud, "profesores_deseados_encontrados": coincidencias, "cupos_disponibles": cupos_disponibles}

def extraer_oferta_siiau(ciclo: str, centro: str, materia: Optional[str] = None,
                         carrera: Optional[str] = None, nombre_carrera: Optional[str] = None):
    payload = {'ciclop': ciclo, 'cup': centro, 'ordenp': '0', 'mostrarp': '1000'}
    if materia:
        payload['crsep'] = materia.upper()
    if carrera and nombre_carrera:
        payload['majrp'] = carrera.upper()
        payload['majrdescp'] = nombre_carrera.upper()
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Content-Type': 'application/x-www-form-urlencoded'}
    try:
        response = requests.post(URL_SIIAU, data=payload, headers=headers, timeout=10)
        response.encoding = 'latin-1'
    except Exception as e: raise HTTPException(status_code=503, detail=f"Error conectando con SIIAU: {str(e)}")
    soup = BeautifulSoup(response.text, 'html.parser')
    tabla = soup.find('table', {'border': '1'})
    if not tabla: return []
    filas = tabla.find_all('tr')
    secciones = []
    for fila in filas:
        celdas = fila.find_all('td', recursive=False)
        if len(celdas) < 9: continue
        nrc = celdas[0].get_text(strip=True)
        if not nrc.isdigit(): continue
        clave = celdas[1].get_text(strip=True)
        nombre_materia = celdas[2].get_text(strip=True)
        seccion = celdas[3].get_text(strip=True)
        try:
            creditos = int(celdas[4].get_text(strip=True))
            cupo = int(celdas[5].get_text(strip=True))
            disponibles = int(celdas[6].get_text(strip=True))
        except ValueError: creditos, cupo, disponibles = 0, 0, 0
        horarios = []
        tabla_horarios = celdas[7].find('table')
        if tabla_horarios:
            for h_fila in tabla_horarios.find_all('tr'):
                h_cols = h_fila.find_all('td')
                if len(h_cols) >= 6:
                    hora_split = h_cols[1].get_text(strip=True).split('-')
                    horarios.append({"sesion": h_cols[0].get_text(strip=True), "hora_inicio": hora_split[0] if len(hora_split) > 0 else "", "hora_fin": hora_split[1] if len(hora_split) > 1 else "", "dias": parsear_dias(h_cols[2].get_text(strip=True)), "dias_raw": h_cols[2].get_text(strip=True), "edificio": h_cols[3].get_text(strip=True), "aula": h_cols[4].get_text(strip=True), "periodo": h_cols[5].get_text(strip=True)})
        profesores = []
        tabla_profesores = celdas[8].find('table')
        if tabla_profesores:
            for p_fila in tabla_profesores.find_all('tr'):
                p_cols = p_fila.find_all('td')
                if len(p_cols) >= 2:
                    nombre_prof = p_cols[1].get_text(strip=True)
                    if nombre_prof and nombre_prof not in profesores: profesores.append(nombre_prof)
        status = "disponible" if disponibles > 0 else "lleno"
        secciones.append({"nrc": nrc, "clave": clave, "materia": nombre_materia, "seccion": seccion, "creditos": creditos, "cupo": cupo, "disponibles": disponibles, "status": status, "tipo": "seccion", "profesores": profesores, "horarios": horarios})
    return secciones

@app.get("/api/opciones")
@app.get("/opciones")
def obtener_opciones(): return {"ciclos": FALLBACK_CICLOS, "centros": FALLBACK_CENTROS}


def cargar_carreras_siiau(centro: str) -> List[dict]:
    """Lee las claves y descripciones de carreras del catálogo oficial SIIAU."""
    if centro not in {str(item["val"]) for item in FALLBACK_CENTROS}:
        raise HTTPException(status_code=422, detail="Centro universitario no reconocido.")
    try:
        response = requests.get(URL_LISTA_CARRERAS, params={"cup": centro}, timeout=15)
        response.raise_for_status()
        response.encoding = "latin-1"
    except requests.RequestException as exc:
        raise HTTPException(status_code=503, detail=f"No se pudo consultar el catálogo de carreras SIIAU: {exc}")

    soup = BeautifulSoup(response.text, "html.parser")
    carreras, claves_vistas = [], set()
    for enlace in soup.find_all("a", href=True):
        match = re.search(r"asigna\(\s*'([^']+)'\s*,\s*'([^']*)'\s*\)", enlace["href"])
        if not match:
            continue
        clave = enlace.get_text(strip=True).upper() or match.group(1).upper()
        fila = enlace.find_parent("tr")
        celdas = fila.find_all("td", recursive=False) if fila else []
        nombre = celdas[1].get_text(" ", strip=True) if len(celdas) > 1 else match.group(2).strip()
        if clave and nombre and clave not in claves_vistas:
            carreras.append({"clave": clave, "nombre": nombre})
            claves_vistas.add(clave)
    return carreras


@app.get("/api/carreras")
@app.get("/carreras")
def obtener_carreras(centro: str = Query(...)):
    carreras = cargar_carreras_siiau(centro)
    return {"centro": centro, "total_carreras": len(carreras), "carreras": carreras}


@app.get("/api/carreras/materias")
@app.get("/carreras/materias")
def obtener_materias_carrera(
    centro: str = Query(...),
    ciclo: str = Query(...),
    carrera: str = Query(...),
    nombre_carrera: str = Query(...),
):
    if centro not in {str(item["val"]) for item in FALLBACK_CENTROS}:
        raise HTTPException(status_code=422, detail="Centro universitario no reconocido.")
    if not re.fullmatch(r"[A-Z0-9]{2,10}", carrera.upper()):
        raise HTTPException(status_code=422, detail="Clave de carrera inválida.")
    if not nombre_carrera.strip() or len(nombre_carrera) > 80:
        raise HTTPException(status_code=422, detail="Descripción de carrera inválida.")

    secciones = extraer_oferta_siiau(
        ciclo, centro, carrera=carrera, nombre_carrera=nombre_carrera
    )
    materias = {}
    for seccion in secciones:
        clave = seccion["clave"]
        if clave not in materias:
            materias[clave] = {
                "clave": clave,
                "nombre": seccion["materia"],
                "secciones": 0,
                "secciones_disponibles": 0,
                "cupos_disponibles": 0,
            }
        materias[clave]["secciones"] += 1
        disponibles = max(0, seccion.get("disponibles", 0))
        if disponibles > 0:
            materias[clave]["secciones_disponibles"] += 1
            materias[clave]["cupos_disponibles"] += disponibles
    return {
        "centro": centro,
        "ciclo": ciclo,
        "carrera": carrera.upper(),
        "nombre_carrera": nombre_carrera,
        "total_materias": len(materias),
        "materias": list(materias.values()),
    }

@app.get("/")
@app.get("/api")
@app.get("/api/oferta")
@app.get("/oferta")
def obtener_oferta(materia: Optional[str] = Query(None), ciclo: str = Query("202620"), centro: str = Query("D")):
    if not materia: return {"status": "ok", "message": "SIIAU API activa"}
    lista_materias = []
    for item in re.split(r'[\n,;\s]+', materia):
        clean = item.strip().upper()
        if clean and clean not in lista_materias: lista_materias.append(clean)
    if len(lista_materias) == 1:
        m_code = lista_materias[0]
        secciones = extraer_oferta_siiau(ciclo, centro, m_code)
        return {"ciclo": ciclo, "centro": centro, "materia_buscada": m_code, "total_secciones": len(secciones), "secciones": secciones}
    resultados = {}
    total_secciones_global = 0
    for m_code in lista_materias:
        sec = extraer_oferta_siiau(ciclo, centro, m_code)
        resultados[m_code] = sec
        total_secciones_global += len(sec)
    return {"ciclo": ciclo, "centro": centro, "total_materias": len(resultados), "total_secciones_global": total_secciones_global, "resultados": resultados}

class BatchQuery(BaseModel):
    materias: Union[List[str], str]
    ciclo: Optional[str] = "202620"
    centro: Optional[str] = "D"

@app.post("/")
@app.post("/api")
@app.post("/api/oferta/batch")
@app.post("/oferta/batch")
def obtener_oferta_batch(query: BatchQuery):
    materias_limpias, validacion = [], {}
    input_items = [query.materias] if isinstance(query.materias, str) else query.materias
    for raw_item in input_items:
        for clean_m in re.split(r'[\n,;\s]+', raw_item):
            if not clean_m.strip(): continue
            try:
                clean = normalizar_materia(clean_m)
                if clean not in materias_limpias:
                    materias_limpias.append(clean)
                    validacion[clean] = {"valida": True, "estado": "pendiente"}
            except ValueError as exc: validacion[clean_m.strip()] = {"valida": False, "estado": "clave_invalida", "mensaje": str(exc)}
    if len(materias_limpias) > 20: raise HTTPException(status_code=422, detail="Se permite consultar un máximo de 20 materias por solicitud.")
    resultados, total_secciones_global = {}, 0
    for m in materias_limpias:
        sec = extraer_oferta_siiau(query.ciclo, query.centro, m)
        resultados[m] = sec
        total_secciones_global += len(sec)
        validacion[m] = {"valida": True, "estado": "con_oferta" if sec else "sin_oferta", "total_secciones": len(sec)}
    return {"ciclo": query.ciclo, "centro": query.centro, "total_materias": len(resultados), "total_secciones_global": total_secciones_global, "resultados": resultados, "validacion": validacion}

class GenerarHorariosRequest(BatchQuery):
    dias_disponibles: Optional[List[str]] = None
    hora_inicio: Optional[str] = None
    hora_fin: Optional[str] = None
    profesores_deseados: List[str] = Field(default_factory=list)
    profesores_excluidos: List[str] = Field(default_factory=list)
    solo_cupos_disponibles: bool = True
    max_resultados: int = 20

    @field_validator('dias_disponibles', mode='before')
    @classmethod
    def parse_dias(cls, v):
        if isinstance(v, str): return [d.strip() for d in re.split(r'[,;\s]+', v) if d.strip()]
        return v

    @field_validator('profesores_deseados', 'profesores_excluidos', mode='before')
    @classmethod
    def parse_profesores(cls, v):
        if isinstance(v, str): return [p.strip() for p in re.split(r'[,;]+', v) if p.strip()]
        return v

class ProfesoresQuery(BaseModel):
    materias: Union[List[str], str]
    ciclo: Optional[str] = "202620"
    centro: Optional[str] = "D"

def normalizar_dias(dias: Optional[List[str]]) -> Optional[Set[str]]:
    if not dias: return None
    normalizados = set()
    for valor in dias:
        texto = unicodedata.normalize("NFD", valor.upper())
        sin_acentos = "".join(char for char in texto if unicodedata.category(char) != "Mn")
        clave = re.sub(r"[^A-ZÑ]", "", sin_acentos)
        dia = DIAS_ALIASES.get(clave)
        if not dia: raise HTTPException(status_code=422, detail=f"Día no reconocido: {valor}")
        normalizados.add(dia)
    return normalizados

def generar_combinaciones(materias: List[str], resultados: dict, dias: Optional[Set[str]], inicio: Optional[int], fin: Optional[int], excluidos: Set[str], deseados: Set[str], limite: int, solo_cupos_disponibles: bool = True) -> Tuple[List[dict], int, bool]:
    opciones = []
    for materia in materias:
        candidatas = []
        for sec in resultados.get(materia, []):
            if solo_cupos_disponibles and sec.get("disponibles", 0) <= 0: continue
            profes = [p.casefold() for p in sec.get("profesores", [])]
            if any(excluido in p for excluido in excluidos for p in profes): continue
            if seccion_cumple_disponibilidad(sec, dias, inicio, fin): candidatas.append(sec)
        if not candidatas: return [], 0, False
        opciones.append(candidatas)
    combinaciones, evaluadas, visitadas = [], 0, 0
    max_evaluadas, max_visitadas = 100000, 1000000
    def explorar(indice: int, elegidas: List[dict]):
        nonlocal evaluadas, visitadas
        if evaluadas >= max_evaluadas or visitadas >= max_visitadas: return
        visitadas += 1
        if indice == len(opciones):
            evaluadas += 1
            combinaciones.append({"secciones": list(elegidas), **puntuar_horario(elegidas, deseados)})
            return
        for seccion in opciones[indice]:
            if any(secciones_se_empalman(seccion, existente) for existente in elegidas): continue
            elegidas.append(seccion)
            explorar(indice + 1, elegidas)
            elegidas.pop()
            if evaluadas >= max_evaluadas or visitadas >= max_visitadas: break
    explorar(0, [])
    combinaciones.sort(key=lambda h: (h["puntuacion"], h["minutos_libres"], h["dias_con_clase"]))
    limitada = evaluadas >= max_evaluadas or visitadas >= max_visitadas
    return combinaciones[:limite], evaluadas, limitada

@app.post("/api/materias/validar")
@app.post("/materias/validar")
def validar_materias(query: BatchQuery):
    items = [query.materias] if isinstance(query.materias, str) else query.materias
    validacion, claves = {}, []
    for raw in items:
        for item in re.split(r"[\n,;\s]+", raw):
            if not item: continue
            try:
                clave = normalizar_materia(item)
                if clave not in claves: claves.append(clave)
            except ValueError as exc: validacion[item] = {"valida": False, "estado": "clave_invalida", "mensaje": str(exc)}
    if len(claves) > 20: raise HTTPException(status_code=422, detail="Se permite validar un máximo de 20 materias por solicitud.")
    for clave in claves:
        secciones = extraer_oferta_siiau(query.ciclo, query.centro, clave)
        validacion[clave] = {"valida": True, "estado": "con_oferta" if secciones else "sin_oferta", "total_secciones": len(secciones)}
    return {"ciclo": query.ciclo, "centro": query.centro, "validacion": validacion}

@app.post("/api/horarios/generar")
@app.post("/horarios/generar")
def generar_horarios(query: GenerarHorariosRequest):
    items = [query.materias] if isinstance(query.materias, str) else query.materias
    materias, validacion = [], {}
    for raw in items:
        for item in re.split(r"[\n,;\s]+", raw):
            if not item: continue
            try:
                clave = normalizar_materia(item)
                if clave not in materias:
                    materias.append(clave)
                    validacion[clave] = {"valida": True, "estado": "pendiente"}
            except ValueError as exc: validacion[item] = {"valida": False, "estado": "clave_invalida", "mensaje": str(exc)}
    if not materias: raise HTTPException(status_code=422, detail="Ingresa al menos una clave de materia válida.")
    if any(not item["valida"] for item in validacion.values()): return {"ciclo": query.ciclo, "centro": query.centro, "materias": materias, "validacion": validacion, "total_combinaciones_evaluadas": 0, "busqueda_limitada": False, "total_horarios": 0, "horarios": [], "mensaje": "Corrige las claves inválidas antes de generar horarios."}
    if len(materias) > 10: raise HTTPException(status_code=422, detail="El generador permite un máximo de 10 materias por solicitud.")
    if query.max_resultados < 1 or query.max_resultados > 50: raise HTTPException(status_code=422, detail="max_resultados debe estar entre 1 y 50.")
    dias = normalizar_dias(query.dias_disponibles)
    inicio = parsear_hora(query.hora_inicio) if query.hora_inicio else None
    fin = parsear_hora(query.hora_fin) if query.hora_fin else None
    if query.hora_inicio and inicio is None or query.hora_fin and fin is None: raise HTTPException(status_code=422, detail="Usa horas válidas en formato HH:MM, por ejemplo 08:00.")
    if inicio is not None and fin is not None and inicio >= fin: raise HTTPException(status_code=422, detail="hora_inicio debe ser anterior a hora_fin.")
    resultados = {m: extraer_oferta_siiau(query.ciclo, query.centro, m) for m in materias}
    for materia, secciones in resultados.items():
        secciones_disponibles = [sec for sec in secciones if sec.get("disponibles", 0) > 0]
        validacion[materia] = {
            "valida": True,
            "estado": "sin_oferta" if not secciones else (
                "sin_cupo" if query.solo_cupos_disponibles and not secciones_disponibles else "con_oferta"
            ),
            "total_secciones": len(secciones),
            "secciones_disponibles": len(secciones_disponibles),
            "cupos_disponibles": sum(max(0, sec.get("disponibles", 0)) for sec in secciones),
        }
    profesores_excluidos = {p.strip().casefold() for p in query.profesores_excluidos if p.strip()}
    profesores_deseados = {p.strip().casefold() for p in query.profesores_deseados if p.strip()}
    horarios, evaluadas, limitada = generar_combinaciones(
        materias, resultados, dias, inicio, fin, profesores_excluidos,
        profesores_deseados, query.max_resultados, query.solo_cupos_disponibles
    )
    for numero, horario in enumerate(horarios, 1): horario["numero"] = numero
    mensaje = None
    if not horarios:
        if query.solo_cupos_disponibles and any(item["estado"] == "sin_cupo" for item in validacion.values()):
            mensaje = "SIIAU reporta secciones, pero al menos una materia no tiene cupos disponibles. Actualiza la oferta o desactiva el filtro de cupos para ver también secciones llenas."
        else:
            mensaje = "No se encontró una combinación sin empalmes que cumpla los filtros."
    return {
        "ciclo": query.ciclo,
        "centro": query.centro,
        "materias": materias,
        "validacion": validacion,
        "solo_cupos_disponibles": query.solo_cupos_disponibles,
        "cupos_consultados_en_siiau": True,
        "consultado_en": datetime.now(timezone.utc).isoformat(),
        "total_combinaciones_evaluadas": evaluadas,
        "busqueda_limitada": limitada,
        "total_horarios": len(horarios),
        "horarios": horarios,
        "mensaje": mensaje,
    }

@app.post("/api/profesores")
@app.post("/profesores")
def obtener_profesores(query: ProfesoresQuery):
    items = [query.materias] if isinstance(query.materias, str) else query.materias
    materias = []
    for raw in items:
        for item in re.split(r"[\n,;\s]+", raw):
            if item.strip():
                try: materias.append(normalizar_materia(item))
                except ValueError: pass
    profesores_set = set()
    for materia in materias:
        secciones = extraer_oferta_siiau(query.ciclo, query.centro, materia)
        for sec in secciones:
            for prof in sec.get("profesores", []): profesores_set.add(prof)
    return {"profesores": sorted(list(profesores_set))}

@app.get("/api/index.py")
async def vercel_get_dispatch(request: Request):
    path = request.query_params.get("path", "").strip("/")
    if path == "opciones": return obtener_opciones()
    params = request.query_params
    if path == "carreras":
        return obtener_carreras(centro=params.get("centro", "D"))
    if path == "carreras/materias":
        return obtener_materias_carrera(
            centro=params.get("centro", "D"),
            ciclo=params.get("ciclo", "202620"),
            carrera=params.get("carrera", ""),
            nombre_carrera=params.get("nombre_carrera", ""),
        )
    return obtener_oferta(materia=params.get("materia"), ciclo=params.get("ciclo", "202620"), centro=params.get("centro", "D"))

@app.post("/api/index.py")
async def vercel_post_dispatch(request: Request):
    path = request.query_params.get("path", "").strip("/")
    body = await request.json()
    if path == "materias/validar": return validar_materias(BatchQuery.parse_obj(body))
    if path == "horarios/generar": return generar_horarios(GenerarHorariosRequest.parse_obj(body))
    if path == "profesores": return obtener_profesores(ProfesoresQuery.parse_obj(body))
    return obtener_oferta_batch(BatchQuery.parse_obj(body))
