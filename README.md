# Ryder La Dehesa

Marcador en directo para una Ryder entre amigos en La Dehesa (Villanueva de la Cañada). Es una web que se añade a la pantalla de inicio del móvil.

- **Marcador:** puntos de rojos y azules, y cómo va cada partido.
- **Apuntar:** cada jugador toca su partido y pone los golpes. La app aplica el hándicap y calcula el resultado.
- **Crear y compartir:** cada Ryder tiene nombre y un código de cinco caracteres. Se entra con el enlace o escribiendo el código.
- **Administrador:** con el PIN de seis cifras de esa Ryder se crean los partidos, los hándicaps y los golpes que se dan.

## Cómo está hecha

HTML, CSS y JavaScript, sin compilar. GitHub Pages sirve los archivos y Supabase guarda los datos.

| Archivo | Qué hace |
|---|---|
| `golf.js` | Tarjeta del campo y reglas |
| `app.js` | Pantallas |
| `api.js` | Guardado, envío y modo sin cobertura |
| `config.js` | Dirección y clave pública de Supabase |
| `supabase/schema.sql` | Tablas y funciones |

Con `config.js` vacío funciona en modo prueba y guarda solo en ese móvil.
