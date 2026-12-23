/* Independent, deterministic synthetic records; never accesses external systems. */
const orderflowDemo = (() => {
  const date = i => new Date(Date.UTC(2026,5,30-i)).toISOString().slice(0,10);
  const reps = ['Representante A','Representante B','Representante C','Representante D'];
  const transactions = ['Venda','Reposição','Transferência'];
  const categories = ['Alimentos','Higiene','Limpeza','Utilidades'];
  let seed=8367;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const orders=[];
  for(let d=0;d<21;d++){
    const count=75+Math.floor(rand()*155);
    for(let j=0;j<count;j++){
      const r=rand(), status=r<.64?'F':r<.82?'L':r<.96?'P':'C';
      const value=+(150+rand()*3900).toFixed(2), carga=status==='F'&&rand()>.14, saiu=carga&&rand()>.22;
      orders.push({PEDIDO:100000+orders.length,DATA_EMISSAO:date(d),POSICAO:status,CLIENTE:500+Math.floor(rand()*160),REPRESENTANTE:reps[Math.floor(rand()*reps.length)],TRANSACAO:transactions[Math.floor(rand()*transactions.length)],CATEGORIA:categories[Math.floor(rand()*categories.length)],DIAS_ABERTO:d,SKUS:1+Math.floor(rand()*21),VOLUMES:2+Math.floor(rand()*35),VALOR_PEDIDO:value,carga,saiu});
    }
  }
  const fields=['PEDIDO','DATA_EMISSAO','POSICAO','CLIENTE','REPRESENTANTE','TRANSACAO','CATEGORIA','DIAS_ABERTO','SKUS','VOLUMES','VALOR_PEDIDO'];
  const isOpen=o=>['L','P'].includes(o.POSICAO), isFat=o=>o.POSICAO==='F', isCancel=o=>o.POSICAO==='C';
  const match=(f)=>orders.filter(o=>(!f.start||o.DATA_EMISSAO>=f.start)&&(!f.end||o.DATA_EMISSAO<=f.end)&&(!f.rep||o.REPRESENTANTE===f.rep)&&(!f.trans||o.TRANSACAO===f.trans)&&(!f.category||o.CATEGORIA===f.category));
  const sum=(rows,key)=>Math.round(rows.reduce((a,o)=>a+o[key],0)*100)/100;
  function summarize(rows){
    const open=rows.filter(isOpen), fat=rows.filter(isFat), cancelled=rows.filter(isCancel), digit=open.filter(o=>o.POSICAO==='P'), proc=open.filter(o=>o.POSICAO==='L'), loaded=fat.filter(o=>o.carga), gone=loaded.filter(o=>o.saiu);
    return {emitidos:rows.length,abertos:open.length,digitados:digit.length,processados:proc.length,faturados:fat.length,faturados_coorte:fat.length,cancelados:cancelled.length,sem_carga:fat.length-loaded.length,cargas:loaded.length,saidas:gone.length,saidas_coorte:gone.length,sem_saida:loaded.length-gone.length,valor_aberto:sum(open,'VALOR_PEDIDO'),valor_faturado:sum(fat,'VALOR_PEDIDO'),valor_faturado_coorte:sum(fat,'VALOR_PEDIDO'),valor_emitido:sum(rows,'VALOR_PEDIDO'),notas:fat.length,nfs_canceladas:cancelled.length,com_carga:loaded.length,pedidos_sairam:gone.length,sku_medio:open.length?sum(open,'SKUS')/open.length:null,volume_medio:open.length?sum(open,'VOLUMES')/open.length:null,ticket_medio:open.length?sum(open,'VALOR_PEDIDO')/open.length:null,valor_digitado:sum(digit,'VALOR_PEDIDO'),valor_processado:sum(proc,'VALOR_PEDIDO')};
  }
  const asOf='2026-06-30T15:00:00Z';
  function detail(metric,f){
    let rows=match(f);
    if(metric==='consulta') rows=orders.filter(o=>(!f.pedido||String(o.PEDIDO)===f.pedido)&&(!f.cliente||String(o.CLIENTE)===f.cliente));
    else if(['antigos','abertos','valor_aberto','ticket_medio','sku_medio','volume_medio'].includes(metric))rows=rows.filter(isOpen);
    else if(['digitados','valor_digitado'].includes(metric))rows=rows.filter(o=>o.POSICAO==='P');
    else if(['processados','valor_processado'].includes(metric))rows=rows.filter(o=>o.POSICAO==='L');
    else if(['faturados','faturados_coorte','valor_faturado','valor_faturado_coorte','notas'].includes(metric))rows=rows.filter(isFat);
    else if(['cancelados','nfs_canceladas'].includes(metric))rows=rows.filter(isCancel);
    else if(['sem_carga','sem_carga_10'].includes(metric))rows=rows.filter(o=>isFat(o)&&!o.carga&&(metric!=='sem_carga_10'||o.DIAS_ABERTO>=10));
    else if(['cargas','com_carga'].includes(metric))rows=rows.filter(o=>o.carga);
    else if(['saidas','saidas_coorte','pedidos_sairam'].includes(metric))rows=rows.filter(o=>o.saiu);
    else if(metric==='sem_saida')rows=rows.filter(o=>o.carga&&!o.saiu);
    return rows.sort((a,b)=>b.DIAS_ABERTO-a.DIAS_ABERTO||a.PEDIDO-b.PEDIDO);
  }
  const clean=o=>Object.fromEntries(fields.map(k=>[k,o[k]]));
  function request(url){
    const u=new URL(url,'https://demo.invalid'), f=Object.fromEntries(u.searchParams), metric=u.pathname.split('/').at(-1);
    if(metric==='dashboard'){
      const rows=match(f), oldest=detail('antigos',f), dates=[...new Set(rows.map(o=>o.DATA_EMISSAO))].sort().reverse();
      return {mode:'simulation',status:'online',updated_at:asOf,can_export:true,representatives:reps,transactions,categories,summary:summarize(rows),daily:dates.map(date=>({date,...summarize(rows.filter(o=>o.DATA_EMISSAO===date))})),oldest:{fields,rows:oldest.slice(0,150).map(clean),total:oldest.length},limitations:['Dados integralmente fictícios; sem integração com ERP.','Datas e valores são de um cenário estático. Nesta demo, faturamento e emissão usam a mesma data simplificada.','Limites e estados são exclusivamente demonstrativos.']};
    }
    const rows=detail(metric,f), offset=+f.offset||0, limit=+f.limit||100;
    return {label:metric==='consulta'?'Consulta de pedidos':metric==='antigos'?'Pedidos mais antigos':metric==='sem_carga_10'?'Faturados sem carga há 10 dias':metric.replaceAll('_',' '),total:rows.length,updated_at:asOf,fields,rows:rows.slice(offset,offset+limit).map(clean)};
  }
  function exportURL(metric,f){
    const csv=[fields.join(';'),...detail(metric,f).map(o=>fields.map(k=>'"'+String(o[k]).replaceAll('"','""')+'"').join(';'))].join('\r\n');
    return URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  }
  return {request,exportURL};
})();
