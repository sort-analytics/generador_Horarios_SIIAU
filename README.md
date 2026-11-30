# Generador de Horarios SIIAU 🎓

Aplicación web para generar horarios óptimos en el CUCEI (UDG) sin empalmes, basada en las preferencias del estudiante.

##  Arquitectura del Backend (T01)

El backend está desarrollado en **Python con FastAPI** (`api/index.py`). Se encarga de procesar la información y se divide en los siguientes módulos:

1. **Consulta a SIIAU (`extraer_oferta_siiau`)**: Se conecta a la página de SIIAU para extraer materias, NRC, profesores, horarios y cupos disponibles. La disponibilidad se vuelve a consultar al generar cada propuesta.
2. **Estandarización de datos (T05)**: Clasifica las secciones en `status: "disponible"` o `"lleno"` y agrega el campo `tipo: "seccion"` para unificar el JSON que consume el frontend.
3. **Validación de Filtros (T09)**: Utiliza validadores de Pydantic (`field_validator`) para limpiar y asegurar que los días, horas y profesores lleguen en el formato correcto antes de procesarlos.
4. **Algoritmo Generador (`generar_combinaciones`)**: Realiza una búsqueda combinatoria (backtracking) para armar horarios sin empalmes, aplicando filtros de disponibilidad y, por defecto, excluyendo secciones llenas.
5. **Clasificación (`puntuar_horario`)**: Calcula la calidad del horario penalizando tiempos muertos (huecos) y premiando a los profesores deseados.

## 🔌 Endpoints principales
- `GET /api/oferta`: Consulta las secciones de una materia.
- `GET /api/carreras?centro=D`: Lee las carreras registradas en el catálogo SIIAU del centro.
- `GET /api/carreras/materias`: Consulta las materias ofertadas para una carrera y ciclo, con conteo de grupos y cupos.
- `POST /api/materias/validar`: Revisa si las claves existen en la oferta.
- `POST /api/horarios/generar`: Genera los horarios finales sin empalmes.

## 🖥️ Frontend

Página de un solo archivo (`public/index.html`, Tailwind por CDN) con el código nuevo en archivos aparte: `public/js/` (ciclo, centro, preferencias, malla, carreras, búsqueda, aviso y parches), `public/css/tema.css` (diseño), `public/mallas/` (mallas clicables), `public/carreras/` (carreras y materias de la oferta), `public/img/parches/` (decoración) y `scripts/` (convierte los Excel de carreras).

### Cómo elegir materias

- **Toca una materia en la malla** para agregarla o quitarla. Las elegidas se ven en azul marino y aparecen en "2. Tu selección".
- **Toca el encabezado de un semestre** (SEM I…IX) para agregar todas sus materias. Si ya estaban todas, las quita. Se pinta mostaza cuando el semestre está completo.
- Las materias de los **módulos** se eligen en la tarjeta de módulos. Las que aún no tienen clave confirmada aparecen como "sin clave".
- **Si tu carrera no tiene malla** (todas menos ICOM en CUCEI), aparece **"1. Busca tus materias"** con la oferta actual de SIIAU para el centro y ciclo seleccionados: escribe parte del nombre o la clave (sin importar acentos ni mayúsculas; varias palabras en cualquier orden, como "calc dif") y toca la materia. Se muestran los grupos y cupos agregados por materia; el botón de actualizar vuelve a consultar SIIAU.
- Al generar, SIIAU se consulta de nuevo por cada materia. Por defecto, los horarios solo usan secciones con cupos positivos, y el calendario muestra los cupos restantes y el total registrado. Se puede desactivar el filtro para incluir secciones llenas.
- Para una materia que no aparece (otro centro, otra carrera), abre **"¿No la encuentras? Agrégala por clave"**.
- El generador acepta **máximo 10 materias**. El contador ("x de 10") avisa si te pasas.

### Ciclo automático

El ciclo se elige solo por la fecha (`public/js/ciclo.js`):

| Fecha | Ciclo |
|---|---|
| enero–mayo | `AAAA10` |
| junio–octubre | `AAAA20` |
| noviembre–diciembre | `(AAAA+1)10` (ya se inscribe el siguiente) |

Se puede cambiar en **"Opciones avanzadas"**, junto con el centro (CUCEI por defecto). El verano (`AAAA80`) solo se elige a mano.

**Aviso de ciclo sin horarios:** a veces SIIAU publica las secciones de un ciclo antes que sus días y horas. Por ejemplo, 202710 en noviembre de 2026. Sin horas no hay empalmes, así que todo saldría "compatible" con el calendario vacío. En ese caso la página muestra un aviso con un botón ("Usar 202620") que cambia al ciclo anterior y vuelve a generar.

### Probar en local

Los `fetch` usan rutas relativas (`/api/...`), así que la página y la API deben salir del mismo origen. Crea `servidor_local.py` en la raíz del repo. Es un archivo local, no se sube:

```python
from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from api.index import app as api_app

PUBLIC = Path(__file__).parent / "public"
local = FastAPI()

@local.get("/", include_in_schema=False)
def pagina():
    return FileResponse(PUBLIC / "index.html")

local.mount("/api", api_app)                 # /api/profesores → /profesores de api/index.py
local.mount("/", StaticFiles(directory=PUBLIC, html=True), name="public")
```

```bash
pip install -r requirements.txt uvicorn
python -m uvicorn servidor_local:local --reload
```

Abre http://127.0.0.1:8000 y recarga con **Ctrl+Shift+R** después de cada cambio: `StaticFiles` no manda `cache-control` y el navegador puede usar JS viejo. Si el ciclo automático todavía no tiene horarios, usa el anterior (por ejemplo, 202620) para ver calendarios con clases.

### Malla local de CUCEI (Excel → JSON)

El catálogo de carreras para todos los centros se consulta en SIIAU. `public/carreras/cucei.json` se conserva para la malla local ICOM y como respaldo si falla SIIAU en CUCEI. Las materias de las carreras sin malla salen de la oferta pública del ciclo seleccionado; no representan el plan curricular completo. Ese JSON de respaldo se genera con `scripts/convertir_carreras.py` a partir de los Excel del equipo: un archivo por carrera con la hoja `Materias_Unicas` y las columnas `centro, ciclo, carrera, codigo, nombre`. **Los Excel no se suben al repo.**

```bash
pip install -r scripts/requirements.txt   # solo openpyxl; aparte del requirements.txt de la API
python scripts/convertir_carreras.py "ruta/a/carreras-xlsx" --solo-revisar   # solo muestra el reporte
python scripts/convertir_carreras.py "ruta/a/carreras-xlsx"                  # escribe public/carreras/cucei.json
```

- **Lee el reporte antes de hacer commit.**
  - En "SE LIMPIÓ" van las correcciones obvias: filas vacías, encabezados repetidos, espacios, claves en minúsculas y duplicados idénticos.
  - En "SE DEJÓ FUERA" va lo dudoso: claves con forma rara, materias sin nombre, filas de otra carrera, una clave con dos nombres, centros desconocidos y archivos vacíos.
  - El script no inventa nada: si algo queda fuera, se corrige en el Excel y se vuelve a correr.
- **Centro desconocido:** agrega sus siglas y su código (el del selector de centro) al diccionario `CENTROS` del script.
- **Revisa el `git diff`.** El JSON sale idéntico si los Excel no cambian (va ordenado y sin fecha), así que el diff solo muestra carreras o materias que de verdad cambiaron.
- **No edites el JSON a mano:** se pierde la próxima vez que se corra el script. Los nombres van tal cual SIIAU (mayúsculas, sin acentos, a veces cortados).
- El JSON de CUCEI contiene datos de referencia y no actualiza las carreras/cursos de SIIAU.

### Cómo agregar la malla de una carrera

Todas las carreras del JSON ya aparecen en el selector con búsqueda. Para darle a una **malla clicable** como la de ICOM:

1. **Crea `public/mallas/<clave en minúsculas>.json`** (por ejemplo, `info.json`) con este formato:

   ```json
   {
     "carrera": "INFO",
     "nombre": "Ingeniería Informática",
     "centro": "D",
     "plan": "2021",
     "fuente": "De dónde salió cada dato",
     "creditos_totales": 400,
     "areas":    { "algoritmos": "Algoritmos de Computación" },
     "perfiles": { "inicial": "Competencias perfil inicial" },
     "materias": [
       { "clave": "I5288", "nombre": "Fundamentos de Programación", "semestre": 1,
         "horas": 80, "creditos": 8, "area": "algoritmos", "perfil": "inicial" }
     ],
     "modulos": {
       "nota": "Cuántos módulos se cursan y cuándo",
       "opciones": [
         { "numero": 1, "nombre": "Nombre del módulo", "materias": [
           { "clave": null, "nombre": "Materia sin clave confirmada", "horas": 80, "creditos": 8 }
         ] }
       ]
     },
     "actividades": [
       { "clave": null, "nombre": "Formación Integral", "creditos": 4, "semestre": 5 }
     ]
   }
   ```

   - Obligatorios: `nombre`, `areas`, `perfiles` y `materias`. Opcionales: `modulos` y `actividades`.
   - `creditos_totales` es el total del plan impreso en la malla; sirve para verificar la captura.
   - `area` y `perfil` pueden ser `null`: sin franja de color y fondo gris "sin perfil".
   - Con `"clave": null` la materia se muestra pero no se puede tocar. Las actividades nunca son botones.
   - `css/tema.css` tiene colores para los perfiles `inicial`, `intermedio`, `egreso` y `laboratorio`, y para las áreas `diseno_software`, `algoritmos`, `arquitectura` y `redes`. Un perfil o área nuevo necesita su regla `.perfil-<clave>` o `.area-<clave>`.

2. **Llena los datos desde estas fuentes:**
   - **Semestre, área y perfil:** la malla curricular del centro (impresa o en la página de la carrera).
   - **Claves, nombres y créditos:** el catálogo de cursos de SIIAU (necesita sesión) o la guía de carreras de la UdeG. Usa el nombre tal cual el catálogo, con acentos y mayúsculas normales. **Si una materia no coincide claramente, déjala con `"clave": null`: no adivines.**
   - **Confirmación:** la oferta de SIIAU (consulta pública). Cada clave debería tener secciones en algún ciclo reciente.
   - Revisa que materias + módulos que se cursan + actividades sumen `creditos_totales`.

3. **Vuelve a correr `scripts/convertir_carreras.py`.** El script ve `public/mallas/<clave>.json`, le pone `"malla"` a esa carrera en `cucei.json` y el selector la pasa al grupo "Con malla curricular". No hay que tocar `index.html`: `js/malla.js` carga `mallas/<malla>.json` al elegirla.
