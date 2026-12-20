/* S-Watch Monitoring Cuaca V6.2— PTK Region 3; 24h/7d/30d real readings, no simulation. */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const TZ = 'Asia/Jakarta';
  const DISPLAY = new Intl.DateTimeFormat('id-ID', {timeZone: TZ, day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', hour12:false});
  const TIME = new Intl.DateTimeFormat('id-ID', {timeZone: TZ, hour:'2-digit', minute:'2-digit', hour12:false});
  const key = {
    temp:'outdoor_temperature_c', humidity:'outdoor_humidity_pct', wind:'wind_speed_ms',
    rain:'rainfall_mm', indoor:'indoor_temperature_c', insideHumidity:'indoor_humidity_pct',
    gust:'wind_gust_ms', pressure:'pressure_hpa', uv:'uv_index', solar:'solar_radiation_wm2',
    direction:'wind_direction_deg'
  };

  // S-Watch Maritime Weather Units
  const SW_KNOT = 1.9438444924;

  const swKnots = ms => {
    const n = num(ms);
    return n === null ? null : n * SW_KNOT;
  };

  const swCompass = deg => {
    const n = num(deg);
    if(n === null) return '—';
    const dirs = [
      'N','NNE','NE','ENE',
      'E','ESE','SE','SSE',
      'S','SSW','SW','WSW',
      'W','WNW','NW','NNW'
    ];
    return dirs[
      Math.round((((n % 360) + 360) % 360) / 22.5) % 16
    ];
  };

  const swBeaufort = ms => {
    const n = num(ms);
    if(n === null || n < 0) return '—';

    const bounds = [
      0.3,1.6,3.4,5.5,8.0,10.8,
      13.9,17.2,20.8,24.5,28.5,32.7
    ];

    const names = [
      'Calm','Light Air','Light Breeze',
      'Gentle Breeze','Moderate Breeze',
      'Fresh Breeze','Strong Breeze',
      'Near Gale','Gale','Strong Gale',
      'Storm','Violent Storm','Hurricane'
    ];

    const idx = bounds.findIndex(limit => n < limit);
    const bft = idx === -1 ? 12 : idx;
    return bft + ' Bft (' + names[bft] + ')';
  };

  const swUVCategory = v => {
    const n = num(v);
    if(n === null || n < 0) return '—';
    if(n < 3) return 'Rendah';
    if(n < 6) return 'Sedang';
    if(n < 8) return 'Tinggi';
    if(n < 11) return 'Sangat Tinggi';
    return 'Ekstrem';
  };

  const swUVText = v => {
    const n = num(v);
    if(n === null || n < 0) return '—';
    return format(n,0) + ' (' + swUVCategory(n) + ')';
  };

  const seriesDef = [
    {id:'temp',field:key.temp,color:'#ef9038',label:'°C'},
    {id:'hum',field:key.humidity,color:'#3687db',label:'%'},
    {id:'wind',field:key.wind,color:'#20a69e',label:'m/s'},
    {id:'rain',field:key.rain,color:'#7775ce',label:'mm'}
  ];
  const num = v => (v === '' || v == null || !Number.isFinite(Number(v))) ? null : Number(v);
  const format = (v, digits=1) => num(v) === null ? '—' : Number(v).toLocaleString('id-ID',{minimumFractionDigits:digits,maximumFractionDigits:digits});
  const put = (id,text) => { const el=$(id); if(el) el.textContent=text; };
  const isoDate = x => { const ms=Date.parse(x||''); return Number.isFinite(ms)?ms:null; };
  const asTime = (ms, fmt=DISPLAY) => fmt.format(new Date(ms))+' WIB';
  const request = async (url) => {
    // Prefer the existing S-Watch helper: it applies the same authentication as V4.
    
    const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
    if(!r.ok) throw new Error('HTTP '+r.status+(r.status===401?' — masuk ke akun Capstone dahulu':''));
    return r.json();
  };
  let period='24h', lastReading=null, rows=[], config={};
  let map=null,mapLayers={},selectedLayer='satellite',pin=null,picking=false;

  function badge(text,clazz,source){const el=$('sw5-badge');el.textContent=text;el.className='sw5-badge '+clazz;put('sw5-source',source);}
  function direction(v){if(num(v)===null)return '—';const all=['Utara','Timur Laut','Timur','Tenggara','Selatan','Barat Daya','Barat','Barat Laut'];return all[Math.round((((Number(v)%360)+360)%360)/45)%8];}
  function clearValues(){for(const id of ['sw5-outdoor','sw5-humidity','sw5-wind','sw5-rain','sw5-indoor','sw5-indoorHumidity','sw5-gust','sw5-pressure','sw5-uv','sw5-solar','sw5-beaufort'])put(id,'—');put('sw5-direction','—°');put('sw5-cardinal','—');$('sw5-windNeedle').classList.remove('has-direction');$('sw5-windNeedle').style.transform='rotate(0deg)';}
  function renderLatest(r){
    lastReading=r;
    const set=(id,k,d=1)=>put(id,format(r[k],d));
    set('sw5-outdoor',key.temp);set('sw5-humidity',key.humidity,0);put('sw5-wind',format(swKnots(r[key.wind])));set('sw5-rain',key.rain);
    set('sw5-indoor',key.indoor);set('sw5-indoorHumidity',key.insideHumidity,0);put('sw5-gust',format(swKnots(r[key.gust])));
    set('sw5-pressure',key.pressure);put('sw5-beaufort',swBeaufort(r[key.wind]));put('sw5-uv',swUVText(r[key.uv]));set('sw5-solar',key.solar,0);
    const deg=num(r[key.direction]);
    put('sw5-direction',deg===null?'—°':format(deg,0)+'°');put('sw5-cardinal',swCompass(deg));
    $('sw5-windNeedle').classList.toggle('has-direction',deg!==null);$('sw5-windNeedle').style.transform='rotate('+(deg===null?0:deg)+'deg)';
    const ms=isoDate(r.received_at||r.recorded_at);
    if(ms===null){badge('DATA TIDAK VALID','error','Timestamp pengukuran tidak tersedia');put('sw5-last','—');return;}
    const age=Math.round((Date.now()-ms)/1000);
    put('sw5-last',asTime(ms));
    put('sw5-age',age<0?'Periksa waktu perangkat':(age<60?'Diterima kurang dari 1 menit lalu':'Diterima '+Math.floor(age/60)+' menit lalu'));
    if(age>=-30 && age<=180)badge('DATA TERKINI','good','Diterima dari API Weather Station');
    else badge('DATA TERLAMBAT','stale','Pembacaan terakhir sudah lewat 3 menit');
  }
  async function refreshLatest(){
    try{
      const data=await request('/api/capstone-weather/latest/');
      const m=data?.measurement||data?.latest||data?.data||data;
      if(!m||typeof m!=='object'||isoDate(m.received_at||m.recorded_at)===null)throw new Error('Format pembacaan tidak sesuai');
      if(!Object.values(key).some(k=>num(m[k])!==null))throw new Error('Nilai sensor belum tersedia');
      renderLatest(m);
    }catch(e){clearValues();badge('BELUM TERHUBUNG','error','API: '+(e?.message||'gagal mengambil data'));put('sw5-last','Belum ada data');put('sw5-age','Periksa login atau koneksi API');}
  }
  const PERIOD_LABELS = {'24h':'24 Jam', '7d':'7 Hari', '30d':'30 Hari'};
  const DAY_LABEL = new Intl.DateTimeFormat('id-ID',{timeZone:TZ,day:'2-digit',month:'short'});
  const SHORT_DAY = new Intl.DateTimeFormat('id-ID',{timeZone:TZ,weekday:'short',day:'numeric'});
  let historyMeta=null, historySerial=0;
  const fullRangeMs = {'24h':86400000,'7d':604800000,'30d':2592000000};
  const pointTime = r=>isoDate(r.received_at||r.recorded_at);
  const fmtAxis = ms=>period==='24h' ? TIME.format(new Date(ms)) :
    period==='7d' ? SHORT_DAY.format(new Date(ms)) : DAY_LABEL.format(new Date(ms));

  function svgRender(container,raw,field,color){
    const rangeEnd=isoDate(historyMeta?.range?.to)||Date.now();
    const rangeStart=isoDate(historyMeta?.range?.from)||(rangeEnd-fullRangeMs[period]);
    const pts=raw.map(r=>({ms:pointTime(r),val:num(r[field])}))
      .filter(p=>p.ms!==null&&p.val!==null&&p.ms>=rangeStart&&p.ms<=rangeEnd)
      .sort((a,b)=>a.ms-b.ms);
    if(!pts.length){container.textContent='Belum ada pembacaan asli pada periode ini';return;}
    const W=420,H=178,l=42,r=13,t=15,b=38;
    let mn=Math.min(...pts.map(p=>p.val)),mx=Math.max(...pts.map(p=>p.val));
    if(mx-mn<0.1){mn-=Math.max(.5,Math.abs(mn)*.02);mx+=Math.max(.5,Math.abs(mx)*.02);}
    else {const pad=(mx-mn)*.12;mn-=pad;mx+=pad;}
    const X=p=>l+(p.ms-rangeStart)/Math.max(1,rangeEnd-rangeStart)*(W-l-r);
    const Y=p=>t+(mx-p.val)/(mx-mn)*(H-t-b);
    const bucketMs=Number(historyMeta?.bucket_seconds||({'24h':120,'7d':600,'30d':3600}[period]))*1000;
    const maxGap=bucketMs*3.5;
    let segments=[],segment=[];
    pts.forEach((p,i)=>{
      if(i&&p.ms-pts[i-1].ms>maxGap){if(segment.length)segments.push(segment);segment=[];}
      segment.push(p);
    });
    if(segment.length)segments.push(segment);
    const paths=segments.map(seg=>{
      if(seg.length===1){const p=seg[0];return '<circle cx="'+X(p).toFixed(2)+'" cy="'+Y(p).toFixed(2)+'" r="3.8" fill="'+color+'"/>';}
      const path=seg.map((p,i)=>(i?'L':'M')+X(p).toFixed(2)+','+Y(p).toFixed(2)).join(' ');
      return '<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>';
    }).join('');
    const grid=[0,1,2,3].map(i=>{
      const y=t+i*(H-t-b)/3, val=mx-i*(mx-mn)/3;
      return '<line x1="'+l+'" y1="'+y+'" x2="'+(W-r)+'" y2="'+y+'" stroke="#e4ecf7"/>'+
        '<text x="3" y="'+(y+4)+'" font-size="11" fill="#8192ac">'+format(val,1)+'</text>';
    }).join('');
    const count=period==='7d'?4:period==='30d'?4:4;
    const labels=Array.from({length:count+1},(_,i)=>{
      const ms=rangeStart+(rangeEnd-rangeStart)*i/count;
      const x=l+(W-l-r)*i/count;
      return '<text x="'+x+'" y="'+(H-12)+'" text-anchor="'+(i===0?'start':i===count?'end':'middle')+'" font-size="10" fill="#8092b0">'+fmtAxis(ms)+'</text>';
    }).join('');
    // Real observations only. Do not bridge missing hours/days with fake lines.
    const dot=pts.at(-1);
    container.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Grafik '+PERIOD_LABELS[period]+' berdasarkan '+pts.length+' pembacaan sensor">'+
      grid+paths+'<circle cx="'+X(dot).toFixed(2)+'" cy="'+Y(dot).toFixed(2)+'" r="3.3" fill="'+color+'" stroke="#fff" stroke-width="1.5"/>'+labels+'</svg>';
  }
  function renderCharts(){
    for(const item of seriesDef){
      const values=rows.map(r=>num(r[item.field])).filter(v=>v!==null);
      svgRender($('sw5-chart-'+item.id),rows,item.field,item.color);
      const last=[...rows].reverse().find(r=>num(r[item.field])!==null);
      const v=last?.[item.field];
      put('sw5-chart-'+item.id+'-value',format(v,1)+(num(v)===null?'':' '+item.label));
      const info=$('sw5-chart-'+item.id+'-stats');
      if(info)info.textContent=values.length?'Min '+format(Math.min(...values),1)+' · Maks '+format(Math.max(...values),1)+' · '+values.length+' titik':'Belum ada data di periode ini';
    }
    const label=PERIOD_LABELS[period];
    const rawCount=Number(historyMeta?.raw_count||0);
    const last=isoDate(historyMeta?.last_at),first=isoDate(historyMeta?.first_at);
    const fmt=ms=>DAY_LABEL.format(new Date(ms))+' '+TIME.format(new Date(ms));
    const rangeInfo=$('sw5-rangeNotice');
    if(rawCount===0||first===null||last===null){
      if(rangeInfo)rangeInfo.textContent=label+': belum ada data asli di rentang ini.';
      put('sw5-historyInfo','Tidak ada data sensor di rentang '+label+'; tidak membuat data simulasi.');
      return;
    }
    const rangeStart=isoDate(historyMeta?.range?.from)||(Date.now()-fullRangeMs[period]);
    const coverage=Math.min(100,Math.max(0,(last-first)/fullRangeMs[period]*100));
    if(rangeInfo){
      rangeInfo.textContent=label+' · '+rawCount.toLocaleString('id-ID')+' pembacaan asli · '+fmt(first)+' – '+fmt(last)+' WIB'+
        (coverage<90?' · Histori baru tersedia sebagian dari periode ini.':' · Riwayat periode tersedia.');
    }
    put('sw5-historyInfo',rows.length.toLocaleString('id-ID')+' titik grafik / '+rawCount.toLocaleString('id-ID')+' pembacaan asli · Sampling '+
       Math.round(Number(historyMeta?.bucket_seconds||0)/60)+' menit per titik · Celah data tidak diisi.');
  }
  async function refreshHistory(){
    const id=++historySerial;
    const requested=period;
    const notice=$('sw5-rangeNotice');
    if(notice)notice.textContent='Memuat data '+PERIOD_LABELS[requested]+' dari API…';
    try{
      const response=await request('/api/capstone-weather/history/?period='+encodeURIComponent(requested));
      if(id!==historySerial||period!==requested)return;
      if(!Array.isArray(response?.measurements))throw new Error('Format riwayat tidak sesuai');
      rows=response.measurements;historyMeta=response;
      renderCharts();
    }catch(e){
      if(id!==historySerial)return;
      rows=[];historyMeta=null;
      renderCharts();
      if(notice)notice.textContent='Gagal memuat '+PERIOD_LABELS[requested]+': '+(e?.message||'API belum tersedia');
      put('sw5-historyInfo','Periksa API /api/capstone-weather/history/?period='+requested+' dan sesi login Capstone.');
    }
  }
  const isCoord=x=>x&&num(x.latitude)!==null&&num(x.longitude)!==null&&Math.abs(Number(x.latitude))<=90&&Math.abs(Number(x.longitude))<=180;
  function getCoords(){
    let saved=null;try{saved=JSON.parse(localStorage.getItem('tertib-weather-v3-coords'));}catch(_e){}
    if(isCoord(saved))return saved;
    if(isCoord(config))return config;
    return null;
  }
  function updateMapCoord(){
    const c=getCoords();
    if(c){
      const lat=Number(c.latitude),lng=Number(c.longitude);
      put('sw5-coords',lat.toFixed(5)+', '+lng.toFixed(5));
      const google=$('weather-google');if(google){google.href='https://www.google.com/maps?q='+encodeURIComponent(lat+','+lng)+'&t=k&z=17';google.hidden=false;}
      put('sw5-mapLabel','Titik referensi: '+lat.toFixed(5)+', '+lng.toFixed(5));
      if(map&&window.L){
        if(pin)map.removeLayer(pin);
        pin=L.circleMarker([lat,lng],{radius:10,color:'#fff',weight:3,fillColor:'#3774d2',fillOpacity:1}).addTo(map);
        pin.bindPopup('<b>Misol WS-2320</b><br>PTK Region 3 Balikpapan · titik referensi');
        map.setView([lat,lng],selectedLayer==='satellite'?Math.min(16,mapLayers.satellite.options.maxNativeZoom):16);
      }
    }else{
      put('sw5-coords','Belum dikonfigurasi');
      put('sw5-mapLabel','Peta area Balikpapan (bukan titik sensor)');
    }
  }
  function initMap(){
    const fallback=$('sw5-mapFallback');
    if(!window.L){fallback.textContent='Peta tidak dapat dimuat (CDN Leaflet gagal). Data sensor tetap berjalan.';return;}
    const c=getCoords(),center=c?[Number(c.latitude),Number(c.longitude)]:[-1.250,116.825];
    map=L.map('sw5-map',{zoomControl:false,scrollWheelZoom:false,maxZoom:17}).setView(center,c?16:12);
    L.control.zoom({position:'bottomright'}).addTo(map);
    mapLayers.satellite=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
      maxNativeZoom:16,maxZoom:17,attribution:'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community'
    });
    mapLayers.street=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19,attribution:'&copy; OpenStreetMap contributors'
    });
    mapLayers.satellite.addTo(map);
    fallback.hidden=true;
    // The station's HTTP readings do not include GPS. Clicking the map is an explicit manual selection.
    map.on('click',(ev)=>{
      if(!picking)return;
      picking=false;
      $('sw5-map').closest('.sw5-mapWrap').classList.remove('sw5-picking');
      $('sw5-pinButton').textContent='⌖ Pilih titik di peta';
      $('sw5-lat').value=ev.latlng.lat.toFixed(6);
      $('sw5-lon').value=ev.latlng.lng.toFixed(6);
      $('sw5-coordDialog').showModal();
    });
    // Some high-zoom Esri tiles show 'Map data not yet available' as a successful image.
    // Keep tile requests at known lower zoom via maxNativeZoom, scaling them visually.
    // If those tiles really error, use OSM to avoid a blank panel.
    let satelliteTileErrors=0;
    mapLayers.satellite.on('tileerror',()=>{
      if(selectedLayer!=='satellite')return;
      satelliteTileErrors++;
      if(satelliteTileErrors>=2){
        if(mapLayers.satellite.options.maxNativeZoom>14){
          satelliteTileErrors=0;
          mapLayers.satellite.options.maxNativeZoom=14;
          map.setZoom(14);
          mapLayers.satellite.redraw();
          put('sw5-mapLabel','Citra resolusi tinggi tidak tersedia; memakai zoom 14.');
          return;
        }
        changeLayer('street');
        put('sw5-mapLabel','Citra satelit tidak tersedia; beralih ke Peta. Titik sensor tetap tersimpan.');
      }else{
        put('sw5-mapLabel','Memuat citra resolusi lebih rendah…');
      }
    });
    updateMapCoord();
    setTimeout(()=>{if(map)map.invalidateSize();},250);
  }
  function changeLayer(id){
    if(!map)return;
    if(selectedLayer===id)return;
    if(mapLayers[selectedLayer])map.removeLayer(mapLayers[selectedLayer]);
    selectedLayer=id;mapLayers[id].addTo(map);
    $('sw5-mapSatellite').classList.toggle('selected',id==='satellite');
    $('sw5-mapStreet').classList.toggle('selected',id==='street');
    updateMapCoord();
  }
  function attach(){
    $('sw5-refresh').addEventListener('click',()=>{refreshLatest();refreshHistory();});
    document.querySelectorAll('[data-period]').forEach(btn=>btn.addEventListener('click',()=>{
      period=btn.dataset.period;
      document.querySelectorAll('[data-period]').forEach(b=>b.classList.toggle('active',b===btn));
      refreshHistory();
    }));
    $('sw5-mapSatellite').addEventListener('click',()=>changeLayer('satellite'));
    $('sw5-mapStreet').addEventListener('click',()=>changeLayer('street'));
    const dialog=$('sw5-coordDialog');
    $('sw5-pinButton').addEventListener('click',()=>{
      if(!map){
        const c=getCoords();
        if(c){$('sw5-lat').value=c.latitude;$('sw5-lon').value=c.longitude;}
        dialog.showModal();
        return;
      }
      picking=!picking;
      $('sw5-map').closest('.sw5-mapWrap').classList.toggle('sw5-picking',picking);
      $('sw5-pinButton').textContent=picking?'✓ Klik posisi sensor pada peta':'⌖ Pilih titik di peta';
      put('sw5-mapLabel',picking?'Klik lokasi fisik sensor, lalu konfirmasi koordinat':'Klik tombol untuk pilih titik sensor');
      if(!picking) updateMapCoord();
    });
    $('sw5-cancelPin').addEventListener('click',()=>dialog.close());
    dialog.querySelector('form').addEventListener('submit',e=>{
      const a=num($('sw5-lat').value),b=num($('sw5-lon').value);
      if(a===null||b===null||Math.abs(a)>90||Math.abs(b)>180){e.preventDefault();return;}
      localStorage.setItem('tertib-weather-v3-coords',JSON.stringify({latitude:a,longitude:b}));
      updateMapCoord();
    });
  }
  async function boot(){
    attach();
    $('weather-back').onclick=()=>{if(parent!==window)parent.postMessage({type:'tertib-weather-close-v2'},location.origin);else location.href='/app/dashboard';};
    try{
      const r=await fetch('/api/capstone-weather/config/',{cache:'no-store'});
      if(r.ok)config=await r.json();
    }catch(_e){}
    initMap();
    if(typeof window.authenticate==='function'){
      try{if(!await window.authenticate())return;}catch(_e){/* The normal API error message remains visible. */}
    }
    await Promise.all([refreshLatest(),refreshHistory()]);
    setInterval(refreshLatest,30000);
    setInterval(refreshHistory,300000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();