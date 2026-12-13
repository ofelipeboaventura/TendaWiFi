// Development-only harness. Excluded from packaged application files.
const {app,BrowserWindow,dialog,ipcMain}=require('electron');
const fs=require('node:fs');const path=require('node:path');
const output=path.resolve(process.env.TENDA_SMOKE_OUTPUT||'artifacts');fs.mkdirSync(output,{recursive:true});
const packagedAsar=process.argv.includes('--packaged-asar');const packagedVersion=process.argv.find(a=>/^--version=0\.(?:[34]\.0|5\.[01234])$/.test(a))?.slice(10)??require('../package.json').version;
const profile=path.join(output,packagedAsar?'smoke-asar-profile-'+packagedVersion:'smoke-profile');fs.mkdirSync(profile,{recursive:true});app.setPath('userData',profile);
dialog.showSaveDialog=async(_window,options)=>({canceled:false,filePath:path.join(output,(fs.existsSync(path.join(output,options.defaultPath))?Date.now()+'-':'')+options.defaultPath)});
const findings={version:packagedVersion,errors:[],checks:[]};
let historyCalls=0,nextRebootDelay=0,nodeMutation=null;const rebootCalls=[],applyCalls=[],cancelCalls=[];
const register=ipcMain.handle.bind(ipcMain);ipcMain.handle=(channel,handler)=>register(channel,async(...args)=>{if(channel==='tenda:monitoringHistory')historyCalls++;let delay=0;if(channel==='tenda:prepareAction'&&args[1]?.action==='reboot'){rebootCalls.push(structuredClone(args[1]));delay=nextRebootDelay;nextRebootDelay=0;}if(channel==='tenda:applyChange')applyCalls.push(args[1]?.id);if(channel==='tenda:cancelChange')cancelCalls.push(args[1]?.id);const result=await handler(...args);if(delay)await new Promise(resolve=>setTimeout(resolve,delay));return result;});
BrowserWindow.prototype.show=function(){};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,timeout=15000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await wait(80);}throw Error('Timed out waiting for application state');}
async function evaluate(win,code){return win.webContents.executeJavaScript(code,true);}
async function screenshot(win,name){findings.stage=name;win.webContents.beginFrameSubscription(()=>{});try{await evaluate(win,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');win.webContents.invalidate();await wait(100);fs.writeFileSync(path.join(output,name+'.png'),(await win.webContents.capturePage()).toPNG());}finally{win.webContents.endFrameSubscription();}}
async function clickText(win,label,selector='button'){const result=await evaluate(win,`(()=>{const button=Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(e=>e.textContent.trim()===${JSON.stringify(label)} || e.querySelector('span')?.textContent.trim()===${JSON.stringify(label)});if(!button)return false;button.click();return true})()`);if(!result)throw Error('Control not found: '+label);}
app.on('browser-window-created',(_event,win)=>{
  win.webContents.setBackgroundThrottling(false);
  const send=win.webContents.send.bind(win.webContents);win.webContents.send=(channel,...args)=>{if(channel==='tenda:monitoring-update'&&nodeMutation){const state=structuredClone(args[0]);state.nodes=state.nodes.filter(node=>nodeMutation.kind!=='removed'||node.id!==nodeMutation.id).map(node=>node.id===nodeMutation.id?{...node,online:false}:node);return send(channel,state);}return send(channel,...args);};
  win.webContents.on('console-message',event=>{if(event.level==='error')findings.errors.push(String(event.message).slice(0,500));});
  win.webContents.once('did-finish-load',async()=>{
    try{
      await until(()=>evaluate(win,`Boolean(document.querySelector('.login-shell')) || document.body.innerText.includes('demonstração')`));
      await wait(150);await screenshot(win,'login');
      const safety=await evaluate(win,`({require:typeof window.require,node:typeof window.process,bridge:!!window.tenda,rawIPC:!!window.tenda?.invoke})`);
      if(safety.require!=='undefined'||safety.node!=='undefined'||!safety.bridge||safety.rawIPC)throw Error('Renderer isolation failed');findings.checks.push('renderer isolation');const unauthorizedStartup=await evaluate(win,"window.tenda.desktopSetStartup({enabled:false})");if(unauthorizedStartup.ok||unauthorizedStartup.error.code!=='AUTH')throw Error('Startup modification accepted before authentication');findings.checks.push('startup authorization before login');
      const loginText=await evaluate(win,'document.body.innerText');
      const label=await evaluate(win,`Array.from(document.querySelectorAll('button')).find(e=>/demonstração/i.test(e.textContent))?.textContent.trim()`);
      if(!label)throw Error('Demo button missing: '+loginText.slice(0,300));await clickText(win,label);
      await until(()=>evaluate(win,`Boolean(document.querySelector('.app-shell')) && document.querySelector('.metric-card') !== null`));
      await wait(1250);await screenshot(win,'overview');
      if(process.env.TENDA_MATRIX==='1'){
       const [w,h]=win.getContentSize()
       const samples=[]
       for(const [width,height,...scales] of [[980,680,1,1.25,1.5],[1280,720,1,1.25],[1366,768,1,1.25],[1440,900,1,1.25,1.5],[1920,1080,1,1.25,1.5],[2560,1440,1,1.5],[3840,2160,1.5,2]]){
        win.setContentSize(width,height)
        for(const scale of scales){
         win.webContents.setZoomFactor(scale);await wait(130)
         samples.push({width,height,scale,...await evaluate(win,"({w:innerWidth,h:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1})")})
        }
       }
       fs.writeFileSync(path.join(output,'layout.json'),JSON.stringify(samples))
       win.webContents.setZoomFactor(1);win.setContentSize(w,h)
       if(samples.some(s=>s.overflow))throw Error('Dashboard produced horizontal scroll')
       findings.checks.push('17 dashboard viewport and scale combinations')
      }
      for(const [page,file] of [['Diagnóstico','diagnosis'],['Histórico de quedas','incidents'],['Teste de velocidade','speed'],['Franquia','allowance'],['Notificações','notifications'],['Proteção do painel','protection'],['Minhas redes','networks']]){await clickText(win,page,'.nav-item');await wait(350);await screenshot(win,file);
       if(file==='incidents'){
        if(packagedVersion==='1.1.1'||!packagedAsar){
         await until(()=>evaluate(win,"!!document.querySelector('.calendar-days button:enabled')"))
         const opened=await evaluate(win,"(()=>{const b=document.querySelector('.calendar-days button:enabled');b.click();return b.getAttribute('aria-label')})()")
         await until(()=>evaluate(win,"!!document.querySelector('.incident-calendar [role=status]')"))
         if(!opened.includes('registros'))throw Error('Day lacks an accessible label')
         await screenshot(win,'calendar')
         findings.checks.push('incident calendar day details')
        }
        for(const format of ['pdf','csv']){
         const r=await evaluate(win,"window.tenda.incidentExport({from:Date.now()-86400000,to:Date.now(),format:'"+format+"'})")
         if(!r.ok||!r.data)throw Error('Report export failed '+format)
        }
        findings.checks.push('incident PDF and CSV exports')
       }
       findings.checks.push(page)}
      if(!(await evaluate(win,"window.tenda.diagnosis()")).ok)throw Error('Diagnosis unavailable')
      const panel=await evaluate(win,"window.tenda.panelRead()");if(!panel.ok||!panel.data.order.includes('mesh'))throw Error('Panel unavailable');
      if((await evaluate(win,"window.tenda.startSpeed(50)")).ok)throw Error('External test in demo');
      if((await evaluate(win,"window.tenda.markLocation({node:'unknown',room:'A',x:1,y:1,dbm:null})")).ok)throw Error('Unknown node accepted');
      if(!(await evaluate(win,"window.tenda.networks({op:'save',name:'Lab'})")).ok)throw Error('Profile unavailable')
      if(!(await evaluate(win,"window.tenda.presets({name:'Noite',led:'disabled'})")).ok)throw Error('Preset unavailable')
      await clickText(win,'Preferências','.nav-item');await wait(200);await screenshot(win,'appearance');
      await evaluate(win,"(()=>{const e=document.querySelector('.sheet select');e.value='light';e.dispatchEvent(new Event('change',{bubbles:true}))})()")
      await until(()=>evaluate(win,"!!document.querySelector('.theme-light')"))
      await screenshot(win,'light')
      await evaluate(win,"(()=>{const e=document.querySelector('.sheet select');e.value='dark';e.dispatchEvent(new Event('change',{bubbles:true}))})()")
      await until(()=>evaluate(win,"!!document.querySelector('.theme-dark')"))
      findings.checks.push('theme persistence via IPC')
      await clickText(win,'Visão geral','.nav-item');
      findings.checks.push('settings and profile layout');findings.checks.push('demo overview and polling');
      await clickText(win,'Monitoramento','.nav-item');await wait(2200);
      await until(()=>evaluate(win,`document.querySelector('.monitor-series-layer[data-painted]') !== null`));
      await screenshot(win,'monitor-overview');
      const initialHistoryCalls=historyCalls;await wait(1500);if(historyCalls!==initialHistoryCalls)throw Error('Per-second history polling still active');findings.checks.push('incremental chart stream without history polling');
      win.webContents.beginFrameSubscription(()=>{});await evaluate(win,"window.chartStrokes=0;window.originalStroke=CanvasRenderingContext2D.prototype.stroke;CanvasRenderingContext2D.prototype.stroke=function(...args){if(this.canvas.classList.contains('monitor-series-layer'))window.chartStrokes++;return window.originalStroke.apply(this,args)};true");
      await wait(150);const moving=await evaluate(win,'window.chartStrokes');if(moving<2)throw Error('Chart animation not moving');
      win.webContents.setBackgroundThrottling(true);win.hide();await wait(200);findings.hiddenDocument=await evaluate(win,'document.hidden');const frozen=await evaluate(win,'window.chartStrokes');await wait(300);if(await evaluate(win,'document.hidden')&&await evaluate(win,'window.chartStrokes')!==frozen)throw Error('Hidden chart still drawing');win.webContents.setBackgroundThrottling(false);await wait(150);win.webContents.endFrameSubscription();findings.checks.push('canvas animation and hidden-window pause');

      const monitor=await evaluate(win,'window.tenda.monitoringStatus()');if(!monitor.ok||!monitor.data.storage.healthy||monitor.data.clients.length<5)throw Error('Monitor collector or SQLite worker failed');
      const history=await evaluate(win,`window.tenda.monitoringHistory({period:'5m'})`);if(!history.ok||history.data.points.length<2||BigInt(history.data.summary.downloadBytes??'0')<=0n)throw Error('Monitor history or real-counter delta failed');
      const unauthorized=await evaluate(win,`window.tenda.monitoringSaveSettings({downloadMbps:100,uploadMbps:20,alerts:true,muted:false,latencyMs:100,lossPercent:5,cpuPercent:80,memoryPercent:90,saturationPercent:90,host:'8.8.8.8'})`);if(unauthorized.ok||unauthorized.error.code!=='VALIDATION')throw Error('Monitoring IPC whitelist failed');
      findings.checks.push('monitoring collector, SQLite history, counter deltas and IPC validation');
      for(const kind of ['traffic','devices','quality','events','resources']){const exported=await evaluate(win,`window.tenda.exportMonitoring({period:'5m',kind:${JSON.stringify(kind)}})`);if(!exported.ok||!exported.data.saved||!fs.existsSync(path.join(output,`TendaWiFi-${kind}-5m.csv`)))throw Error('CSV export failed: '+kind);}findings.checks.push('all five CSV export types');
      const changed=await evaluate(win,`(async()=>{const current=await window.tenda.monitoringStatus();return window.tenda.monitoringSaveSettings({...current.data.settings,downloadMbps:500,uploadMbps:100,muted:true})})()`);if(!changed.ok||changed.data.downloadMbps!==500)throw Error('Monitoring settings save failed');
      await evaluate(win,`document.querySelector('[aria-label="Configurar monitoramento"]').click()`);await until(()=>evaluate(win,`!!document.querySelector('.monitor-settings')`));await screenshot(win,'monitor-settings');await clickText(win,'Cancelar');findings.checks.push('monitoring preferences');
      for(const label of ['Dispositivos','Qualidade','Recursos','Eventos']){await clickText(win,label,'.monitor-tabs button');await wait(200);await screenshot(win,'monitor-'+{'Dispositivos':'devices','Qualidade':'quality','Recursos':'resources','Eventos':'events'}[label]);}
      const resourceHistory=await evaluate(win,"window.tenda.monitoringHistory({period:'5m'})");if(!resourceHistory.ok||resourceHistory.data.resources?.length!==1)throw Error('Diagnostic sample missing or duplicated');findings.checks.push('one completed diagnostic resource sample');
      const observation=await evaluate(win,"window.tenda.observationReport({range:'today'})");if(!observation.ok||BigInt(observation.data.totals.measuredDown)<=0n||observation.data.devices.length<5)throw Error('Observation volumes or inventory missing');
      for(const kind of ['volumes','inventory','events']){const exported=await evaluate(win,`window.tenda.exportObservation({range:'today',kind:'${kind}'})`);if(!exported.ok||!exported.data.saved)throw Error('Observation export failed: '+kind);}findings.checks.push('calendar volume, inventory and event CSV exports');
      const forgedDevice=await evaluate(win,"window.tenda.observationDevice({range:'today',deviceMac:'02:FF:FF:FF:FF:FF'})");if(forgedDevice.ok||forgedDevice.error.code!=='FORBIDDEN')throw Error('Historical device ownership failed');
      await clickText(win,'Consumo','.monitor-tabs button');await until(()=>evaluate(win,"Boolean(document.querySelector('.volume-chart canvas'))"));await screenshot(win,'monitor-consumption');
      await clickText(win,'Dispositivos','.monitor-tabs button');await until(()=>evaluate(win,"document.querySelectorAll('.inventory-ranking li').length>0"));await evaluate(win,"document.querySelector('.monitor-device-link').click()");await until(()=>evaluate(win,"!!document.querySelector('.device-drawer .inventory-details')"));await screenshot(win,'monitor-device-profile');await evaluate(win,"document.querySelector('[aria-label=\"Fechar perfil\"]').click()");findings.checks.push('calendar consumption, persistent inventory, detail drawer and ownership');
      if(await evaluate(win,"typeof window.tenda.observationQuality === 'function'")){
      await clickText(win,'Wi-Fi/Mesh','.monitor-tabs button');await until(()=>evaluate(win,"!!document.querySelector('.wm-node-table,.wifi-mesh-grid')"));await screenshot(win,'monitor-wifi-mesh');const quality=await evaluate(win,"window.tenda.observationQuality({range:'today'})");if(!quality.ok||quality.data.nodes.length!==4||quality.data.samples.filter(s=>s.kind==='dns').length<2)throw Error('WiFi Mesh quality history failed');findings.checks.push('radio channels, mesh node health and independent DNS history');
      if(await evaluate(win,"!!document.querySelector('.wm-node-table')")){
        if(await evaluate(win,"document.querySelectorAll('.wm-node-row').length")!==4||await evaluate(win,"document.querySelectorAll('.wm-node-details').length")!==0)throw Error('Mesh comparison table is not initially collapsed');
        await evaluate(win,"document.querySelector('.wm-nodes').scrollIntoView({block:'start'})");await screenshot(win,'monitor-wifi-mesh-comparison');
        await evaluate(win,"document.querySelector('.wm-expand').click()");await until(()=>evaluate(win,"!!document.querySelector('.wm-node-details .wm-client-table')"));await evaluate(win,"document.querySelector('.wm-node-details').scrollIntoView({block:'start'})");await screenshot(win,'monitor-wifi-mesh-details');
        await evaluate(win,"document.querySelector('.wm-expand').click();window.scrollTo(0,0)");if(await evaluate(win,"document.querySelectorAll('.wm-node-details').length")!==0)throw Error('Mesh details did not collapse');findings.checks.push('Wi-Fi Mesh comparison table and expandable client metrics');
      }
      }
      if(await evaluate(win,"typeof window.tenda.observationReports==='function'")){
        findings.stage='widget customization';await clickText(win,'Vis\u00e3o geral','.monitor-tabs button');await until(()=>evaluate(win,"Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Personalizar widgets'&&!b.disabled)"));await clickText(win,'Personalizar widgets');await until(()=>evaluate(win,"!!document.querySelector('[role=dialog]')"));await evaluate(win,"document.querySelector('[aria-label=\"Mover Eventos recentes para cima\"]').click()");await clickText(win,'Salvar organiza\u00e7\u00e3o');await until(()=>evaluate(win,"!document.querySelector('[role=dialog]')"));const layout=await evaluate(win,"window.tenda.observationLayout()");if(!layout.ok||layout.data.order[3]!=='events')throw Error('Widget order was not persisted');
        const badLayout=await evaluate(win,"window.tenda.saveObservationLayout({order:['summary','traffic','capacity','insights','events'],hidden:[],url:'https://evil.invalid'})");if(badLayout.ok||badLayout.error.code!=='VALIDATION')throw Error('Widget whitelist failed');
        findings.stage='reports';await clickText(win,'Relat\u00f3rios','.monitor-tabs button');await until(()=>evaluate(win,"document.querySelectorAll('.heat-cell').length===168"));await screenshot(win,'monitor-reports');const intel=await evaluate(win,"window.tenda.observationIntelligence({range:'month'})");if(!intel.ok||intel.data.baseline.ready||intel.data.projection.monthlyBytes!==null)throw Error('Insufficient history was fabricated');findings.checks.push('reports, insufficient-history gates and persistent widget whitelist');
      }
      const beforeClose=(await evaluate(win,'window.tenda.monitoringStatus()')).data.sampledAt;win.close();if(win.isDestroyed())throw Error('Close-to-tray failed');await wait(1200);const afterClose=(await evaluate(win,'window.tenda.monitoringStatus()')).data.sampledAt;if(afterClose<=beforeClose)throw Error('Background collection stopped');findings.checks.push('close to tray continues collection');
      await evaluate(win,'window.tenda.monitoringPause({paused:true})');const pausedAt=(await evaluate(win,'window.tenda.monitoringStatus()')).data.sampledAt;await wait(1200);if((await evaluate(win,'window.tenda.monitoringStatus()')).data.sampledAt!==pausedAt)throw Error('Paused collector made a new sample');await evaluate(win,'window.tenda.monitoringPause({paused:false})');findings.checks.push('monitor pause and resume');
      const features=await evaluate(win,'window.tenda.features()');if(!features.ok||features.data.length<28)throw Error('Feature catalog missing');
      for(const feature of features.data.filter(f=>f.available!==false)){
        const result=await evaluate(win,`window.tenda.readFeature({id:${JSON.stringify(feature.id)}})`);
        if(!result.ok)throw Error('Feature read failed: '+feature.id+' '+result.error.message);
      }findings.checks.push('all available feature snapshots');
      for(const page of ['Rede Mesh','Dispositivos','Wi-Fi','Internet e rede','Segurança','Sistema','Manutenção','Registros']){
        await clickText(win,page,'.nav-item');await wait(180);
        if(page==='Wi-Fi')await wait(100);
        const text=await evaluate(win,'document.body.innerText');if(!text.includes(page))throw Error('Page did not open: '+page);
        const name={'Rede Mesh':'mesh','Dispositivos':'clients','Wi-Fi':'wifi','Internet e rede':'network','Segurança':'security','Sistema':'system','Manutenção':'maintenance','Registros':'logs'}[page];await screenshot(win,name);
        findings.checks.push('page '+page);
      }
      await clickText(win,'Rede Mesh','.nav-item');
      const meshTargets=await evaluate(win,'window.tenda.mesh()');const primary=meshTargets.data.find(node=>node.primary),satellites=meshTargets.data.filter(node=>!node.primary&&node.online),offlineNode=meshTargets.data.find(node=>!node.online);
      const openNode=async(node,source='card')=>{await evaluate(win,source==='card'?`Array.from(document.querySelectorAll('.mesh-node-card')).find(e=>e.querySelector('h3').textContent===${JSON.stringify(node.name)}).click()`:`Array.from(document.querySelectorAll('.topology-node')).find(e=>e.getAttribute('aria-label').startsWith(${JSON.stringify(node.name+',')})).dispatchEvent(new MouseEvent('click',{bubbles:true}))`);await until(()=>evaluate(win,"!!document.querySelector('[role=dialog]')"));};
      await openNode(primary);
      if(await evaluate(win,"!!document.querySelector('[role=dialog]')"))await evaluate(win,"document.querySelector('[aria-label=\"Fechar janela\"]').click()");
      await clickText(win,'Visão geral','.nav-item');await openNode(primary,'topology');
      if(await evaluate(win,"!!document.querySelector('.node-detail-footer')")){
        const initialApplies=applyCalls.length;
        await screenshot(win,'node-reboot-primary');await clickText(win,'Reiniciar nó');await until(()=>evaluate(win,"!!document.querySelector('.preview-summary')"));
        if(!await evaluate(win,`document.querySelector('[role=dialog]').innerText.includes(${JSON.stringify(primary.id)})&&document.querySelector('[role=dialog]').innerText.includes('toda a rede')`))throw Error('Primary reboot review has the wrong target or warning');await screenshot(win,'node-reboot-primary-review');await clickText(win,'Cancelar');
        if(applyCalls.length!==initialApplies)throw Error('Cancelled reboot was applied');
        await clickText(win,'Rede Mesh','.nav-item');await openNode(satellites[0],'topology');await clickText(win,'Reiniciar nó');await until(()=>evaluate(win,"!!document.querySelector('.preview-summary')"));if(rebootCalls.at(-1).nodeId!==satellites[0].id)throw Error('Mesh diagram sent the wrong reboot target');await clickText(win,'Cancelar');
        findings.checks.push('node reboot from overview and mesh diagrams with explicit target review and cancel');
        await openNode(satellites[0]);await clickText(win,'Manutenção','.node-detail-footer button');await until(()=>evaluate(win,"!!document.querySelector('[aria-label=\"Equipamento para manutenção\"]')"));if(await evaluate(win,"document.querySelector('[aria-label=\"Equipamento para manutenção\"]').value")!==satellites[0].id)throw Error('Node maintenance target reset to the primary');
        await clickText(win,'Rede Mesh','.nav-item');await openNode(offlineNode);if(!await evaluate(win,"Array.from(document.querySelectorAll('.node-detail-footer button')).find(b=>b.textContent.trim()==='Reiniciar nó').disabled"))throw Error('Offline node reboot is enabled');await evaluate(win,"document.querySelector('[aria-label=\"Fechar janela\"]').click()");
        await openNode(satellites[1]);nodeMutation={id:satellites[1].id,kind:'offline'};await until(()=>evaluate(win,"Array.from(document.querySelectorAll('.node-detail-footer button')).find(b=>b.textContent.trim()==='Reiniciar nó').disabled"));nodeMutation={id:satellites[1].id,kind:'removed'};await until(()=>evaluate(win,"document.querySelector('[role=dialog]').innerText.includes('Indisponível')"));nodeMutation=null;await until(()=>evaluate(win,"!Array.from(document.querySelectorAll('.node-detail-footer button')).find(b=>b.textContent.trim()==='Reiniciar nó').disabled"));
        findings.stage='resize node modal';win.setContentSize(980,900);win.webContents.setZoomFactor(1.5);await wait(100);if(!await evaluate(win,"(()=>{const modal=document.querySelector('[role=dialog]').getBoundingClientRect();return [...document.querySelectorAll('.node-detail-footer button')].every(b=>{const r=b.getBoundingClientRect();return r.left>=modal.left&&r.right<=modal.right+1})})()"))throw Error('Node modal footer overflows');await screenshot(win,'node-reboot-small');win.webContents.setZoomFactor(1);win.setContentSize(1440,960);
        await evaluate(win,"document.querySelector('[aria-label=\"Fechar janela\"]').focus()");win.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab',modifiers:['shift']});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab',modifiers:['shift']});if(!await evaluate(win,"document.activeElement.textContent.trim()==='Ver dispositivos'"))throw Error('Node modal keyboard focus escapes');win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await until(()=>evaluate(win,"!document.querySelector('[role=dialog]')"));findings.checks.push('node maintenance context, live offline and removed nodes, responsive footer and keyboard focus');
        await openNode(satellites[0]);const beforeReboots=rebootCalls.length,beforeCancel=cancelCalls.length;nextRebootDelay=700;await evaluate(win,"(()=>{const b=[...document.querySelectorAll('.node-detail-footer button')].find(b=>b.textContent.trim()==='Reiniciar nó');b.click();b.click()})()");await until(()=>evaluate(win,"document.querySelector('.node-detail-footer').innerText.includes('Preparando')"));await evaluate(win,"document.querySelector('[aria-label=\"Fechar janela\"]').click()");await until(async()=>cancelCalls.length>beforeCancel);if(rebootCalls.length!==beforeReboots+1||applyCalls.length!==initialApplies||await evaluate(win,"!!document.querySelector('[role=dialog]')"))throw Error('Duplicate or late node reboot review');findings.checks.push('node reboot double-click guard and cancellation of a late review');
        for(const node of satellites){await openNode(node);await clickText(win,'Reiniciar nó');await until(()=>evaluate(win,"!!document.querySelector('.confirmation-check input')"));if(rebootCalls.at(-1).nodeId!==node.id)throw Error('Node card sent wrong reboot target');await screenshot(win,'node-reboot-satellite-review');await evaluate(win,"document.querySelector('.confirmation-check input').click()");await clickText(win,'Confirmar e aplicar');await until(()=>evaluate(win,"!document.querySelector('[role=dialog]')"));const current=await evaluate(win,'window.tenda.connection()');if(!current.ok||!current.data.connected)throw Error('Satellite reboot disconnected controller session');}
        if(applyCalls.length!==initialApplies+satellites.length)throw Error('Reboot apply count mismatch');findings.checks.push('individual confirmed demo satellite reboots preserve the controller session');
      }else await evaluate(win,"document.querySelector('[aria-label=\"Fechar janela\"]').click()");
      await clickText(win,'Manutenção','.nav-item');await wait(100);await clickText(win,'Reiniciar');
      await until(()=>evaluate(win,`Boolean(document.querySelector('[role="dialog"]'))`));
      await screenshot(win,'confirmation');
      if(!await evaluate(win,`document.querySelector('[role="dialog"]').innerText.includes('Reiniciar')`))throw Error('Review details missing');
      await clickText(win,'Cancelar');findings.checks.push('maintenance review and cancel');
      for(const index of [0,1]){
        await evaluate(win,`(()=>{const select=document.querySelector('[aria-label="Equipamento para manuten\u00e7\u00e3o"]');select.value=select.options[${index}].value;select.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
        await clickText(win,'Otimizar rede');await until(()=>evaluate(win,"Boolean(document.querySelector('[role=dialog]'))"));
        const review=await evaluate(win,"document.querySelector('[role=dialog]').innerText");if(!review.includes('Mesh')||!review.includes('rede atual'))throw Error('Global optimization target rejected');await clickText(win,'Cancelar');
      }findings.checks.push('global mesh optimization with primary and secondary selected');
      const rejected=await evaluate(win,`window.tenda.prepareAction({action:'reboot',nodeId:'NOT-OWNED'})`);if(rejected.ok||rejected.error.code!=='FORBIDDEN')throw Error('Ownership validation failed');
      const schema=await evaluate(win,`window.tenda.connect({host:'192.168.0.1',password:'do-not-send',extra:true})`);if(schema.ok||schema.error.code!=='VALIDATION')throw Error('IPC whitelist failed');findings.checks.push('IPC schema and ownership');
      await clickText(win,'Minhas redes','.nav-item');await clickText(win,'Painel permanente');await until(()=>evaluate(win,"document.body.innerText.includes('Sair do painel')"))
      if((await evaluate(win,"window.tenda.prepareAction({action:'reboot'})")).ok)throw Error('Kiosk mutation accepted')
      await screenshot(win,'display');await clickText(win,'Sair do painel');await until(()=>evaluate(win,"!!document.querySelector('.nav-item')"));findings.checks.push('saved networks, presets, read-only display');
      await clickText(win,'Encerrar sessão');await until(()=>evaluate(win,`!document.querySelector('.app-shell')`));findings.checks.push('logout');
      if(findings.errors.length)throw Error('Erro de console durante o teste desktop')
      findings.success=true;
    }catch(error){findings.success=false;findings.failure=error.message;}
    finally{fs.writeFileSync(path.join(output,'smoke.json'),JSON.stringify(findings,null,2));fs.writeFileSync(path.join(output,'smoke-'+packagedVersion+(packagedAsar?'-asar':'')+'.json'),JSON.stringify(findings,null,2));console.log(JSON.stringify(findings,null,2));app.exit(findings.success?0:1);}
  });
});
setTimeout(()=>{findings.success=false;findings.failure='Smoke deadline exceeded';fs.writeFileSync(path.join(output,'smoke.json'),JSON.stringify(findings,null,2));app.exit(1);},120000).unref();
require(packagedAsar?path.resolve('release/'+packagedVersion+'/win-unpacked/resources/app.asar/out/main.cjs'):'../out/main.cjs');
