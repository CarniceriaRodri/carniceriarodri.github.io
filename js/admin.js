(() => {
 const SUPABASE_URL = 'https://ugqiomoywgpkmogcdjqn.supabase.co';
 const SUPABASE_KEY = 'sb_publishable_FU3fmq19uyZ4jUmF_uhFgg_ywVmFPrL';
 const $ = id => document.getElementById(id);
 const euro = cents => (Number(cents || 0)/100).toFixed(2).replace('.', ',') + ' €';
 const centsFromInput = value => Math.round(Number(String(value).replace(',', '.')) * 100);
 const normalizedText = value => String(value || '').normalize('NFD')
   .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_-]/g,' ').trim();
 const compareSpanish = (a,b) => String(a||'').localeCompare(String(b||''),'es',{sensitivity:'base',numeric:true});
 const canonicalCategoryName = value => {
   const name=normalizedText(value);
   return name==='refrescos y bebidas'?'bebidas':name;
 };
 const isRetiredCategory = value => /\b(conejo|conejos|cordero|corderos|caza|cabrito|cabritos|cabrita|cabritas)\b/.test(normalizedText(value));
 const isRetiredProduct = (product, categoryMap) => isRetiredCategory(product.category)
   || isRetiredCategory(categoryMap.get(String(product.category)) || '')
   || isRetiredCategory(product.name);
 const categoryIconFor = (id,name) => {
   const value=normalizedText(String(name||'')+' '+String(id||''));
   if(/\bvidal\b/.test(value))return '🍩';
   if(/dulcesol|bolleria|pasteleria|mantecados|dulce/.test(value))return '🍪';
   if(/pan|mollete/.test(value))return '🥖';
   if(/barbacoa|carbon|brasas/.test(value))return '🔥';
   if(/aceituna|encurtido|pepinillo/.test(value))return '🫒';
   if(/especia|barraca|salado/.test(value))return '🧂';
   if(/huevo/.test(value))return '🥚';
   if(/icarben|manteca|callos/.test(value))return '🍲';
   if(/bebida|refresco|agua|cerveza|vino/.test(value))return '🥤';
   if(/embutido|jamon|paleta|iberico/.test(value))return '🥓';
   if(/pollo|ave|gallina/.test(value))return '🐔';
   if(/pavo/.test(value))return '🦃';
   if(/cerdo/.test(value))return '🐖';
   if(/ternera|vacuno|buey/.test(value))return '🥩';
   if(/precocinado|elaborado/.test(value))return '🍗';
   return '🧺';
 };

 function status(id,msg){$(id).textContent=msg}

 if(!window.supabase){
   status('loginStatus','No se ha cargado la conexión de Supabase. Comprueba Internet y vuelve a abrir el panel.');
   return;
 }

 const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

 document.addEventListener('error',event=>{
   const image=event.target;
   if(!(image instanceof HTMLImageElement)||!image.matches('[data-admin-image-fallback]'))return;
   const fallback=image.dataset.adminImageFallback;
   if(!image.dataset.fallbackTried&&fallback&&image.src!==new URL(fallback,document.baseURI).href){image.dataset.fallbackTried='true';image.src=fallback;return}
   if(image.dataset.logoFallbackTried)return;
   image.dataset.logoFallbackTried='true';
   image.src='img/logo.jpg';
 },true);

 async function loadMaintenance(){
   const toggle=$('maintenanceToggle');
   if(!toggle)return;
   status('maintenanceStatus','Consultando estado…');
   const {data,error}=await client.from('site_settings')
     .select('maintenance_enabled').eq('id',1).maybeSingle();
   if(error || !data){
     status('maintenanceStatus','No se pudo consultar el mantenimiento: '+(error?.message||'No hay configuración.'));
     toggle.disabled=true;
     return;
   }
   toggle.disabled=false;
   toggle.checked=!!data.maintenance_enabled;
   status('maintenanceStatus',toggle.checked?'Mantenimiento ACTIVADO.':'Mantenimiento desactivado.');
 }

 $('maintenanceToggle').addEventListener('change',async()=>{
   const toggle=$('maintenanceToggle');
   const nuevoEstado=toggle.checked;
   toggle.disabled=true;
   status('maintenanceStatus','Guardando cambio…');
   const {data,error}=await client.from('site_settings')
     .update({maintenance_enabled:nuevoEstado}).eq('id',1).select('id');
   toggle.disabled=false;
   if(error || !data?.length){
     toggle.checked=!nuevoEstado;
     status('maintenanceStatus','No se pudo guardar: '+(error?.message || 'sin filas modificadas.'));
     return;
   }
   status('maintenanceStatus',nuevoEstado?'Mantenimiento ACTIVADO.':'Mantenimiento desactivado.');
 });

 async function showSession(session){
   if(!session || !session.user || !session.user.id){
     $('loginPanel').hidden=false;
     $('adminPanel').hidden=true;
     $('logout').hidden=true;
     $('products').innerHTML='';
     return;
   }

   // Mantener el panel oculto mientras se comprueba la autorización.
   $('adminPanel').hidden=true;
   $('products').innerHTML='';
   $('loginPanel').hidden=true;
   $('logout').hidden=true;
   status('loginStatus','Comprobando autorización…');

   const {data:admin,error:adminError}=await client
     .from('admin_users')
     .select('user_id')
     .eq('user_id',session.user.id)
     .maybeSingle();

   if(adminError || !admin){
     $('adminPanel').hidden=true;
     $('loginPanel').hidden=false;
     $('logout').hidden=true;
     $('products').innerHTML='';
     status('loginStatus',
       adminError
         ? 'No se pudo verificar la autorización de esta cuenta. Se cerrará la sesión por seguridad.'
         : 'Esta cuenta no está autorizada para administrar la web. Se cerrará la sesión.'
     );
     await client.auth.signOut();
     return;
   }

   $('loginPanel').hidden=true;
   $('adminPanel').hidden=false;
   $('logout').hidden=false;
   status('loginStatus','');
   await loadMaintenance();
   await loadProducts();
 }

 async function loadCategoriesEditor(){
   const container=$('categoryRows');
   if(!container)return;
   const {data,error}=await client.from('categories').select('id,name,tagline,sort_order,active').order('sort_order');
   if(error){status('categoryStatus','No se pudieron cargar las categorías: '+error.message);return}
   container.innerHTML=(data||[]).slice().sort((a,b)=>compareSpanish(a.name,b.name)).map(c=>
     '<div class="category-editor-row" data-category-id="'+escapeHtml(c.id)+'">'+
     '<div class="category-editor-title"><span class="category-editor-icon" aria-hidden="true">'+categoryIconFor(c.id,c.name)+'</span><div><strong>'+escapeHtml(c.name)+'</strong><div class="muted">Identificador: '+escapeHtml(c.id)+'</div></div></div>'+
     '<label>Nombre de la categoría<input data-cat-name value="'+escapeHtml(c.name)+'"></label>'+
     '<label>Descripción<input data-cat-tagline value="'+escapeHtml(c.tagline||'')+'"></label>'+
     '<div class="category-row-fields"><label>Orden de aparición<input data-cat-order type="number" value="'+Number(c.sort_order||0)+'"></label></div>'+
     '<div class="category-row-actions"><label><input data-cat-active type="checkbox"'+(c.active?' checked':'')+'> Visible en la tienda</label><button type="button" class="secondary" data-save-category>Guardar cambios</button><button type="button" data-delete-category style="background:#9c2929">Eliminar categoría</button></div></div>'
   ).join('');
 }
 $('categoryRows').addEventListener('click',async e=>{
   const del=e.target.closest('[data-delete-category]');
   if(del){
     const row=del.closest('[data-category-id]');
     if(!row)return;
     const id=row.dataset.categoryId;
     let started=false;
     del.disabled=true;
     status('categoryStatus','Comprobando contenido de la categoría…');
     try{
       const {data:category,error:catError}=await client.from('categories')
         .select('id,name,tagline,sort_order,active').eq('id',id).maybeSingle();
       if(catError)throw catError;
       if(!category)throw Error('La categoría ya no existe.');
       const products=[];
       for(let start=0;;start+=500){
         const {data,error}=await client.from('products')
           .select('id,name,description,category,image,base_price_cents,active,sort_order,sale_unit,preparations')
           .eq('category',id).order('id').range(start,start+499);
         if(error)throw error;
         products.push(...(data||[]));
         if(!data||data.length<500)break;
       }
       const options=[];
       for(let i=0;i<products.length;i+=50){
         const ids=products.slice(i,i+50).map(p=>p.id);
         for(let start=0;;start+=500){
           const {data,error}=await client.from('product_options').select('*')
             .in('product_id',ids).order('id').range(start,start+499);
           if(error)throw error;
           options.push(...(data||[]));
           if(!data||data.length<500)break;
         }
       }
       const warning='¿Eliminar la categoría «'+category.name+'»?\n\nSe borrarán definitivamente '+
         products.length+' productos y '+options.length+' opciones de esta categoría. '+
         'Se descargará una copia JSON antes del borrado. Las imágenes de GitHub no se borrarán.';
       if(!confirm(warning)){status('categoryStatus','Eliminación cancelada.');return}
       const backup={created_at:new Date().toISOString(),categories:[category],products,options};
       const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
       const link=document.createElement('a');
       link.href=url;
       link.download='respaldo-categoria-'+String(id).replace(/[^a-z0-9_-]/gi,'-')+'-'+
         new Date().toISOString().slice(0,10)+'.json';
       document.body.appendChild(link);link.click();link.remove();
       setTimeout(()=>URL.revokeObjectURL(url),10000);
       if(!confirm('Verifica que se ha descargado la copia de «'+category.name+
         '». ¿Eliminar ahora la categoría, sus productos y sus opciones?')){
         status('categoryStatus','Eliminación cancelada. Conserva el respaldo descargado.');return;
       }
       status('categoryStatus','Eliminando opciones, productos y categoría…');
       started=true;
       for(const o of options){
         const {data,error}=await client.from('product_options').delete().eq('id',o.id).select('id');
         if(error||!data?.length)throw Error('Opción '+o.id+': '+(error?.message||'borrado no permitido.'));
       }
       for(const p of products){
         const {data,error}=await client.from('products').delete().eq('id',p.id).select('id');
         if(error||!data?.length)throw Error('Producto '+p.id+': '+(error?.message||'borrado no permitido.'));
       }
       const {data,error}=await client.from('categories').delete().eq('id',id).select('id');
       if(error||!data?.length)throw Error('Categoría '+id+': '+(error?.message||'borrado no permitido.'));
       await loadProducts();
       status('categoryStatus','Categoría «'+category.name+'» eliminada con '+
         products.length+' productos y '+options.length+' opciones. Las imágenes de GitHub se conservan.');
     }catch(err){
       status('categoryStatus','No se pudo completar el borrado: '+err.message+
         (started?' Algunos registros podrían haberse borrado; consulta el respaldo JSON.':' No se ha borrado nada.'));
       if(started)await loadProducts();
     }finally{del.disabled=false}
     return;
   }
   const button=e.target.closest('[data-save-category]');if(!button)return;
   const row=button.closest('[data-category-id]');
   const name=row.querySelector('[data-cat-name]').value.trim();
   if(!name){status('categoryStatus','Escribe el nombre de la categoría.');return}
   button.disabled=true;
   const {data,error}=await client.from('categories').update({
     name,tagline:row.querySelector('[data-cat-tagline]').value.trim(),
     sort_order:Number(row.querySelector('[data-cat-order]').value)||0,
     active:row.querySelector('[data-cat-active]').checked
   }).eq('id',row.dataset.categoryId).select('id');
   button.disabled=false;
   const saved=!error&&Array.isArray(data)&&data.length>0;
   status('categoryStatus',saved?'Categoría guardada correctamente.':'No se pudo guardar: '+(error?.message||'sin filas modificadas.'));
   if(saved)await loadProducts();
 });
 $('createCategory').addEventListener('click',async()=>{
   const id=$('newCategoryId').value.trim().toLowerCase().replace(/[^a-z0-9-]/g,'-');
   const name=$('newCategoryName').value.trim();
   if(!id||!name){status('categoryStatus','Indica identificador y nombre.');return}
   const button=$('createCategory');button.disabled=true;
   const {error}=await client.from('categories').insert({id,name,tagline:$('newCategoryTagline').value.trim(),sort_order:Number($('newCategoryOrder').value)||0,active:true});
   button.disabled=false;
   status('categoryStatus',error?'No se pudo crear: '+error.message:'Categoría creada correctamente.');
   if(!error){$('newCategoryId').value='';$('newCategoryName').value='';$('newCategoryTagline').value='';await loadProducts();}
 });

   $('syncVerifiedCatalog').addEventListener('click',async()=>{
    const button=$('syncVerifiedCatalog');
    button.disabled=true;
    status('syncVerifiedStatus','Comprobando catálogo y base de datos…');
    try{
      const response=await fetch('img/productos/biblioteca/catalogo-rodri/catalogo-verificado.json',{cache:'no-store'});
      if(!response.ok)throw new Error('No se pudo leer el inventario de imágenes.');
      const manifest=await response.json();
      const [productsResult,categoriesResult]=await Promise.all([
        client.from('products').select('id,image'),
        client.from('categories').select('id')
      ]);
      if(productsResult.error)throw productsResult.error;
      if(categoriesResult.error)throw categoriesResult.error;
      const existing=new Map((productsResult.data||[]).map(p=>[String(p.id),p]));
      const categories=new Set((categoriesResult.data||[]).map(c=>String(c.id)));
      let added=0,updated=0,skipped=0,failed=0;
      const errors=[];
      for(const entry of manifest.productos||[]){
        if(isRetiredCategory(entry.categoria)||isRetiredCategory(entry.nombre)){skipped++;continue}
        if(!entry.id||!entry.nombre||!entry.categoria||!entry.imagen||!entry.imagen.startsWith('img/productos/biblioteca/')){skipped++;continue}
        if(!categories.has(entry.categoria)){skipped++;continue}
        const current=existing.get(String(entry.id));
        if(current){
          if(current.image){skipped++;continue}
          const {error}=await client.from('products').update({image:entry.imagen}).eq('id',entry.id);
          if(error){failed++;errors.push(entry.id+': '+error.message)}else updated++;
        }else{
          const {error}=await client.from('products').insert({
            id:entry.id,name:entry.nombre,category:entry.categoria,image:entry.imagen,
            description:'',active:true,sort_order:9999
          });
          if(error){failed++;errors.push(entry.id+': '+error.message)}
          else{added++;existing.set(String(entry.id),{id:entry.id,image:entry.imagen})}
        }
      }
      status('syncVerifiedStatus','Sincronización: '+added+' fichas nuevas (inactivas hasta revisión), '+updated+' imágenes asociadas, '+skipped+' sin cambios o pendientes, '+failed+' errores.'+(errors.length?' '+errors.slice(0,3).join(' | '):''));
      await loadProducts();
    }catch(error){status('syncVerifiedStatus','No se pudo sincronizar: '+error.message)}
    finally{button.disabled=false}
  });

  let pendingWebCatalogImport=null;
  function normalizeWebCsvHeader(value){return normalizedText(value).replace(/[^a-z0-9]/g,'')}
  function parseWebCatalogCsvText(text){
    const firstLine=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/,1)[0]||'';
    const delimiterCounts=[';','\t',','].map(delimiter=>{
      let count=0,quoted=false;
      for(let i=0;i<firstLine.length;i++){
        if(firstLine[i]==='"'){if(quoted&&firstLine[i+1]==='"')i++;else quoted=!quoted}
        else if(firstLine[i]===delimiter&&!quoted)count++;
      }
      return {delimiter,count};
    }).sort((a,b)=>b.count-a.count);
    const delimiter=delimiterCounts[0].delimiter;
    const rows=[];let row=[],cell='',quoted=false;
    for(let i=0;i<text.length;i++){
      const char=text[i];
      if(char==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
      else if(char===delimiter&&!quoted){row.push(cell);cell=''}
      else if((char==='\r'||char==='\n')&&!quoted){if(char==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell=''}
      else cell+=char;
    }
    if(quoted)throw Error('El CSV tiene comillas sin cerrar.');
    if(cell||row.length){row.push(cell);rows.push(row)}
    const usable=rows.filter(record=>record.some(value=>String(value||'').trim()));
    if(usable.length<2)throw Error('El archivo no contiene productos.');
    const headers=usable[0].map(normalizeWebCsvHeader);
    const indexOf=aliases=>headers.findIndex(header=>aliases.includes(header));
    const nameIndex=indexOf(['producto','nombre','name','articulo','articuloenventa']);
    const categoryIndex=indexOf(['categoria','category','familia','seccion']);
    const exactIndex=aliases=>{for(const alias of aliases){const index=headers.indexOf(alias);if(index>=0)return index}return -1};
    const priceIndex=exactIndex(['pvp','precio','price','importe','preciounidad','precioporkilo','preciokg']);
    const netPriceIndex=indexOf(['precio','neto','precioneto','baseimponible']);
    const taxIndex=indexOf(['imp','impuesto','iva','porcentajeimpuesto']);
    const costIndex=indexOf(['preciocoste','coste','cost']);
    const benefitIndex=indexOf(['beneficio','benefit']);
    const idIndex=indexOf(['id','idsysme','idarticulo','idproducto']);
    const codeIndex=indexOf(['codbarras','codigobarras','barcode','ean','codigo']);
    const unitIndex=indexOf(['unidad','tipoventa','saleunit','unit','unidadventa']);
    const imageIndex=indexOf(['imagen','image','imagenruta','rutaimagen','imagepath','foto']);
    if(nameIndex<0||priceIndex<0)throw Error('Faltan las columnas Producto y Pvp (o Nombre y Precio).');
    const parseSimpleAmount=value=>{
      let raw=String(value||'').trim().replace(/[€\s]/g,'').replace(/[^\d,.-]/g,'');
      if(!raw)return NaN;
      const commas=(raw.match(/,/g)||[]).length,dots=(raw.match(/\./g)||[]).length;
      let normalized=raw;
      if((commas<=1&&dots<=1&&!(commas&&dots&&raw.indexOf(',')<raw.indexOf('.'))) || (commas===1&&dots>1&&raw.lastIndexOf(',')>raw.lastIndexOf('.'))){
        normalized=raw.includes(',')?raw.replace(/\./g,'').replace(',', '.'):raw;
        const amount=Number(normalized);
        if(Number.isFinite(amount))return amount;
      }
      return NaN;
    };
    const decimalCandidates=value=>{
      const digits=String(value||'').replace(/\D/g,'');
      if(digits.length<2)return [Number(digits||0)];
      const candidates=[];
      for(let split=0;split<Math.min(5,digits.length);split++){
        candidates.push(split===0?Number('0.'+digits):Number(digits.slice(0,split)+'.'+digits.slice(split)));
      }
      return candidates;
    };
    const readPrice=(pvp,net,taxRaw,costRaw,benefitRaw)=>{
      const raw=String(pvp||'').trim();
      const simple=parseSimpleAmount(raw);
      if(Number.isFinite(simple))return simple;
      const parsedTax=parseSimpleAmount(taxRaw),tax=Number.isFinite(parsedTax)?parsedTax:0;
      const parsedCost=parseSimpleAmount(costRaw),cost=Number.isFinite(parsedCost)?parsedCost:0;
      const nets=decimalCandidates(net),pvps=decimalCandidates(raw);
      const near=(a,b)=>Math.abs(a-b)/Math.max(a,.01)<.02;
      const valid=pvps.filter(a=>nets.some(b=>near(a,b*(1+tax/100)))).sort((a,b)=>a-b);
      const benefit=String(benefitRaw||'').trim();
      if(cost>0&&benefit){
        const sign=benefit.startsWith('-')?-1:1;
        for(const candidateBenefit of decimalCandidates(benefit))for(const price of valid)for(const netAmount of nets){
          if(Math.abs(netAmount-(cost+sign*candidateBenefit))<.02&&near(price,netAmount*(1+tax/100)))return price;
        }
      }
      const minimum=cost>0?cost*.8:.3;
      return valid.find(value=>value>=minimum)??NaN;
    };
    const parseCents=(value,values)=>{
      const amount=readPrice(value,values[netPriceIndex],values[taxIndex],values[costIndex],values[benefitIndex]);
      return Number.isFinite(amount)&&amount>0&&amount<=9999999.99?Math.round(amount*100):NaN;
    };
    const saleUnit=(unit,name,category)=>{
      const forced=normalizedText(name);
      if(/\balitas?\s+(?:de\s+)?pollo\s+(?:barbacoa|especia\s+pinchito)\b/.test(forced))return 'kg';
      const value=normalizedText(unit);
      if(/\bkg\b|kilo|kilogram|granel/.test(value))return 'kg';
      if(/\bud\b|unidad|unid|pieza|unit/.test(value))return 'ud';
      const searchable=normalizedText(category+' '+name);
      return /refresco|bebida|agua|cerveza|vino|whisky|licor|gaseosa|aquarius|cocacola|coca cola|7 ?up|aceitun|encurtid|dulcesol|especia|barraca|icarben|vidal|pan|huev|barbacoa|conserva/.test(searchable)?'ud':'kg';
    };
    const distinct=new Map();
    for(let r=1;r<usable.length;r++){
      const values=usable[r],name=String(values[nameIndex]||'').trim();
      if(!name)continue;
      const category=String(categoryIndex<0?'':values[categoryIndex]||'').trim()||'General';
      const priceCents=parseCents(values[priceIndex],values);
      if(!Number.isFinite(priceCents))throw Error('Revisa el precio de «'+name+'».');
      const rawImage=imageIndex<0?'':String(values[imageIndex]||'').trim();
      const imagePath=rawImage.replace(/\\/g,'/').replace(/^\/+/,'');
      if(imagePath&&(imagePath.includes('..')||imagePath.includes('?')||imagePath.includes('#')||imagePath.includes('\r')||imagePath.includes('\n')||!imagePath.startsWith('img/productos/biblioteca/')))throw Error('Ruta de imagen no válida para «'+name+'».');
      const record={name,category,priceCents,sourceId:idIndex<0?'':String(values[idIndex]||'').trim(),barcode:codeIndex<0?'':String(values[codeIndex]||'').trim(),saleUnit:saleUnit(unitIndex<0?'':values[unitIndex],name,category),imagePath};
      distinct.set(normalizedText(category)+'\u0000'+normalizedText(name),record);
    }
    if(!distinct.size)throw Error('No se han encontrado filas de productos con precio.');
    return Array.from(distinct.values());
  }
  async function readAllWebCatalogRows(table,columns){
    const result=[];
    for(let start=0;;start+=500){
      const {data,error}=await client.from(table).select(columns).range(start,start+499);
      if(error)throw error;
      result.push(...(data||[]));
      if(!data||data.length<500)break;
    }
    return result;
  }
  async function fetchWebCatalogImportSnapshot(){
    const [products,categories,options]=await Promise.all([
      readAllWebCatalogRows('products','id,name,category,image,base_price_cents,active,sort_order,sale_unit'),
      readAllWebCatalogRows('categories','id,name,tagline,sort_order,active'),
      readAllWebCatalogRows('product_options','id,product_id,label,price_cents,active,sort_order')
    ]);
    return {products,categories,options};
  }
  function webProductSlug(value){
    return normalizedText(value).replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,72)||'producto';
  }
  function buildWebCatalogImportPlan(rows,snapshot){
    const categories=snapshot.categories||[],products=snapshot.products||[],options=snapshot.options||[];
    const categoryById=new Map(categories.map(category=>[String(category.id),category]));
    const categoryByName=new Map(categories.map(category=>[normalizedText(category.name),category]));
    const findCategory=value=>categoryById.get(String(value))||categoryByName.get(normalizedText(value))||categories.find(category=>canonicalCategoryName(category.name)===canonicalCategoryName(value))||null;
    const productById=new Map(products.map(product=>[String(product.id),product]));
    const productsByName=new Map();
    for(const product of products.slice().sort((a,b)=>Number(b.active===true)-Number(a.active===true)||Number(a.sort_order||0)-Number(b.sort_order||0)||compareSpanish(a.id,b.id))){
      const key=normalizedText(product.name);
      if(!productsByName.has(key))productsByName.set(key,[]);
      productsByName.get(key).push(product);
    }
    const optionRows=new Map();
    for(const option of options){
      const key=String(option.product_id);
      if(!optionRows.has(key))optionRows.set(key,[]);
      optionRows.get(key).push(option);
    }
    const usedProductIds=new Set(),knownIds=new Set(products.map(product=>String(product.id)));
    const newCategories=[],pendingCategories=new Map(),planned=[];
    let nextProductOrder=products.reduce((value,product)=>Math.max(value,Number(product.sort_order||0)),0)+1;
    let nextCategoryOrder=categories.reduce((value,category)=>Math.max(value,Number(category.sort_order||0)),0)+10;
    const catalogue=window.PRODUCTOS||[];
    const standardOptionLabels=new Set(['unidad','por unidad','unidad de venta','por kilo','kilo','kg','ud','precio','precio base','a granel','venta']);
    const staticCategoryName=value=>{
      const category=categoryById.get(String(value));
      return canonicalCategoryName(category?.name||value);
    };
    const findExisting=row=>{
      const sourceId=String(row.sourceId||'');
      const idMatch=sourceId?productById.get(sourceId):null;
      if(idMatch&&normalizedText(idMatch.name)===normalizedText(row.name)&&!usedProductIds.has(String(idMatch.id)))return idMatch;
      const named=productsByName.get(normalizedText(row.name))||[];
      const rowCategory=canonicalCategoryName(row.category);
      const sameCategory=named.filter(product=>{
        const currentCategory=categoryById.get(String(product.category));
        return canonicalCategoryName(currentCategory?.name||product.category)===rowCategory||canonicalCategoryName(product.category)===rowCategory;
      }).filter(product=>!usedProductIds.has(String(product.id)));
      if(sameCategory.length)return sameCategory[0];
      const available=named.filter(product=>!usedProductIds.has(String(product.id)));
      return available[0]||null;
    };
    const findStatic=row=>{
      const named=catalogue.filter(product=>normalizedText(product.nombre)===normalizedText(row.name));
      const sameCategory=named.filter(product=>staticCategoryName(product.cat)===canonicalCategoryName(row.category));
      if(sameCategory.length===1)return sameCategory[0];
      return named.length===1?named[0]:null;
    };
    for(const row of rows){
      if(isRetiredCategory(row.category)||isRetiredCategory(row.name))continue;
      const categoryKey=canonicalCategoryName(row.category);
      let categoryRecord=findCategory(row.category);
      if(!categoryRecord){
        categoryRecord=pendingCategories.get(categoryKey);
        if(!categoryRecord){
          let id=webProductSlug(row.category),suffix=2;
          while(categoryById.has(id)||categories.some(item=>String(item.id)===id)||newCategories.some(item=>item.id===id))id=webProductSlug(row.category)+'-'+suffix++;
          categoryRecord={id,name:row.category,tagline:'',sort_order:nextCategoryOrder,active:true};
          nextCategoryOrder+=10;newCategories.push(categoryRecord);pendingCategories.set(categoryKey,categoryRecord);categoryById.set(id,categoryRecord);
        }
      }
      const existing=findExisting(row);
      if(existing){
        usedProductIds.add(String(existing.id));
        const staticMatch=findStatic(row);
        const allOptions=optionRows.get(String(existing.id))||[];
        const activeOptions=allOptions.filter(option=>option.active===true);
        let optionsToUpdate=[],reactivateOption=null,addDefaultOption=activeOptions.length===0,ambiguousOptions=false;
        if(!activeOptions.length){reactivateOption=allOptions.find(option=>standardOptionLabels.has(normalizedText(option.label)))||null;if(reactivateOption)addDefaultOption=false;}
        if(activeOptions.length===1)optionsToUpdate=activeOptions;
        else if(activeOptions.length>1){
          const uniquePrices=new Set(activeOptions.map(option=>Number(option.price_cents)));
          if(uniquePrices.size===1)optionsToUpdate=activeOptions;
          else{
            const base=activeOptions.find(option=>standardOptionLabels.has(normalizedText(option.label)));
            if(base)optionsToUpdate=[base];else ambiguousOptions=true;
          }
        }
        planned.push({kind:'update',row,existing,category:categoryRecord,optionsToUpdate,reactivateOption,addDefaultOption,ambiguousOptions,staticMatch});
        continue;
      }
      const staticMatch=findStatic(row);
      let id=staticMatch&&staticMatch.id&&!knownIds.has(String(staticMatch.id))?String(staticMatch.id):'mostrador-'+webProductSlug(row.category)+'-'+webProductSlug(row.name);
      id=id.slice(0,150);
      const baseId=id;let suffix=2;
      while(knownIds.has(id))id=(baseId.slice(0,140)+'-'+suffix++);
      knownIds.add(id);
      const product={
        id,name:row.name,description:'',category:categoryRecord.id,
        image:row.imagePath||staticMatch?.imagenBiblioteca||null,base_price_cents:row.priceCents,
        sale_unit:row.saleUnit,active:true,sort_order:nextProductOrder++
      };
      planned.push({kind:'insert',row,product,category:categoryRecord,staticMatch});
    }
    const newProductCount=planned.filter(item=>item.kind==='insert').length;
    const updateCount=planned.filter(item=>item.kind==='update').length;
    const ambiguousOptionCount=planned.filter(item=>item.ambiguousOptions).length;
    const extraProducts=products.filter(product=>!usedProductIds.has(String(product.id)));
    const categoryUpdates=[...new Map(planned.map(item=>item.category).filter(category=>category&&!category.active).map(category=>[String(category.id),category])).values()];
    return {rows:planned,newCategories,categoryUpdates,extraProducts,newProductCount,updateCount,ambiguousOptionCount,sourceRowCount:rows.length};
  }
  $('catalogCsvFile').addEventListener('change',()=>{
    pendingWebCatalogImport=null;$('importCatalogCsv').disabled=true;$('catalogCsvPreview').textContent='';
    status('catalogCsvStatus','');
  });
  $('catalogCsvHideUnlisted').addEventListener('change',()=>{
    pendingWebCatalogImport=null;$('importCatalogCsv').disabled=true;$('catalogCsvPreview').textContent='';
    status('catalogCsvStatus','Vuelve a revisar el CSV para aplicar esta opción.');
  });
  $('reviewCatalogCsv').addEventListener('click',async()=>{
    const file=$('catalogCsvFile').files?.[0];
    if(!file){status('catalogCsvStatus','Selecciona primero el CSV exportado desde Mostrador.');return}
    const button=$('reviewCatalogCsv');button.disabled=true;status('catalogCsvStatus','Revisando el archivo…');
    try{
      const bytes=await file.arrayBuffer();let raw=new TextDecoder('utf-8').decode(bytes);
      if(raw.includes('\uFFFD'))raw=new TextDecoder('windows-1252').decode(bytes);
      const rows=parseWebCatalogCsvText(raw.replace(/^\uFEFF/,''));
      const plan=buildWebCatalogImportPlan(rows,await fetchWebCatalogImportSnapshot());
      pendingWebCatalogImport={rows,fileName:file.name,replaceCatalog:$('catalogCsvHideUnlisted').checked};
      const sample=plan.extraProducts.slice(0,8).map(product=>product.name).join(', ');
      const hiddenPreview=pendingWebCatalogImport.replaceCatalog
        ?(plan.extraProducts.length
          ?' Se ocultarán '+plan.extraProducts.length+' productos que no aparecen en el CSV'+(sample?' (por ejemplo: '+sample+(plan.extraProducts.length>8?'…':'')+').' : '.')
          :' No hay productos fuera del CSV.')+' Se podrán reactivar desde el panel.'
        :'';
      $('catalogCsvPreview').textContent=rows.length+' productos: '+plan.updateCount+' existentes, '+plan.newProductCount+' nuevos, '+plan.newCategories.length+' categorías nuevas.'+hiddenPreview+(plan.ambiguousOptionCount?' '+plan.ambiguousOptionCount+' productos tienen varias opciones con precios distintos; se conservarán para revisión.':'');
      $('importCatalogCsv').disabled=false;status('catalogCsvStatus','Archivo revisado: '+file.name+'.');
    }catch(error){pendingWebCatalogImport=null;$('importCatalogCsv').disabled=true;status('catalogCsvStatus','No se pudo revisar: '+(error.message||String(error)))}
    finally{button.disabled=false}
  });
  async function applyWebCatalogImport(plan,hideUnlisted){
    for(const category of plan.newCategories){
      const {error}=await client.from('categories').insert(category);
      if(error)throw Error('No se pudo crear la categoría «'+category.name+'»: '+error.message);
    }
    for(const category of plan.categoryUpdates||[]){
      const {error}=await client.from('categories').update({active:true}).eq('id',category.id);
      if(error)throw Error('No se pudo activar la categoría «'+category.name+'»: '+error.message);
    }
    let added=0,updated=0,hidden=0,failed=0;const failures=[];
    const operations=plan.rows;
    for(let start=0;start<operations.length;start+=5){
      const batch=operations.slice(start,start+5);
      await Promise.all(batch.map(async item=>{
        try{
          if(item.kind==='insert'){
            const {error}=await client.from('products').insert(item.product);
            if(error)throw error;
            const label=item.row.saleUnit==='kg'?'Por kilo':'Unidad';
            const {error:optionError}=await client.from('product_options').insert({product_id:item.product.id,label,price_cents:item.row.priceCents,active:true,sort_order:0});
            if(optionError)throw optionError;
            added++;
          }else{
            const productPatch={base_price_cents:item.row.priceCents,sale_unit:item.row.saleUnit,active:true,category:item.category.id};
            if(!item.existing.image)productPatch.image=item.row.imagePath||item.staticMatch?.imagenBiblioteca||null;
            const {error}=await client.from('products').update(productPatch).eq('id',item.existing.id);
            if(error)throw error;
            for(const option of item.optionsToUpdate){
              const {error:optionError}=await client.from('product_options').update({price_cents:item.row.priceCents}).eq('id',option.id);
              if(optionError)throw optionError;
            }
            if(item.reactivateOption){
              const {error:optionError}=await client.from('product_options').update({price_cents:item.row.priceCents,active:true}).eq('id',item.reactivateOption.id);
              if(optionError)throw optionError;
            }
            if(item.addDefaultOption){
              const label=item.row.saleUnit==='kg'?'Por kilo':'Unidad';
              const {error:optionError}=await client.from('product_options').insert({product_id:item.existing.id,label,price_cents:item.row.priceCents,active:true,sort_order:0});
              if(optionError)throw optionError;
            }
            updated++;
          }
        }catch(error){failed++;failures.push(item.row.name+': '+(error.message||String(error)))}
      }));
    }
    if(hideUnlisted){
      const extras=plan.extraProducts||[];
      for(let start=0;start<extras.length;start+=50){
        const batch=extras.slice(start,start+50);
        const {error}=await client.from('products').update({active:false}).in('id',batch.map(product=>product.id));
        if(error){failed+=batch.length;failures.push('No se pudieron ocultar '+batch.length+' productos: '+error.message)}
        else hidden+=batch.length;
      }
    }
    await loadProducts();
    return {added,updated,hidden,failed,failures,ambiguous:plan.ambiguousOptionCount};
  }
  $('importCatalogCsv').addEventListener('click',async()=>{
    if(!pendingWebCatalogImport)return;
    const button=$('importCatalogCsv'),review=$('reviewCatalogCsv');
    button.disabled=review.disabled=true;status('catalogCsvStatus','Comprobando el catálogo actual…');
    try{
      const snapshot=await fetchWebCatalogImportSnapshot();
      const plan=buildWebCatalogImportPlan(pendingWebCatalogImport.rows,snapshot);
      const hideUnlisted=pendingWebCatalogImport.replaceCatalog;
      const message='Se importarán '+plan.updateCount+' productos existentes y '+plan.newProductCount+' nuevos.'+(hideUnlisted?' Se ocultarán '+plan.extraProducts.length+' productos que no aparecen en el CSV.':'')+' Las fotos existentes se conservan y las opciones con precios distintos no se modifican. ¿Continuar?';
      if(!confirm(message)){status('catalogCsvStatus','Importación cancelada.');return}
      status('catalogCsvStatus','Actualizando precios y productos…');
      const result=await applyWebCatalogImport(plan,hideUnlisted);
      pendingWebCatalogImport=null;$('importCatalogCsv').disabled=true;
      $('catalogCsvPreview').textContent='';
      $('catalogCsvFile').value='';
      status('catalogCsvStatus','Importación terminada: '+result.updated+' productos actualizados, '+result.added+' nuevos'+(result.hidden?' y '+result.hidden+' productos ocultos':'')+', '+result.failed+' errores.'+(result.ambiguous?' · '+result.ambiguous+' con varias opciones de precios conservadas para revisión.':'')+(result.failures.length?' '+result.failures.slice(0,3).join(' | '):''));
    }catch(error){status('catalogCsvStatus','La importación quedó incompleta: '+(error.message||String(error)))}
    finally{button.disabled=!pendingWebCatalogImport;review.disabled=false}
  });

  function applyCategoryProductSearch(section,query){
   if(!section)return;
   const needle=normalizedText(query);
   const products=Array.from(section.querySelectorAll('.product-unified'));
   let visible=0;
   products.forEach(product=>{
     const matches=!needle||normalizedText(product.textContent).includes(needle);
     product.hidden=!matches;
     if(matches)visible++;
   });
   const empty=section.querySelector('[data-category-search-empty]');
   if(empty)empty.hidden=visible!==0;
   const count=section.querySelector('[data-category-search-count]');
   if(count)count.textContent=needle?visible+' de '+products.length+' productos':products.length+' productos';
  }

  $('products').addEventListener('input',e=>{
   const search=e.target.closest('[data-category-search]');
   if(!search)return;
   const section=search.closest('.category-section');
   if(search.value.trim())section.open=true;
   applyCategoryProductSearch(section,search.value);
  });

  async function loadProducts(){
   const previousCategorySearches=new Map(Array.from(document.querySelectorAll('[data-category-search]')).map(input=>[String(input.dataset.categorySearch),String(input.value||'')]));
   const openOptionPanels=new Set(Array.from(document.querySelectorAll('.options-details[open]')).map(el=>el.dataset.productOptions));
   status('adminStatus','Cargando productos…');
   let {data:products,error}=await client.from('products').select('id,name,description,category,image,base_price_cents,active,sort_order,sale_unit,preparations').order('sort_order');
   if(products){
     const {data:categoryRecords,error:categoryLookupError}=await client.from('categories').select('id,name');
     if(categoryLookupError){status('adminStatus','No se pudieron verificar categorías: '+categoryLookupError.message);return}
     const categoryLookup=new Map((categoryRecords||[]).map(c=>[String(c.id),c.name]));
     products=products.filter(p=>!isRetiredProduct(p,categoryLookup));
     const excludedCategories=['caza','casqueria','vaca-buey','vaca buey','vaca y buey'];
     const normalizeCategory=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
     products=products.filter(product=>!excludedCategories.includes(normalizeCategory(product.category)));
   }
   if(error){status('adminStatus','No se pudieron cargar los productos: '+error.message);return}
   if(!products || !products.length){
     $('emptyNotice').hidden=false;
     $('products').innerHTML='';
     status('adminStatus','');
     await loadCategoriesEditor();
      return;
   }
   $('emptyNotice').hidden=true;
   const catalogue=(window.PRODUCTOS||[]);
   // El panel solo administra el catálogo vigente; los productos históricos de Supabase
   // se conservan en la base de datos, pero no deben crear categorías repetidas.
   // Mostrar TODOS los productos de Supabase, también los nuevos o renombrados.
   if(!products.length){
     $('emptyNotice').hidden=false;
     $('products').innerHTML='';
     status('adminStatus','No hay productos del catálogo actual para mostrar.');
     return;
   }
   const {data:databaseCategories,error:categoryError}=await client.from('categories').select('id,name,tagline,sort_order,active').order('sort_order');
   if(categoryError){status('adminStatus','No se pudieron cargar categorías: '+categoryError.message);return}
   const categoryMeta={
     salado:{name:'Salado',icon:'🧂',color:'#80612a',bg:'#f8f4e8'},
     precocinados:{name:'Precocinados',icon:'🍗',color:'#9a4b28',bg:'#fbf0e8'},
     cerdo:{name:'Cerdo',icon:'🐖',color:'#8a4d36',bg:'#fbf1ed'},
     ternera:{name:'Ternera',icon:'🥩',color:'#7b2e20',bg:'#f8f0e9'},
     iberico:{name:'Cerdo ibérico',icon:'🐖',color:'#70402f',bg:'#f8efeb'},
     pollo:{name:'Pollo',icon:'🐔',color:'#8a6b20',bg:'#fbf7e9'},
     gallina:{name:'Gallina',icon:'🐓',color:'#766044',bg:'#f5f1e9'},
     pavo:{name:'Pavo',icon:'🦃',color:'#80612a',bg:'#f8f4e8'},
     bebidas:{name:'Refrescos y bebidas',icon:'🥤',color:'#356b83',bg:'#edf5f8'}
   };
   (databaseCategories||[]).filter(c=>!isRetiredCategory(c.id)&&!isRetiredCategory(c.name)).forEach(c=>{categoryMeta[c.id]={...(categoryMeta[c.id]||{color:'#765c4d',bg:'#f7f2ec'}),name:c.name,icon:categoryIconFor(c.id,c.name),tagline:c.tagline,active:c.active};});
   products.forEach(p=>{if(!categoryMeta[p.category])categoryMeta[p.category]={name:p.category||'Sin categoría',icon:categoryIconFor(p.category,p.category),color:'#765c4d',bg:'#f7f2ec'};});
   const categoryEntries=Object.entries(categoryMeta).sort(([,a],[,b])=>compareSpanish(a.name,b.name));
   const categoryOrder=new Map(categoryEntries.map(([id],index)=>[id,index]));
   const categoryOptions=categoryEntries.map(([id,c])=>'<option value="'+escapeHtml(id)+'">'+escapeHtml(c.name)+'</option>').join('');
   // El panel presenta categorías y productos por orden alfabético.
   const catalogueById=new Map(catalogue.map(item=>[String(item.id),item]));
   products.sort((a,b)=>{
     const ca=categoryOrder.get(a.category||'')??Number.MAX_SAFE_INTEGER;
     const cb=categoryOrder.get(b.category||'')??Number.MAX_SAFE_INTEGER;
     if(ca!==cb)return ca-cb;
     return compareSpanish(a.name,b.name)||Number(a.sort_order||0)-Number(b.sort_order||0);
   });

   const {data:options,error:optError}=await client.from('product_options').select('id,product_id,label,image,show_image,price_cents,active,sort_order').order('sort_order');
   if(optError){status('adminStatus','No se pudieron cargar las opciones: '+optError.message);return}

   const optionRows=options||[];
   const previousCategorySections=Array.from(document.querySelectorAll('.category-section'));
   const openCategoryPanels=new Set(previousCategorySections.filter(el=>el.open).map(el=>el.dataset.categorySection));
   const hadCategoryPanels=previousCategorySections.length>0;
   // Categorías retiradas de la vista del panel a petición del propietario.
   // No se borran registros ni productos de Supabase.
   const categoriasOcultas=new Set([
     'charcuteria y quesos','cordero y cabrito','despensa y complementos',
     'elaborados de la casa','pollo y aves','vacuno y ternera'
   ]);
   const normalizarCategoria=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
   const groupedProducts=categoryEntries.map(([categoryKey])=>categoryKey).filter(categoryKey=>
     !categoriasOcultas.has(normalizarCategoria(categoryMeta[categoryKey].name))
   ).map(categoryKey=>({
     key:categoryKey,
     meta:categoryMeta[categoryKey],
     items:products.filter(p=>p.category===categoryKey)
   })).filter(group=>group.items.length>0);

   $('products').innerHTML=groupedProducts.map(group=>{
     const categoryProducts=group.items.map(p=>{
       const cp=catalogue.find(item=>String(item.id)===String(p.id))||catalogue.find(item=>imageSlug(item.nombre)===imageSlug(p.name));
       const imagePath=p.image||cp?.imagenBiblioteca||window.RODRI_IMAGE_FOR_NAME?.(p.name)||'';
       const productImage=imagePublicUrl(imagePath);
       const opts=optionRows.filter(o=>String(o.product_id)===String(p.id));
       const missing=(cp?.opciones||[]).filter(label=>!opts.some(o=>String(o.label).trim().toLocaleLowerCase('es')===String(label).trim().toLocaleLowerCase('es')));
       const saved=opts.map(o=>optionMarkup(o,p)).join('');
       const pending=missing.map(label=>'<div class="option-item pending-option"><div class="option-heading"><div class="option-name">'+escapeHtml(label)+'</div><span class="option-state">Pendiente</span></div><div class="add-option-row"><input inputmode="decimal" placeholder="Precio (€)" aria-label="Precio para '+escapeHtml(label)+'" data-pending-price="'+p.id+'" data-pending-label="'+escapeHtml(label)+'"><button class="icon-button" title="Añadir opción" aria-label="Añadir opción" data-add-catalogue-option="'+p.id+'" data-option-label="'+escapeHtml(label)+'">➕</button></div></div>').join('');
       const prepValues=Array.isArray(p.preparations)?p.preparations:[];
       const prepEditor='<div class="options-content" style="padding:10px 0"><label>Tipo de venta<select data-sale-unit="'+p.id+'"><option value="">Sin definir</option><option value="kg"'+(p.sale_unit==='kg'?' selected':'')+'>Por kilo</option><option value="ud"'+(p.sale_unit==='ud'?' selected':'')+'>Por unidad</option></select></label><label style="display:block;margin-top:8px">Preparaciones gratuitas (una por línea)<textarea rows="3" data-preparations="'+p.id+'" placeholder="Filetes finos&#10;Filetes gruesos&#10;En dados">'+escapeHtml(prepValues.join('\n'))+'</textarea></label><button type="button" class="secondary" data-save-product-settings="'+p.id+'">Guardar venta y preparaciones</button></div>';
       const fallbackProductImage=imagePublicUrl(window.RODRI_IMAGE_FOR_NAME?.(p.name));
       return '<article class="product product-unified"><div class="product-head"><div style="display:flex;align-items:center;gap:12px;min-width:0"><div class="admin-product-thumb" style="width:86px;height:86px;flex:0 0 86px;border-radius:10px;background:#f2eee9;overflow:hidden;display:grid;place-items:center">'+(productImage?'<img loading="lazy" src="'+escapeHtml(productImage)+'" data-admin-image-fallback="'+escapeHtml(fallbackProductImage)+'" alt="Foto de '+escapeHtml(p.name)+'" style="width:100%;height:100%;object-fit:contain">':'<span style="font-size:11px;text-align:center;padding:5px">Sin imagen</span>')+'</div><div><div class="product-name">'+escapeHtml(p.name)+'</div><div class="category">'+escapeHtml(p.category||group.meta.name)+(p.active?'':' · Inactivo')+'</div></div></div><div class="product-head-controls"><label class="product-active-label" title="Mostrar u ocultar producto en la tienda"><span>Activo</span><input type="checkbox" data-product-active="'+escapeHtml(p.id)+'"'+(p.active?' checked':'')+' aria-label="Activar o desactivar '+escapeHtml(p.name)+'"></label><button type="button" class="image-action product-image-action" data-image-product="'+escapeHtml(p.id)+'" data-image-category="'+escapeHtml(cp?.cat||p.category||'otros')+'" data-image-product-slug="'+escapeHtml(cp?.id||p.name||p.id)+'" data-image-path="'+escapeHtml(imagePath)+'" title="Gestionar imagen principal" aria-label="Gestionar imagen principal de '+escapeHtml(p.name)+'">📷 Imagen</button></div></div>'+ 
         '<details class="product-settings"><summary>Editar ficha del producto</summary><div class="options-content"><label>Nombre<input data-product-name="'+escapeHtml(p.id)+'" value="'+escapeHtml(p.name)+'"></label><label>Descripción<textarea rows="2" data-product-description="'+escapeHtml(p.id)+'">'+escapeHtml(p.description||'')+'</textarea></label><label>Categoría<select data-product-category="'+escapeHtml(p.id)+'">'+categoryOptions.replace('value="'+escapeHtml(p.category)+'"','value="'+escapeHtml(p.category)+'" selected')+'</select></label><label>Precio base (€)<input inputmode="decimal" data-product-base="'+escapeHtml(p.id)+'" value="'+(p.base_price_cents==null?'':(Number(p.base_price_cents)/100).toFixed(2))+'"></label><label>Orden<input type="number" data-product-order="'+escapeHtml(p.id)+'" value="'+Number(p.sort_order||0)+'"></label><button type="button" class="secondary" data-save-product-details="'+escapeHtml(p.id)+'">Guardar ficha</button><button type="button" data-delete-product="'+escapeHtml(p.id)+'" style="background:#9c2929;margin-left:8px">Eliminar producto</button></div></details>'+ 
         '<details class="options-details" data-product-options="'+p.id+'"'+(openOptionPanels.has(String(p.id))?' open':'')+'><summary>'+(group.key==='bebidas'?'Variedades y formatos':'Preparaciones y opciones')+' <span class="muted">'+opts.length+' guardadas · '+missing.length+' pendientes</span></summary><div class="options-content">'+
         '<details class="product-settings"><summary>Venta y preparaciones gratuitas</summary>'+prepEditor+'</details>'+(saved||'')+(pending||'')+
         '<div class="option" style="margin-top:14px;font-weight:700;color:var(--ink)">'+(group.key==='bebidas'?'Añadir variedad y formato':'Añadir preparación u opción')+'</div><div class="add-option-row"><label class="sr-only" for="new-label-'+p.id+'">Nombre opción</label><input id="new-label-'+p.id+'" placeholder="'+(group.key==='bebidas'?'Ej. Fanta naranja · botella 1,5 L':'Nombre de la opción')+'"><label class="sr-only" for="new-price-'+p.id+'">Precio (€)</label><input id="new-price-'+p.id+'" inputmode="decimal" placeholder="Precio (€)"><button class="icon-button" aria-label="Añadir opción" data-add-option="'+p.id+'">➕</button></div></div></details></article>';
     }).join('');
     const searchValue=previousCategorySearches.get(String(group.key))||'';
     const sectionOpen=(hadCategoryPanels&&openCategoryPanels.has(String(group.key)))||!!searchValue.trim();
     const categoryLabel='Buscar productos en '+group.meta.name;
     return '<details class="category-section" data-category-section="'+escapeHtml(group.key)+'"'+(sectionOpen?' open':'')+'><summary class="category-test" style="--cat-color:'+group.meta.color+';--cat-bg:'+group.meta.bg+'"><h2><span class="category-icon" aria-hidden="true">'+group.meta.icon+'</span> '+escapeHtml(group.meta.name)+'</h2><p>Gestiona aquí todos los productos y sus opciones</p></summary><div class="category-filter"><label class="sr-only" for="category-search-'+escapeHtml(group.key)+'">'+escapeHtml(categoryLabel)+'</label><input id="category-search-'+escapeHtml(group.key)+'" type="search" data-category-search="'+escapeHtml(group.key)+'" value="'+escapeHtml(searchValue)+'" placeholder="Buscar producto en '+escapeHtml(group.meta.name)+'" autocomplete="off"><span data-category-search-count>'+group.items.length+' productos</span></div><p class="category-search-empty" data-category-search-empty hidden>No hay productos que coincidan en esta categoría.</p>'+categoryProducts+'<div class="category-close-row"><button type="button" class="secondary" data-close-category>Cerrar categoría</button></div></details>';
   }).join('');
   document.querySelectorAll('.category-section').forEach(section=>applyCategoryProductSearch(section,section.querySelector('[data-category-search]')?.value||''));
   status('adminStatus',products.length+' productos cargados.');
   await loadCategoriesEditor();

 }

 function optionMarkup(o,p){
   return '<div class="option-item"><div class="option-heading"><div class="option-name">'+escapeHtml(o.label)+'</div><button type="button" class="image-action" data-image-option="'+escapeHtml(o.id)+'" data-image-category="'+escapeHtml(((window.PRODUCTOS||[]).find(x=>String(x.id)===String(p.id))||(window.PRODUCTOS||[]).find(x=>imageSlug(x.nombre)===imageSlug(p.name)))?.cat||p.category||'otros')+'" data-image-product-slug="'+escapeHtml(((window.PRODUCTOS||[]).find(x=>String(x.id)===String(p.id))||(window.PRODUCTOS||[]).find(x=>imageSlug(x.nombre)===imageSlug(p.name)))?.id||p.name||p.id)+'" data-image-option-slug="'+escapeHtml(o.label)+'" data-image-path="'+escapeHtml(o.image||'')+'" data-show-image="'+(o.show_image!==false?'true':'false')+'" title="Gestionar imagen de '+escapeHtml(o.label)+'" aria-label="Gestionar imagen de '+escapeHtml(o.label)+'">📷</button><button class="option-toggle'+(o.active?'':' is-off')+'" data-toggle-option="'+o.id+'" data-next-active="'+(o.active?'false':'true')+'" title="'+(o.active?'Desactivar':'Activar')+'" aria-label="'+(o.active?'Desactivar':'Activar')+'">'+(o.active?'ON':'OFF')+'</button></div><div class="option-state">'+(o.active?'Activo':'Inactivo')+(o.image?' · Tiene imagen':' · Usa imagen principal')+'</div><div class="price-row"><label class="sr-only" for="opt-'+o.id+'">Precio (€)</label><input id="opt-'+o.id+'" inputmode="decimal" value="'+(Number(o.price_cents||0)/100).toFixed(2)+'"><button class="save-icon" data-save-option="'+o.id+'" title="Guardar" aria-label="Guardar">💾</button><button class="secondary" data-delete-option="'+o.id+'" aria-label="Eliminar opción">×</button></div></div>';
 }

 function escapeHtml(v){
   return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 }

 $('login').addEventListener('click',async()=>{
   const button=$('login');
   button.disabled=true;
   status('loginStatus','Conectando con Supabase…');
   try {
     const {data,error}=await client.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
     if(error){status('loginStatus','No se pudo iniciar sesión: '+error.message);return}
     status('loginStatus','Acceso correcto. Comprobando autorización…');
     await showSession(data.session);
   } catch(err) {
     status('loginStatus','Error de conexión: '+(err?.message||String(err)));
   } finally {
     button.disabled=false;
   }
 });

 $('logout').addEventListener('click',async()=>{
   await client.auth.signOut();
   location.reload();
 });


 let imageTarget=null;
 let selectedImageFile=null;
 let selectedLibraryPath='';
 let originalImageFile=null;
 let originalImageUrl='';
 let imagePreviewVersion=0;

 function managedStoragePath(path){
   return typeof path==='string' && /^(products|options)\//.test(path);
 }
 function imagePublicUrl(path){
   if(!path)return '';
   if(/^https?:\/\//i.test(path))return path;
   if(String(path).startsWith('img/'))return path;
   if(managedStoragePath(path))return client.storage.from('product-images').getPublicUrl(path).data.publicUrl;
   return 'img/productos/'+String(path).replace(/^\/+/, '')+'.jpg';
 }
 function imageSlug(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'imagen'}
 function fileBase64(file){return file.arrayBuffer().then(buffer=>{const bytes=new Uint8Array(buffer);let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(binary)})}
 function updateImageToggleText(){
   const toggle=$('imageShowToggle');
   $('imageShowToggleText').textContent=toggle.checked
     ?'Mostrar imagen específica'
     :'Mostrar imagen principal';
 }
 function openImageEditor(target){
   imageTarget=target;
   selectedImageFile=null;
   selectedLibraryPath='';
   originalImageFile=null;
   originalImageUrl='';
   imagePreviewVersion++;
   document.querySelector('input[name="imageFit"][value="contain"]').checked=true;
   $('imageFile').value='';
   $('imageCamera').value='';
   $('imageStatus').textContent='';
   $('imageDialogTitle').textContent=target.kind==='product'?'Imagen principal · '+target.name:'Imagen · '+target.name;
   $('imageToggleRow').hidden=target.kind!=='option';
   $('imageShowToggle').checked=target.showImage!==false;
   updateImageToggleText();
   const previewUrl=imagePublicUrl(target.path);
   $('imagePreview').hidden=!previewUrl;
   if(previewUrl){$('imagePreview').src=previewUrl;originalImageUrl=previewUrl;}
   else{$('imagePreview').removeAttribute('src');originalImageUrl='';}
   $('imageCurrent').textContent=target.path?'Imagen asignada. Puedes sustituirla o quitarla.':'Todavía no hay una imagen propia asignada.';
   $('imageRemove').hidden=!target.path;
   $('imageDialog').showModal();
 }
 async function renderSelectedImage(){
   if(!originalImageFile&&!originalImageUrl)return;
   const version=++imagePreviewVersion;
   const mode=document.querySelector('input[name="imageFit"]:checked')?.value||'contain';
   selectedImageFile=null;
   $('imageSave').disabled=true;
   status('imageStatus','Preparando fotografía JPG…');
   try{
     const filename=originalImageFile?.name||selectedLibraryPath.split('/').pop()||'imagen-actual.jpg';
     const jpg=originalImageFile
       ?await RodriImages.toJpeg(originalImageFile,{product:true,fit:mode})
       :await RodriImages.urlToJpeg(originalImageUrl,filename,{product:true,fit:mode});
     if(version!==imagePreviewVersion)return;
     selectedImageFile=jpg;
     if($('imagePreview').src.startsWith('blob:'))URL.revokeObjectURL($('imagePreview').src);
     $('imagePreview').src=URL.createObjectURL(jpg);
     $('imagePreview').hidden=false;
     $('imageCurrent').textContent='JPG preparado ('+Math.ceil(jpg.size/1024)+' KB).';
     status('imageStatus','Fotografía preparada. Pulsa «Guardar imagen».');
   }catch(error){
     if(version!==imagePreviewVersion)return;
     selectedImageFile=null;
     status('imageStatus','No se pudo preparar la fotografía: '+(error?.message||String(error)));
   }finally{
     if(version===imagePreviewVersion)$('imageSave').disabled=false;
   }
 }
 function handleSelectedImage(file,inputId){
   if(!file)return;
   $(inputId).value='';
   selectedImageFile=null;
   selectedLibraryPath='';
   originalImageFile=file;
   originalImageUrl='';
   try{RodriImages.validate(file)}
   catch(error){
     originalImageFile=null;
     status('imageStatus',error.message);
     return;
   }
   renderSelectedImage();
 }

 const GITHUB_PAGES_BASE='https://carniceriarodri.github.io/';
 let currentLibraryFolder='';
 let uploadLibraryFolder='';
 function folderSlug(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'');}
 function libraryPath(folder=currentLibraryFolder){return 'img/productos/biblioteca/'+(folder?folder+'/':'');}
 function libraryImageUrl(path){return GITHUB_PAGES_BASE+path.split('/').map(encodeURIComponent).join('/');}
 function updateLibraryPaths(){
   $('imageLibraryPath').textContent=libraryPath(currentLibraryFolder);
   $('libraryUploadPath').textContent=libraryPath(uploadLibraryFolder);
 }
 async function functionErrorMessage(error){
   let detail=error?.message||'Error desconocido';
   const response=error?.context;
   const code=response?.status;
   try{
     if(response&&typeof response.clone==='function'){
       const payload=await response.clone().json();
       if(payload?.error)detail=payload.error;
       else if(payload?.message)detail=payload.message;
     }
   }catch(_){}
   if(navigator.onLine===false)return 'Sin conexión a Internet. Comprueba Wi-Fi o datos móviles.';
   if(code===401||code===403)return 'Sesión caducada o sin permisos: '+detail;
   if(code===413)return 'Archivo demasiado grande para el servidor.';
   if(code===429)return 'Demasiadas peticiones. Espera unos segundos y reintenta.';
   if(/failed to fetch|networkerror|network request failed|fetch failed/i.test(detail))
     return 'Fallo de conexión con el servidor. Comprueba Internet e inténtalo de nuevo.';
   return detail;
 }
 async function uploadProcessedJpg(file,details){
   if(navigator.onLine===false)throw Error('Sin conexión a Internet.');
   if(file.type!=='image/jpeg'||!file.size||file.size>RodriImages.UPLOAD_LIMIT)
     throw Error('La imagen JPG preparada no cumple el máximo de 5 MB.');
   const {data,error}=await client.functions.invoke('github-images',{body:{
     action:'upload',...details,fileName:file.name,contentType:'image/jpeg',contentBase64:await fileBase64(file)
   }});
   if(error)throw Error(await functionErrorMessage(error));
   if(data?.error)throw Error(data.error);
   if(!data?.path)throw Error('El servidor no confirmó la subida. Comprueba la biblioteca antes de repetirla.');
   return data.path;
 }
 async function listLibraryFolder(folder){
   const {data,error}=await client.functions.invoke('github-images',{body:{action:'list-folder',folder}});
   if(error){
     let detail=error.message||'Error al consultar la biblioteca.';
     try{const context=error.context;if(context&&typeof context.json==='function'){const body=await context.json();if(body?.error)detail=body.error;}}catch(_){}
     throw new Error(detail);
   }
   if(data?.error)throw new Error(data.error);
   return Array.isArray(data?.entries)?data.entries:[];
 }
 async function loadImageLibrary(folder=currentLibraryFolder){
   currentLibraryFolder=folder;updateLibraryPaths();
   const grid=$('imageLibraryGrid');grid.innerHTML='';status('imageLibraryStatus','Cargando biblioteca…');
   try{
     const entries=await listLibraryFolder(folder);
     const folders=entries.filter(entry=>entry.type==='dir');
     const images=entries.filter(file=>file.type==='file'&&/\.(jpe?g|png|webp)$/i.test(file.name));
     folders.sort((a,b)=>a.name.localeCompare(b.name,'es'));images.sort((a,b)=>b.name.localeCompare(a.name));
     if(folder){
       const up=document.createElement('button');up.type='button';up.className='secondary';up.textContent='↑ Subir un nivel';
       up.addEventListener('click',()=>loadImageLibrary(folder.includes('/')?folder.slice(0,folder.lastIndexOf('/')):''));
       grid.append(up);
     }
     folders.forEach(dir=>{
       const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='📁 '+dir.name;
       button.style.cssText='padding:10px;min-width:0;text-align:left';
       button.addEventListener('click',()=>loadImageLibrary(folder?folder+'/'+folderSlug(dir.name):folderSlug(dir.name)));
       grid.append(button);
     });
     for(const file of images){
       const card=document.createElement('button');card.type='button';card.className='secondary';card.style.cssText='padding:6px;min-width:0;background:#f8f6f2;color:var(--ink);border:1px solid var(--line)';
       const img=document.createElement('img');img.src=libraryImageUrl(file.path)+'?v='+encodeURIComponent(file.sha||'');img.alt=file.name;img.loading='lazy';img.style.cssText='display:block;width:100%;height:86px;object-fit:contain;background:white;border-radius:6px';
       const name=document.createElement('span');name.textContent=file.name;name.style.cssText='display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;margin-top:4px';card.append(img,name);
       card.addEventListener('click',()=>{selectedLibraryPath=file.path;selectedImageFile=null;originalImageFile=null;originalImageUrl=libraryImageUrl(file.path);$('imagePreview').src=originalImageUrl;$('imagePreview').hidden=false;$('imageCurrent').textContent='Imagen seleccionada de la biblioteca. Pulsa «Guardar imagen» para asignarla.';status('imageStatus','Imagen de la biblioteca seleccionada.');$('imageLibraryPicker').hidden=true;});
       grid.append(card);
     }
     status('imageLibraryStatus',images.length+' imágenes y '+folders.length+' carpetas disponibles.');return images;
   }catch(error){status('imageLibraryStatus','No se pudo cargar la biblioteca: '+(error?.message||String(error)));return [];}
 }
 async function manageLibraryItem(action,entry){
   const isFolder=entry.type==='dir';
   const currentPath=entry.path;
   if(action==='delete'){
     const warning=isFolder
       ?'¿Borrar la carpeta «'+entry.name+'» y TODO su contenido? Esta acción no se puede deshacer.'
       :'¿Borrar la imagen «'+entry.name+'»? Si está asignada a un producto, se quitará también esa asignación.';
     if(!confirm(warning))return;
   }
   let newName='';
   if(action==='rename'){
     newName=prompt(isFolder?'Nuevo nombre de la carpeta:':'Nuevo nombre del archivo (con extensión):',entry.name);
     if(newName===null)return;
     newName=newName.trim();
     if(!newName||newName===entry.name)return;
   }
   const host=$('libraryUploadNavStatus');
   host.textContent=action==='delete'?'Borrando…':'Renombrando…';
   try{
     const {data,error}=await client.functions.invoke('github-images',{body:{
       action:action==='delete'?'delete-item':'rename-item',
       path:currentPath,
       newName
     }});
     if(error)throw error;
     if(data?.error)throw new Error(data.error);
     host.textContent=action==='delete'?'Elemento borrado correctamente.':'Elemento renombrado correctamente.';
     await refreshUploadFolders();
     if(!$('imageLibraryPicker').hidden)await loadImageLibrary(currentLibraryFolder);
   }catch(error){host.textContent='No se pudo '+(action==='delete'?'borrar':'renombrar')+': '+await functionErrorMessage(error);}
 }
 function libraryItemRow(entry){
   const isFolder=entry.type==='dir';
   const row=document.createElement('div');row.className='library-item';
   const open=document.createElement('button');open.type='button';open.className='library-item-open';
   if(isFolder){
     open.textContent='📁 '+entry.name;
     open.addEventListener('click',()=>{uploadLibraryFolder=uploadLibraryFolder?uploadLibraryFolder+'/'+folderSlug(entry.name):folderSlug(entry.name);refreshUploadFolders();});
   }else{
     const img=document.createElement('img');img.className='library-item-thumb';img.src=libraryImageUrl(entry.path)+'?v='+encodeURIComponent(entry.sha||'');img.alt='';img.loading='lazy';
     const name=document.createElement('span');name.className='library-item-name';name.textContent=entry.name;
     open.append(img,name);
   }
   const actions=document.createElement('div');actions.className='library-item-actions';
   const rename=document.createElement('button');rename.type='button';rename.textContent='✏️';rename.title=isFolder?'Renombrar carpeta':'Renombrar archivo';rename.setAttribute('aria-label',rename.title);
   rename.addEventListener('click',()=>manageLibraryItem('rename',entry));
   const remove=document.createElement('button');remove.type='button';remove.textContent='🗑️';remove.title=isFolder?'Borrar carpeta y contenido':'Borrar archivo';remove.setAttribute('aria-label',remove.title);
   remove.addEventListener('click',()=>manageLibraryItem('delete',entry));
   actions.append(rename,remove);row.append(open,actions);return row;
 }
 async function refreshUploadFolders(){
   const host=$('libraryUploadFolders');host.innerHTML='';
   updateLibraryPaths();
   try{
     const entries=await listLibraryFolder(uploadLibraryFolder);
     const folders=entries.filter(entry=>entry.type==='dir').sort((a,b)=>a.name.localeCompare(b.name,'es'));
     const files=entries.filter(entry=>entry.type==='file'&&/\.(jpe?g|png|webp)$/i.test(entry.name)).sort((a,b)=>a.name.localeCompare(b.name,'es'));
     if(uploadLibraryFolder){
       const up=document.createElement('button');up.type='button';up.className='secondary';up.textContent='⬆️ Subir un nivel';
       up.addEventListener('click',()=>{uploadLibraryFolder=uploadLibraryFolder.includes('/')?uploadLibraryFolder.slice(0,uploadLibraryFolder.lastIndexOf('/')):'';refreshUploadFolders();});
       host.append(up);
     }
     folders.forEach(dir=>host.append(libraryItemRow(dir)));
     files.forEach(file=>host.append(libraryItemRow(file)));
     $('libraryUploadNavStatus').textContent=folders.length+' carpetas y '+files.length+' imágenes en esta ubicación. Puedes entrar, renombrar o borrar.';
   }catch(error){$('libraryUploadNavStatus').textContent='No se pudieron cargar las carpetas: '+await functionErrorMessage(error);}
 }
 $('openImageLibrary').addEventListener('click',async()=>{$('imageLibraryPicker').hidden=!$('imageLibraryPicker').hidden;if(!$('imageLibraryPicker').hidden)await loadImageLibrary('');});
 $('refreshImageLibrary').addEventListener('click',()=>loadImageLibrary(currentLibraryFolder));
 $('libraryGoRoot').addEventListener('click',()=>loadImageLibrary(''));
 $('libraryUploadUp').addEventListener('click',()=>{uploadLibraryFolder=uploadLibraryFolder.includes('/')?uploadLibraryFolder.slice(0,uploadLibraryFolder.lastIndexOf('/')):'';refreshUploadFolders();});
 $('libraryUploadRoot').addEventListener('click',()=>{uploadLibraryFolder='';refreshUploadFolders();});
 $('libraryCreateFolderButton').addEventListener('click',async()=>{
   const raw=prompt('Nombre de la nueva carpeta:');
   if(raw===null)return;
   const folder=folderSlug(raw),button=$('libraryCreateFolderButton'),statusEl=$('libraryUploadNavStatus');
   if(!folder||folder.length>80){statusEl.textContent='Escribe un nombre válido de hasta 80 caracteres.';return;}
   button.disabled=true;statusEl.textContent='Creando carpeta…';
   try{
     const {data,error}=await client.functions.invoke('github-images',{body:{action:'create-folder',folder:uploadLibraryFolder?uploadLibraryFolder+'/'+folder:folder}});
     if(error)throw error;
     if(!data?.path)throw new Error('GitHub no confirmó la creación de la carpeta.');
     uploadLibraryFolder=uploadLibraryFolder?uploadLibraryFolder+'/'+folder:folder;
     statusEl.textContent='Carpeta creada correctamente.';
     await refreshUploadFolders();await loadImageLibrary(currentLibraryFolder);
   }catch(error){statusEl.textContent='No se pudo crear la carpeta: '+await functionErrorMessage(error);}
   finally{button.disabled=false;}
 });
 $('libraryUploadButton').addEventListener('click',()=>$('libraryUploadFiles').click());
 $('libraryUploadFolderButton').addEventListener('click',()=>$('libraryUploadFolder').click());
 $('libraryUploadZipButton').addEventListener('click',()=>$('libraryUploadZip').click());
 async function uploadLibraryFiles(files,input,button,preserveFolders){
   if(!files.length)return;
   const statusEl=$('libraryUploadStatus'),baseFolder=uploadLibraryFolder;
   const failed=[],skipped=[];
   let uploaded=0;
   input.disabled=true;button.disabled=true;
   try{
     for(let i=0;i<files.length;i++){
       const file=files[i],name=file.name||'Archivo '+(i+1);
       try{
         RodriImages.validate(file);
         let destination=baseFolder;
         if(preserveFolders){
           const path=String(file.relativeUploadPath||file.webkitRelativePath||file.name).split('/');
           path.pop();
           const nested=path.map(folderSlug).filter(Boolean);
           if(nested.length)destination=[baseFolder,...nested].filter(Boolean).join('/');
         }
         statusEl.textContent='Convirtiendo a JPG '+(i+1)+' de '+files.length+': '+name;
         const jpg=await RodriImages.toJpeg(file);
         statusEl.textContent='Subiendo '+(i+1)+' de '+files.length+': '+jpg.name;
         await uploadProcessedJpg(jpg,{kind:'product',category:'biblioteca',productSlug:destination});
         uploaded++;
       }catch(error){
         const message=error?.message||String(error);
         if(/formato no admitido|está vacío|supera el máximo de 30 MB/i.test(message))
           skipped.push(name+': '+message);
         else failed.push(name+': '+message);
         statusEl.textContent='Procesadas '+(i+1)+' de '+files.length+'. Último error: '+message;
       }
     }
     statusEl.textContent='Proceso terminado: '+uploaded+' imágenes JPG subidas'+
       (failed.length?', '+failed.length+' errores':'')+
       (skipped.length?', '+skipped.length+' archivos omitidos':'')+'.'+
       (failed.length||skipped.length?'\n'+[...failed,...skipped].slice(0,8).join('\n'):'');
   }finally{
     input.disabled=false;button.disabled=false;input.value='';
     try{
       await refreshUploadFolders();
       if(!$('imageLibraryPicker').hidden)await loadImageLibrary(currentLibraryFolder);
     }catch(error){
       statusEl.textContent+='\nNo se pudo actualizar la lista: '+(error?.message||String(error));
     }
   }
 }
 $('libraryUploadFiles').addEventListener('change',async()=>{
   await uploadLibraryFiles(Array.from($('libraryUploadFiles').files||[]),$('libraryUploadFiles'),$('libraryUploadButton'),false);
 });
 $('libraryUploadFolder').addEventListener('change',async()=>{
   await uploadLibraryFiles(Array.from($('libraryUploadFolder').files||[]),$('libraryUploadFolder'),$('libraryUploadFolderButton'),true);
 });
 $('libraryUploadZip').addEventListener('change',async()=>{
   const input=$('libraryUploadZip'),button=$('libraryUploadZipButton'),archive=input.files?.[0];
   if(!archive)return;
   if(!window.JSZip){$('libraryUploadStatus').textContent='No se ha podido cargar el descompresor ZIP. Recarga el panel.';input.value='';return;}
   input.disabled=true;button.disabled=true;
   try{
     $('libraryUploadStatus').textContent='Abriendo archivo ZIP…';
     const zip=await JSZip.loadAsync(archive);
     const entries=Object.values(zip.files).filter(entry=>!entry.dir&&!entry.name.startsWith('__MACOSX/')&&!entry.name.split('/').pop().startsWith('._'));
     const imageEntries=entries.filter(entry=>RodriImages.EXTENSIONS.test(entry.name));
     if(!imageEntries.length)throw new Error('El ZIP no contiene imágenes compatibles.');
     const totalSize=imageEntries.reduce((sum,entry)=>sum+(entry._data?.uncompressedSize||0),0);
     if(totalSize>100*1024*1024)throw new Error('El contenido de imágenes del ZIP supera el límite de 100 MB.');
     const files=[];
     for(let i=0;i<imageEntries.length;i++){
       const entry=imageEntries[i],name=entry.name.split('/').pop();
       $('libraryUploadStatus').textContent='Descomprimiendo '+(i+1)+' de '+imageEntries.length+': '+name;
       const blob=await entry.async('blob');
       const ext=name.split('.').pop().toLowerCase();
       const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',bmp:'image/bmp',avif:'image/avif',heic:'image/heic',heif:'image/heif'};
       const type=types[ext]||'';
       const file=new File([blob],name,{type});
       Object.defineProperty(file,'relativeUploadPath',{value:entry.name});
       files.push(file);
     }
     await uploadLibraryFiles(files,input,button,true);
   }catch(error){
     $('libraryUploadStatus').textContent='No se pudo procesar el ZIP: '+(error?.message||String(error));
   }finally{
     input.disabled=false;button.disabled=false;input.value='';
   }
 });
 refreshUploadFolders();
 $('imageShowToggle').addEventListener('change',updateImageToggleText);
 document.querySelectorAll('input[name="imageFit"]').forEach(input=>input.addEventListener('change',()=>{if(originalImageFile||originalImageUrl)renderSelectedImage();}));
 $('imageFile').addEventListener('change',()=>handleSelectedImage($('imageFile').files?.[0]||null,'imageFile'));
 $('imageCamera').addEventListener('change',()=>handleSelectedImage($('imageCamera').files?.[0]||null,'imageCamera'));
 function closeImageEditor(){
   if($('imagePreview').src.startsWith('blob:'))URL.revokeObjectURL($('imagePreview').src);
   $('imageDialog').close();
   imageTarget=null;
   selectedImageFile=null;
   originalImageFile=null;
   originalImageUrl='';
   selectedLibraryPath='';
   imagePreviewVersion++;
 }
 $('imageClose').addEventListener('click',closeImageEditor);
 $('imageCancel').addEventListener('click',closeImageEditor);
 $('imageDialog').addEventListener('click',e=>{
   if(e.target===$('imageDialog'))closeImageEditor();
 });
 $('imageSave').addEventListener('click',async()=>{
   if(!imageTarget)return;
   const button=$('imageSave');
   button.disabled=true;$('imageRemove').disabled=true;
   status('imageStatus','Guardando fotografía…');
   let githubPath='';
   try{
     const target=imageTarget,changes={};
     if(selectedImageFile){
       githubPath=await uploadProcessedJpg(selectedImageFile,{
         kind:target.kind,id:target.id,category:target.category,
         productSlug:target.productSlug,optionSlug:target.optionSlug
       });
       changes.image=githubPath;
     }else if(selectedLibraryPath){
       changes.image=selectedLibraryPath;
     }else if(originalImageFile){
       throw Error('La fotografía todavía no está preparada como JPG. Selecciónala de nuevo.');
     }
     if(target.kind==='option')changes.show_image=$('imageShowToggle').checked;
     const table=target.kind==='product'?'products':'product_options';
     const {data,error}=await client.from(table).update(changes).eq('id',target.id).select('id');
     if(error||!data?.length)throw Error('No se pudo asociar la fotografía: '+(error?.message||'sin registro actualizado.'));
     closeImageEditor();
     status('adminStatus','Fotografía guardada correctamente.');
     await loadProducts();
   }catch(error){
     status('imageStatus','No se pudo guardar: '+(error?.message||String(error))+
       (githubPath?' El JPG se subió a GitHub pero no se pudo asociar: revisa la biblioteca antes de reintentarlo.':''));
   }finally{
     button.disabled=false;$('imageRemove').disabled=false;
   }
 });
 $('imageRemove').addEventListener('click',async()=>{
   if(!imageTarget?.path)return;
   if(!confirm('¿Quitar la imagen asignada?'))return;
   const button=$('imageRemove');
   button.disabled=true;
   $('imageSave').disabled=true;
   status('imageStatus','Quitando imagen…');
   try{
     const target=imageTarget;
     const table=target.kind==='product'?'products':'product_options';
     const changes=target.kind==='option'?{image:null,show_image:false}:{image:null};
     const {error:updateError}=await client.from(table).update(changes).eq('id',target.id);
     if(updateError)throw updateError;
     closeImageEditor();
     status('adminStatus','Imagen quitada. Se utilizará la imagen principal cuando corresponda.');
     await loadProducts();
   }catch(error){
     status('imageStatus','No se pudo quitar: '+(error?.message||String(error)));
   }finally{
     button.disabled=false;
     $('imageSave').disabled=false;
   }
 });


 $('products').addEventListener('change',async e=>{
   const toggle=e.target.closest('[data-product-active]');
   if(!toggle)return;
   const requested=toggle.checked;
   toggle.disabled=true;
   status('adminStatus','Actualizando visibilidad del producto…');
   const {data,error}=await client.from('products').update({active:requested})
     .eq('id',toggle.dataset.productActive).select('id,active');
   toggle.disabled=false;
   if(error || !data?.length){
     toggle.checked=!requested;
     status('adminStatus','No se pudo cambiar la visibilidad: '+(error?.message||'sin filas modificadas.'));
     return;
   }
   const row=toggle.closest('.product-unified');
   const label=row?.querySelector('.product-head .category');
   if(label)label.textContent=label.textContent.replace(/ · Inactivo$/, '')+(requested?'':' · Inactivo');
   status('adminStatus',requested?'Producto activado. Será visible si tiene opciones y precio.':'Producto desactivado y oculto en la tienda.');
 });

 $('products').addEventListener('click',async e=>{
   const closeCategoryButton=e.target.closest('[data-close-category]');
   if(closeCategoryButton){
     const categorySection=closeCategoryButton.closest('.category-section');
     if(categorySection)categorySection.open=false;
     return;
   }

   const imageProductButton=e.target.closest('[data-image-product]');
   const imageOptionButton=e.target.closest('[data-image-option]');
   if(imageProductButton){
     openImageEditor({kind:'product',id:imageProductButton.dataset.imageProduct,name:imageProductButton.closest('.product')?.querySelector('.product-name')?.textContent||'Producto',category:imageProductButton.dataset.imageCategory,productSlug:imageProductButton.dataset.imageProductSlug,path:imageProductButton.dataset.imagePath||null});
     return;
   }
   if(imageOptionButton){
     openImageEditor({kind:'option',id:imageOptionButton.dataset.imageOption,name:imageOptionButton.closest('.option-item')?.querySelector('.option-name')?.textContent||'Preparación',category:imageOptionButton.dataset.imageCategory,productSlug:imageOptionButton.dataset.imageProductSlug,optionSlug:imageOptionButton.dataset.imageOptionSlug,path:imageOptionButton.dataset.imagePath||null,showImage:imageOptionButton.dataset.showImage!=='false'});
     return;
   }

   const deleteProductButton=e.target.closest('[data-delete-product]');
   if(deleteProductButton){
     const id=deleteProductButton.dataset.deleteProduct;
     deleteProductButton.disabled=true;
     try{
       const {count,error}=await client.from('product_options').select('id',{count:'exact',head:true}).eq('product_id',id);
       if(error)throw error;
       if(count>0){alert('Primero elimina las '+count+' opciones de este producto.');return}
       if(!confirm('¿Eliminar definitivamente este producto?'))return;
       const result=await client.from('products').delete().eq('id',id).select('id');
       if(result.error)throw result.error;
       if(!result.data?.length)throw new Error('Supabase no autorizó el borrado. Comprueba los permisos.');
       alert('Producto eliminado correctamente.');
       await loadProducts();
     }catch(err){alert('No se pudo eliminar el producto: '+err.message)}
     finally{deleteProductButton.disabled=false}
     return;
   }

   const detailsButton=e.target.closest('[data-save-product-details]');
   if(detailsButton){
     const id=detailsButton.dataset.saveProductDetails;
     const name=document.querySelector('[data-product-name="'+CSS.escape(id)+'"]').value.trim();
     const description=document.querySelector('[data-product-description="'+CSS.escape(id)+'"]').value.trim();
     const category=document.querySelector('[data-product-category="'+CSS.escape(id)+'"]').value;
     const base=document.querySelector('[data-product-base="'+CSS.escape(id)+'"]').value.trim();
     const order=Number(document.querySelector('[data-product-order="'+CSS.escape(id)+'"]').value);
     const active=document.querySelector('[data-product-active="'+CSS.escape(id)+'"]').checked;
     if(!name||!category||!Number.isFinite(order)|| (base!==''&&(!Number.isFinite(centsFromInput(base))||centsFromInput(base)<0))){status('adminStatus','Revisa los datos de la ficha.');return}
     detailsButton.disabled=true;
     const {data,error}=await client.from('products').update({name,description,category,base_price_cents:base===''?null:centsFromInput(base),sort_order:order,active}).eq('id',id).select('id');
     detailsButton.disabled=false;
     if(error || !data?.length){status('adminStatus','No se guardó la ficha: '+(error?.message || 'sin filas modificadas; comprueba los permisos.'));return}
     status('adminStatus','Ficha guardada en Supabase.');await loadProducts();return;
   }

   const settingsButton=e.target.closest('[data-save-product-settings]');
   if(settingsButton){
     const id=settingsButton.dataset.saveProductSettings;
     const unit=$('[data-sale-unit="'+id+'"]').value||null;
     const preparations=$('[data-preparations="'+id+'"]').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
     settingsButton.disabled=true;
     status('adminStatus','Guardando configuración…');
     const {data,error}=await client.from('products').update({sale_unit:unit,preparations}).eq('id',id).select('id');
     settingsButton.disabled=false;
     if(error || !data?.length){status('adminStatus','No se pudo guardar: '+(error?.message || 'sin filas modificadas.'));return}
     status('adminStatus','Tipo de venta y preparaciones guardados.');
     await loadProducts();
     return;
   }

   const productId=e.target.dataset.saveProduct;
   const optionId=e.target.dataset.saveOption;
   const addOptionProductId=e.target.dataset.addOption;
   const toggleOptionId=e.target.dataset.toggleOption;
   const deleteOptionId=e.target.dataset.deleteOption;
   const catalogOptionProductId=e.target.dataset.useCatalogOption;

   if(catalogOptionProductId){
     $('new-label-'+catalogOptionProductId).value=e.target.dataset.optionLabel||'';
     $('new-price-'+catalogOptionProductId).focus();
     status('adminStatus','Escribe el precio de esa opción y pulsa Añadir.');
     return;
   }

   const pendingButton=e.target.closest('[data-add-catalogue-option]');
   if(pendingButton){
     const pendingProductId=pendingButton.dataset.addCatalogueOption;
     const label=pendingButton.dataset.optionLabel||'';
     const priceInput=pendingButton.parentElement.querySelector('[data-pending-price]');
     const cents=centsFromInput(priceInput?.value||'');
     if(!Number.isFinite(cents)||cents<=0){
       status('adminStatus','Introduce un precio válido para '+label+'.');
       return;
     }
     pendingButton.disabled=true;
     status('adminStatus','Añadiendo '+label+'…');
     const {data:existing,error:readError}=await client.from('product_options').select('sort_order').eq('product_id',pendingProductId).order('sort_order',{ascending:false}).limit(1);
     if(readError){
       pendingButton.disabled=false;
       status('adminStatus','No se pudo preparar la opción: '+readError.message);
       return;
     }
     const nextOrder=(existing&&existing.length?Number(existing[0].sort_order||0)+1:0);
     const {error}=await client.from('product_options').insert({product_id:pendingProductId,label,price_cents:cents,active:true,sort_order:nextOrder});
     pendingButton.disabled=false;
     if(error){status('adminStatus','No se pudo añadir: '+error.message);return}
     status('adminStatus',label+' añadida y activada.');
     await loadProducts();
     return;
   }

   if(deleteOptionId){
     if(!confirm('¿Eliminar definitivamente esta opción? Esta acción no se puede deshacer.'))return;
     e.target.disabled=true;
     status('adminStatus','Eliminando opción…');
     const {data,error}=await client.from('product_options').delete().eq('id',deleteOptionId).select('id');
     e.target.disabled=false;
     if(error || !data?.length){status('adminStatus','No se pudo eliminar: '+(error?.message||'sin filas modificadas.'));return}
     status('adminStatus','Opción eliminada.');
     await loadProducts();
     return;
   }

   if(toggleOptionId){
     const nextActive=e.target.dataset.nextActive==='true';
     if(!confirm(nextActive?'¿Quieres volver a activar esta opción?':'¿Quieres desactivar esta opción?'))return;
     const toggleButton=e.target.closest('[data-toggle-option]');
     if(!toggleButton)return;
     toggleButton.disabled=true;
     status('adminStatus',nextActive?'Activando opción…':'Desactivando opción…');
     const {data,error}=await client.from('product_options').update({active:nextActive}).eq('id',toggleOptionId).select('id');
     toggleButton.disabled=false;
     if(error || !data?.length){status('adminStatus','No se pudo cambiar el estado: '+(error?.message || 'sin filas modificadas.'));return}
     toggleButton.dataset.nextActive=nextActive?'false':'true';
     toggleButton.textContent=nextActive?'ON':'OFF';
     toggleButton.classList.toggle('is-off',!nextActive);
     toggleButton.title=nextActive?'Desactivar':'Activar';
     toggleButton.setAttribute('aria-label',nextActive?'Desactivar':'Activar');
     const stateLabel=toggleButton.closest('.option-item')?.querySelector('.option-state');
     if(stateLabel)stateLabel.textContent=nextActive?'Activo':'Inactivo';
     status('adminStatus',nextActive?'Opción activada.':'Opción desactivada.');
     return;
   }

   if(addOptionProductId){
     const label=$('new-label-'+addOptionProductId).value.trim();
     const cents=centsFromInput($('new-price-'+addOptionProductId).value);
     if(!label){status('adminStatus','Escribe el nombre de la opción.');return}
     if(!Number.isFinite(cents)||cents<0){status('adminStatus','Introduce un precio válido.');return}
     e.target.disabled=true;
     status('adminStatus','Añadiendo opción…');
     const {data:existing,error:readError}=await client.from('product_options').select('sort_order').eq('product_id',addOptionProductId).order('sort_order',{ascending:false}).limit(1);
     if(readError){
       e.target.disabled=false;
       status('adminStatus','No se pudo preparar la opción: '+readError.message);
       return;
     }
     const nextOrder=(existing&&existing.length?Number(existing[0].sort_order||0)+1:0);
     const {error:insertError}=await client.from('product_options').insert({product_id:addOptionProductId,label,price_cents:cents,active:true,sort_order:nextOrder});
     e.target.disabled=false;
     if(insertError){status('adminStatus','No se pudo añadir la opción: '+insertError.message);return}
     status('adminStatus','Opción añadida correctamente.');
     await loadProducts();
     return;
   }

   if(!productId&&!optionId)return;

   e.target.disabled=true;
   status('adminStatus','Guardando…');
   let result;

   if(productId){
     const cents=centsFromInput($('base-'+productId).value);
     if(!Number.isFinite(cents)||cents<0){
       status('adminStatus','Introduce un precio válido.');
       e.target.disabled=false;
       return;
     }
     result=await client.from('products').update({base_price_cents:cents}).eq('id',productId).select('id');
   } else {
     const cents=centsFromInput($('opt-'+optionId).value);
     if(!Number.isFinite(cents)||cents<0){
       status('adminStatus','Introduce un precio válido.');
       e.target.disabled=false;
       return;
     }
     result=await client.from('product_options').update({price_cents:cents}).eq('id',optionId).select('id');
   }

   e.target.disabled=false;
   if(result.error || !result.data?.length){status('adminStatus','No se guardó el precio: '+(result.error?.message || 'sin filas modificadas.'));return}
   status('adminStatus','Precio guardado correctamente.');
 });

 client.auth.getSession()
   .then(({data,error})=>{
     if(error)throw error;
     return showSession(data && data.session);
   })
   .catch(err=>{
     $('adminPanel').hidden=true;
     $('products').innerHTML='';
     status('loginStatus','No se pudo comprobar la sesión: '+(err?.message||String(err)));
   });

 client.auth.onAuthStateChange((_event,session)=>{
   if(!session){
     $('loginPanel').hidden=false;
     $('adminPanel').hidden=true;
     $('logout').hidden=true;
     $('products').innerHTML='';
   }
 });
})();
