# Generador de Horarios SIIAU 🎓

Aplicación web para generar horarios óptimos en el CUCEI (UDG) sin empalmes, basada en las preferencias del estudiante.

##  Arquitectura del Backend (T01)

El backend está desarrollado en **Python con FastAPI** (`api/index.py`). Se encarga de procesar la información y se divide en los siguientes módulos:

1. **Scraping (`extraer_oferta_siiau`)**: Se conecta a la página de SIIAU para extraer materias, NRC, profesores, horarios y cupos disponibles.
2. **Estandarización de datos (T05)**: Clasifica las secciones en `status: "disponible"` o `"lleno"` y agrega el campo `tipo: "seccion"` para unificar el JSON que consume el frontend.
3. **Validación de Filtros (T09)**: Utiliza validadores de Pydantic (`field_validator`) para limpiar y asegurar que los días, horas y profesores lleguen en el formato correcto antes de procesarlos.
4. **Algoritmo Generador (`generar_combinaciones`)**: Realiza una búsqueda combinatoria (backtracking) para armar horarios sin empalmes, aplicando filtros de disponibilidad.
5. **Clasificación (`puntuar_horario`)**: Calcula la calidad del horario penalizando tiempos muertos (huecos) y premiando a los profesores deseados.

## 🔌 Endpoints principales
- `GET /api/oferta`: Consulta las secciones de una materia.
- `POST /api/materias/validar`: Revisa si las claves existen en la oferta.
- `POST /api/horarios/generar`: Genera los horarios finales sin empalmes.

## 🖥️ Frontend

Página de un solo archivo (`public/index.html`, Tailwind por CDN) con el código nuevo en archivos aparte: `public/js/` (ciclo, centro, preferencias, malla, aviso y parches), `public/css/tema.css` (diseño), `public/mallas/` (mallas por carrera) y `public/img/parches/` (decoración).

### Cómo elegir materias

- **Toca una materia en la malla** para agregarla o quitarla. Las elegidas se ven en azul marino y aparecen en "2. Tu selección".
- **Toca el encabezado de un semestre** (SEM I…IX) para agregar todas sus materias. Si ya estaban todas, las quita. Se pinta mostaza cuando el semestre está completo.
- Las materias de los **módulos** se eligen en la tarjeta de módulos. Las que aún no tienen clave confirmada aparecen como "sin clave".
- Para una materia que no está en la malla (otra carrera, otro centro), abre **"Agrégala por clave"**.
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

### Cómo agregar una carrera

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

3. **Habilítala en `public/index.html`**: en `<select id="carrera">`, la opción con `value` = clave en mayúsculas, sin `disabled`. `js/malla.js` carga `mallas/<value en minúsculas>.json` y no hay que cambiar más código.
