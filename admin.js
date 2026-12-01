// Panel de administración — Vivero Bosque Vivo
(function () {
  const sb = BV.sb;
  const esc = BV.esc;
  const $ = (id) => document.getElementById(id);
  const vistas = ['vista-config', 'vista-login', 'vista-panel'];
  const mostrar = (id) => vistas.forEach((v) => $(v).classList.toggle('oculto', v !== id));

  let especies = [];
  let ejemplares = [];
  let editando = null; // especie en edición (null = nueva)

  function aviso(msg, error) {
    const a = $('aviso');
    a.textContent = msg;
    a.classList.toggle('error', !!error);
    a.classList.remove('oculto');
    clearTimeout(aviso.t);
    aviso.t = setTimeout(() => a.classList.add('oculto'), error ? 6000 : 3000);
  }

  const baseUrl = () => (BV.cfg.SITE_URL || location.origin).replace(/\/+$/, '');
  const urlEjemplar = (codigo) => baseUrl() + '/arbol/' + encodeURIComponent(codigo);
  function qrSvg(texto, celda) {
    const qr = qrcode(0, 'M');
    qr.addData(texto);
    qr.make();
    return qr.createSvgTag({ cellSize: celda || 3, margin: 2, scalable: true });
  }
  function qrPng(texto) {
    const qr = qrcode(0, 'M');
    qr.addData(texto);
    qr.make();
    return qr.createDataURL(10, 4);
  }

  // ---------- Sesión ----------
  async function iniciar() {
    if (!sb) return mostrar('vista-config');
    const { data } = await sb.auth.getSession();
    if (data.session) await entrar(data.session); else mostrar('vista-login');
    sb.auth.onAuthStateChange((evento, sesion) => {
      if (evento === 'SIGNED_OUT' || !sesion) { $('usuario').classList.add('oculto'); mostrar('vista-login'); }
    });
  }

  async function entrar(sesion) {
    const { data: esAdmin, error } = await sb.rpc('es_admin');
    if (error || !esAdmin) {
      await sb.auth.signOut();
      mostrarErrorLogin('Este usuario no tiene permisos de administrador.');
      return;
    }
    $('usuario-correo').textContent = sesion.user.email;
    $('usuario').classList.remove('oculto');
    mostrar('vista-panel');
    await cargarEspecies();
    await cargarEjemplares();
  }

  function mostrarErrorLogin(msg) {
    mostrar('vista-login');
    const e = $('login-error');
    e.textContent = msg;
    e.classList.remove('oculto');
  }

  $('form-login').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = $('l-email').value.trim();
    const password = $('l-pass').value;
    if (!email || password.length < 8) return mostrarErrorLogin('Ingresa tu correo y una contraseña de al menos 8 caracteres.');
    $('btn-login').disabled = true;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    $('btn-login').disabled = false;
    if (error) return mostrarErrorLogin('Correo o contraseña incorrectos.');
    $('login-error').classList.add('oculto');
    $('l-pass').value = '';
    await entrar(data.session);
  });

  $('salir').addEventListener('click', () => sb.auth.signOut());

  // ---------- Pestañas ----------
  document.querySelectorAll('.adm-tab').forEach((t) => t.addEventListener('click', () => {
    document.querySelectorAll('.adm-tab').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    $('tab-especies').classList.toggle('oculto', t.dataset.tab !== 'especies');
    $('tab-ejemplares').classList.toggle('oculto', t.dataset.tab !== 'ejemplares');
  }));

  // ---------- Especies ----------
  async function cargarEspecies() {
    const { data, error } = await sb.from('especies').select('*').order('orden').order('nombre');
    if (error) return aviso('No se pudieron cargar las especies: ' + error.message, true);
    especies = data;
    pintarEspecies();
    const opciones = especies.map((p) => '<option value="' + esc(p.slug) + '">' + esc(p.nombre) + '</option>').join('');
    $('lote-especie').innerHTML = opciones;
    $('ej-filtro').innerHTML = '<option value="">Todas las especies</option>' + opciones;
  }

  function pintarEspecies() {
    const q = $('esp-buscar').value.trim().toLowerCase();
    const lista = especies.filter((p) => !q || (p.nombre + ' ' + p.cientifico).toLowerCase().includes(q));
    $('esp-conteo').textContent = especies.length + ' especies · ' + especies.filter((p) => p.disponible).length + ' disponibles';
    $('esp-filas').innerHTML = lista.map((p) =>
      '<tr><td><div class="nom">' + esc(p.nombre) + (p.destacada ? ' ★' : '') + '</div><div class="cientifico">' + esc(p.cientifico) + '</div></td>' +
      '<td>' + esc(p.tipo) + '</td>' +
      '<td><span class="estado' + (p.disponible ? '' : ' no') + '">' + (p.disponible ? 'Disponible' : 'Próximamente') + '</span></td>' +
      '<td>' + (BV.precio(p.precio) || '—') + '</td><td>' + esc(p.orden) + '</td>' +
      '<td><div class="adm-acc"><a class="btn btn-sm btn-borde" href="/especie/' + encodeURIComponent(p.slug) + '" target="_blank" rel="noopener">Ver</a>' +
      '<button type="button" class="btn btn-sm btn-verde" data-editar="' + esc(p.slug) + '">Editar</button></div></td></tr>').join('') ||
      '<tr><td colspan="6" class="muted">Sin resultados.</td></tr>';
  }
  $('esp-buscar').addEventListener('input', pintarEspecies);
  $('esp-filas').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-editar]');
    if (b) abrirEditor(especies.find((p) => p.slug === b.dataset.editar));
  });
  $('esp-nueva').addEventListener('click', () => abrirEditor(null));

  const form = $('form-especie');
  const dlg = $('dlg-especie');
  const CAMPOS_TEXTO = ['nombre', 'slug', 'cientifico', 'nombre_alt', 'tipo', 'estado_conservacion', 'descripcion', 'foto', 'luz', 'riego', 'sustrato', 'manejo', 'clima', 'preparacion', 'precaucion'];
  const CAMPOS_BOOL = ['disponible', 'destacada', 'medicinal'];

  function slugify(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ñ/g, 'n')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  }

  function previewFoto() {
    const u = BV.urlSegura(form.foto.value);
    $('foto-prev').innerHTML = u ? '<img src="' + esc(u) + '" alt="Vista previa">' : '';
  }

  function abrirEditor(p) {
    editando = p;
    form.reset();
    $('esp-error').classList.add('oculto');
    $('dlg-titulo').textContent = p ? 'Editar: ' + p.nombre : 'Nueva especie';
    CAMPOS_TEXTO.forEach((c) => { form[c].value = p ? (p[c] || '') : (c === 'tipo' ? 'Árbol' : ''); });
    CAMPOS_BOOL.forEach((c) => { form[c].checked = p ? !!p[c] : false; });
    form.precio.value = p && p.precio != null ? p.precio : '';
    form.orden.value = p ? p.orden : 100;
    form.usos.value = p ? (p.usos || []).join('\n') : '';
    form.slug.dataset.manual = p ? '1' : '';
    $('esp-borrar').classList.toggle('oculto', !p);
    $('esp-ver').classList.toggle('oculto', !p);
    if (p) $('esp-ver').href = '/especie/' + encodeURIComponent(p.slug);
    previewFoto();
    dlg.showModal();
  }

  form.nombre.addEventListener('input', () => { if (!form.slug.dataset.manual) form.slug.value = slugify(form.nombre.value); });
  form.slug.addEventListener('input', () => { form.slug.dataset.manual = '1'; });
  form.foto.addEventListener('input', previewFoto);
  dlg.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => dlg.close()));

  $('f-foto-archivo').addEventListener('change', async (ev) => {
    const archivo = ev.target.files[0];
    if (!archivo) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) return aviso('Formato no permitido. Usa JPG, PNG o WebP.', true);
    if (archivo.size > 5 * 1024 * 1024) return aviso('La imagen supera 5 MB.', true);
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[archivo.type];
    const base = slugify(form.nombre.value || 'especie') || 'especie';
    const ruta = 'especies/' + base + '-' + Date.now() + '.' + ext;
    aviso('Subiendo foto…');
    const { error } = await sb.storage.from('fotos').upload(ruta, archivo, { contentType: archivo.type, upsert: false });
    if (error) return aviso('No se pudo subir la foto: ' + error.message, true);
    form.foto.value = sb.storage.from('fotos').getPublicUrl(ruta).data.publicUrl;
    previewFoto();
    aviso('Foto subida. Recuerda guardar la especie.');
  });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const err = $('esp-error');
    const datos = {};
    CAMPOS_TEXTO.forEach((c) => { datos[c] = form[c].value.trim(); });
    CAMPOS_BOOL.forEach((c) => { datos[c] = form[c].checked; });
    datos.precio = form.precio.value === '' ? null : Math.max(0, parseInt(form.precio.value, 10) || 0);
    datos.orden = parseInt(form.orden.value, 10) || 100;
    datos.usos = form.usos.value.split('\n').map((s) => s.trim()).filter(Boolean);
    datos.foto = datos.foto ? (BV.urlSegura(datos.foto) || null) : null;
    if (!datos.nombre) { err.textContent = 'El nombre es obligatorio.'; err.classList.remove('oculto'); return; }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(datos.slug)) { err.textContent = 'El identificador solo admite minúsculas, números y guiones.'; err.classList.remove('oculto'); return; }

    $('esp-guardar').disabled = true;
    const q = editando
      ? sb.from('especies').update(datos).eq('id', editando.id)
      : sb.from('especies').insert(datos);
    const { error } = await q;
    $('esp-guardar').disabled = false;
    if (error) {
      err.textContent = error.code === '23505' ? 'Ya existe una especie con ese identificador.' : 'No se pudo guardar: ' + error.message;
      err.classList.remove('oculto');
      return;
    }
    // Solo una especie insignia
    if (datos.destacada) await sb.from('especies').update({ destacada: false }).neq('slug', datos.slug).eq('destacada', true);
    dlg.close();
    aviso('Especie guardada.');
    await cargarEspecies();
    await cargarEjemplares();
  });

  $('esp-borrar').addEventListener('click', async () => {
    if (!editando) return;
    if (!confirm('¿Eliminar "' + editando.nombre + '"? Esta acción no se puede deshacer.')) return;
    const { error } = await sb.from('especies').delete().eq('id', editando.id);
    if (error) {
      return aviso(error.code === '23503' ? 'No se puede eliminar: tiene ejemplares registrados. Márcala como no disponible.' : 'No se pudo eliminar: ' + error.message, true);
    }
    dlg.close();
    aviso('Especie eliminada.');
    await cargarEspecies();
  });

  // ---------- Ejemplares ----------
  async function cargarEjemplares() {
    const { data, error } = await sb.from('ejemplares').select('*').order('codigo', { ascending: false }).limit(1000);
    if (error) return aviso('No se pudieron cargar los ejemplares: ' + error.message, true);
    ejemplares = data;
    pintarEjemplares();
  }

  const nombreDe = (slug) => (especies.find((p) => p.slug === slug) || {}).nombre || slug;

  function pintarEjemplares() {
    const f = $('ej-filtro').value;
    const lista = ejemplares.filter((e) => !f || e.especie_slug === f);
    $('ej-todos').checked = false;
    $('ej-filas').innerHTML = lista.map((e) =>
      '<tr><td><input type="checkbox" class="ej-sel" value="' + esc(e.codigo) + '" aria-label="Seleccionar ' + esc(e.codigo) + '"></td>' +
      '<td class="qr">' + qrSvg(urlEjemplar(e.codigo)) + '</td>' +
      '<td class="nom">' + esc(e.codigo) + '</td><td>' + esc(nombreDe(e.especie_slug)) + '</td>' +
      '<td>' + (BV.fecha(e.fecha_propagacion) || '—') + '</td>' +
      '<td><label class="sr-only" for="est-' + esc(e.codigo) + '">Estado</label><select class="buscador" style="min-height:38px;flex:none" id="est-' + esc(e.codigo) + '" data-estado="' + esc(e.codigo) + '">' +
        ['En vivero', 'Reservado', 'Vendido', 'Plantado', 'Baja'].map((s) => '<option' + (s === e.estado ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></td>' +
      '<td><div class="adm-acc"><a class="btn btn-sm btn-borde" href="/arbol/' + encodeURIComponent(e.codigo) + '" target="_blank" rel="noopener">Ficha</a>' +
      '<button type="button" class="btn btn-sm btn-borde" data-png="' + esc(e.codigo) + '">Descargar QR</button></div></td></tr>').join('') ||
      '<tr><td colspan="7" class="muted">Aún no hay ejemplares registrados.</td></tr>';
  }
  $('ej-filtro').addEventListener('change', pintarEjemplares);
  $('ej-todos').addEventListener('change', (ev) => document.querySelectorAll('.ej-sel').forEach((c) => { c.checked = ev.target.checked; }));

  $('ej-filas').addEventListener('change', async (ev) => {
    const s = ev.target.closest('[data-estado]');
    if (!s) return;
    const { error } = await sb.from('ejemplares').update({ estado: s.value }).eq('codigo', s.dataset.estado);
    if (error) return aviso('No se pudo actualizar: ' + error.message, true);
    const e = ejemplares.find((x) => x.codigo === s.dataset.estado);
    if (e) e.estado = s.value;
    aviso('Estado actualizado.');
  });

  $('ej-filas').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-png]');
    if (!b) return;
    const a = document.createElement('a');
    a.href = qrPng(urlEjemplar(b.dataset.png));
    a.download = 'QR-' + b.dataset.png + '.gif';
    a.click();
  });

  $('form-lote').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const slug = $('lote-especie').value;
    const cant = Math.min(200, Math.max(1, parseInt($('lote-cant').value, 10) || 1));
    if (!slug) return aviso('Elige una especie.', true);
    const { data: sig, error: e1 } = await sb.rpc('siguiente_codigo');
    if (e1) return aviso('No se pudo obtener el código: ' + e1.message, true);
    let n = parseInt(String(sig).slice(3), 10);
    const filas = [];
    for (let i = 0; i < cant; i++) {
      filas.push({ codigo: 'BV-' + String(n + i).padStart(4, '0'), especie_slug: slug,
        fecha_propagacion: $('lote-fecha').value || null, estado: $('lote-estado').value });
    }
    const { error } = await sb.from('ejemplares').insert(filas);
    if (error) return aviso('No se pudieron crear: ' + error.message, true);
    aviso(cant + (cant === 1 ? ' ejemplar creado: ' : ' ejemplares creados: ') + filas[0].codigo + (cant > 1 ? ' a ' + filas[cant - 1].codigo : ''));
    await cargarEjemplares();
  });

  $('ej-imprimir').addEventListener('click', () => {
    const sel = Array.from(document.querySelectorAll('.ej-sel:checked')).map((c) => c.value);
    if (!sel.length) return aviso('Selecciona al menos un ejemplar.', true);
    $('etiquetas').innerHTML = sel.map((codigo) => {
      const e = ejemplares.find((x) => x.codigo === codigo);
      const p = especies.find((x) => x.slug === e.especie_slug) || {};
      return '<div class="etiqueta">' + qrSvg(urlEjemplar(codigo), 4) + '<div><b>' + esc(p.nombre || e.especie_slug) + '</b><i>' + esc(p.cientifico || '') + '</i>' +
        '<span>' + esc(codigo) + '</span><small>Escanéame para ver mis cuidados · Vivero Bosque Vivo</small></div></div>';
    }).join('');
    document.body.classList.add('imprimiendo');
    window.print();
  });
  window.addEventListener('afterprint', () => document.body.classList.remove('imprimiendo'));

  iniciar();
})();
