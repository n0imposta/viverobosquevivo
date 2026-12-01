# Vivero Bosque Vivo — sitio web + panel de administración

Sitio estático (HTML, CSS y JavaScript sin compilación) listo para Vercel, con:

- **Inicio** (`/`): portada con el ciprés de la cordillera como especie insignia.
- **Catálogo** (`/catalogo`): 35 especies nativas de Cochamó con buscador y filtros.
- **Ficha de especie** (`/especie/<slug>`): cuidados, propiedades y usos tradicionales.
- **Ficha de ejemplar** (`/arbol/BV-0001`): la página que abre el **código QR** de cada planta.
- **Panel de administración** (`/admin`): editar especies, subir fotos, registrar ejemplares, generar e imprimir etiquetas QR.

Sin Supabase configurado, el sitio público funciona igual con el catálogo de `data/plantas.json`. El panel y las fichas por código QR necesitan Supabase.

---

## 1. Subir a Vercel (5 minutos)

**Opción A: desde GitHub (recomendada)**
1. Crea un repositorio nuevo en GitHub y sube **todo el contenido de esta carpeta** (con `index.html` en la raíz).
2. En [vercel.com](https://vercel.com) → **Add New… → Project** → importa el repositorio.
3. Framework Preset: **Other**. No hace falta comando de build ni carpeta de salida.
4. **Deploy**.

**Opción B: con la terminal**
```bash
npm i -g vercel
cd bosquevivo
vercel --prod
```

## 2. Crear la base de datos (Supabase, plan gratuito)

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. **SQL Editor → New query** → pega y ejecuta `supabase/schema.sql`.
3. En otra consulta, pega y ejecuta `supabase/seed.sql` (carga las 35 especies).
4. **Authentication → Providers → Email**: deja activado el correo. En **Authentication → Sign In / Providers**, **desactiva “Allow new users to sign up”** para que nadie más pueda crear cuentas.
5. **Authentication → Users → Add user**: crea tu usuario con correo y una contraseña larga.
6. En el SQL Editor, conviértelo en administrador (cambia el correo):
   ```sql
   insert into public.admins (user_id, email)
   select id, email from auth.users where email = 'tu-correo@ejemplo.cl';
   ```
7. **Project Settings → API**: copia la **Project URL** y la clave **anon public**.

## 3. Configurar el sitio

Edita `assets/js/config.js`:

```js
window.BV_CONFIG = {
  SUPABASE_URL: 'https://xxxx.supabase.co',
  SUPABASE_ANON_KEY: 'eyJ...',
  SITE_URL: 'https://tu-dominio.cl',   // la dirección final: se imprime en los QR
  WHATSAPP: '569XXXXXXXX',
  INSTAGRAM: 'bosquevivo',
  EMAIL: 'contacto@bosquevivo.cl'
};
```

Sube el cambio (git push) y Vercel publica solo.

> La clave **anon** es pública por diseño. La seguridad la dan las políticas RLS del esquema: cualquiera puede **leer** el catálogo, pero solo los usuarios de la tabla `admins` pueden **crear, editar o borrar**. Nunca pongas la clave `service_role` en este sitio.

> Define `SITE_URL` **antes** de imprimir etiquetas: si cambias de dominio después, los QR ya impresos apuntarán al dominio antiguo.

## 4. Usar el panel (`/admin`)

- **Especies**: editar textos, cuidados, usos, precio, disponibilidad y foto. Solo una especie puede ser la insignia (destacada).
- **Ejemplares y QR**: registra un lote (especie, cantidad, fecha) y se crean los códigos `BV-0001`, `BV-0002`… Cada QR abre `/arbol/BV-0001`. Puedes descargar el QR o seleccionar varios e **imprimir etiquetas** (3 por fila, con nombre y código).
- El estado de cada ejemplar (En vivero, Reservado, Vendido, Plantado) se cambia desde la tabla.

## Estructura

```
index.html, catalogo.html, planta.html, 404.html
admin/            panel (index.html, admin.js, admin.css)
assets/css        estilos
assets/js         config.js, api.js y scripts de cada página
assets/img        fotos del vivero
assets/vendor     supabase-js 2 y qrcode-generator (sin CDN)
data/plantas.json catálogo de respaldo
supabase/         schema.sql y seed.sql (no se publican)
vercel.json       rutas limpias, rewrites y cabeceras de seguridad (CSP)
```

## Notas sobre el contenido

- Las especies del catálogo provienen del *Estudio de línea de base ambiental y social del predio fiscal Las Horquetas, comuna de Cochamó* (ONG Puelo Patagonia, 2020), más boldo y matico, que son especies medicinales del vivero.
- Los usos medicinales están redactados como **usos tradicionales** con precauciones. Revísalos con una fuente de salud antes de publicar.
- **Alerce** (*Fitzroya cupressoides*) es Monumento Natural: solo propágalo con semilla o material de origen legal y documentado (consulta a CONAF). Está marcado como “Próximamente”.
- Los precios están vacíos: complétalos desde el panel.
