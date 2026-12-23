'use strict';

// 1. Indicadores e limites visuais
const $ = id => document.getElementById(id);
const labels = {
    emitidos: 'Emitidos',
    abertos: 'Em aberto',
    digitados: 'Ag. processamento',
    processados: 'Ag. faturamento',
    faturados: 'Faturados no período',
    faturados_coorte: 'Faturados da emissão',
    cancelados: 'Cancelados',
    sem_carga: 'Fat. sem vínculo',
    cargas: 'Cargas montadas',
    saidas: 'Saídas no período',
    saidas_coorte: 'Saídas das montadas',
    sem_saida: 'Carga sem saída confirmada',
    valor_aberto: 'Valor em aberto',
    valor_faturado: 'Faturamento no período',
    valor_faturado_coorte: 'Faturamento da emissão',
    valor_emitido: 'Valor emitido',
    notas: 'Notas fiscais', nfs_canceladas: 'NFs canceladas',
    com_carga: 'Pedidos com carga', pedidos_sairam: 'Pedidos com saída registrada',
    sku_medio: 'SKU por pedido', volume_medio: 'Volumes por pedido', ticket_medio: 'Ticket médio',
    valor_digitado: 'Valor aguardando processamento', valor_processado: 'Valor aguardando faturamento',
};

// Limites independentes: quantidade, percentual ou dias em aberto.
const rules = {
    abertos: { type: 'count', limits: [100, 250] },
    digitados: { type: 'count', limits: [100, 250] },
    processados: { type: 'count', limits: [100, 250] },
    sem_carga: { type: 'count', limits: [100, 250] },
    sem_saida: { type: 'count', limits: [1, 5] },
    valor_aberto: { type: 'lowRatio', denominator: 'valor_emitido', limits: [10, 30] },
    cancelados: { type: 'lowRatio', denominator: 'emitidos', limits: [2, 5] },
    faturados_coorte: { type: 'highRatio', denominator: 'emitidos', limits: [50, 90] },
    valor_faturado_coorte: { type: 'highRatio', denominator: 'valor_emitido', limits: [50, 90] },
    saidas_coorte: { type: 'highRatio', denominator: 'cargas', limits: [50, 90] },
    nfs_canceladas: { type: 'count', limits: [1, 5] },
    com_carga: { type: 'count', limits: [100, 250] },
    pedidos_sairam: { type: 'highRatio', denominator: 'faturados', limits: [50, 90] },
    idade: { type: 'days', limits: [3, 7] },
};

const defaults = () => Object.fromEntries(
    Object.entries(rules).map(([k, r]) => [k, [...r.limits]])
);
let thresholds = defaults();
function validLimits(key, a, b) {
    const max = rules[key].denominator ? 100 : 1000000;
    return Number.isSafeInteger(a) && Number.isSafeInteger(b) && a >= 1 && b > a && b <= max;
}
try {
    const stored = JSON.parse(sessionStorage.getItem('orderflow-limits-v11'));
    for (const key of Object.keys(rules)) {
        const v = stored?.[key];
        if (Array.isArray(v) && validLimits(key, v[0], v[1])) thresholds[key] = v;
    }
} catch { /* Preferências inválidas não impedem o carregamento. */ }

let current = null;
let busy = false;
let timer = null;
let active = {};
let revision = 0;
let detailState = null;
let detailRevision = 0;
const number = new Intl.NumberFormat('pt-BR');
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const average = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

function fmt(value, key) {
    if (value == null) return '—';
    if (key === 'sku_medio' || key === 'volume_medio') return average.format(Number(value));
    return (key?.startsWith('valor_') || key === 'ticket_medio') ? money.format(Number(value)) : number.format(Number(value));
}
function el(tag, text, cls) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (cls) element.className = cls;
    return element;
}

// A cor não depende do número bruto quando o indicador é de conversão.
function evaluate(key, value, row = {}) {
    if (value == null || !Number.isFinite(Number(value))) return { color: 'unknown', text: 'Indisponível' };
    const rule = rules[key];
    if (!rule) return { color: 'neutral', text: 'Referência' };
    const [a, b] = thresholds[key];
    let score = Number(value);
    let suffix = '';
    if (rule.denominator) {
        const denominator = row[rule.denominator];
        if (denominator == null || Number(denominator) <= 0) return { color: 'unknown', text: 'Sem base comparável' };
        score = score / Number(denominator) * 100;
        if (!Number.isFinite(score) || score < 0 || score > 100.000001) {
            return { color: 'unknown', text: 'Relação a validar' };
        }
        suffix = ' · ' + percent.format(score) + '%';
    }
    let color;
    if (rule.type === 'highRatio') color = score >= b ? 'good' : score >= a ? 'attention' : 'critical';
    else if (rule.type === 'days') color = score >= b ? 'critical' : score >= a ? 'attention' : 'good';
    else color = score > b ? 'critical' : score >= a ? 'attention' : 'good';
    const text = { good: 'Controlado', attention: 'Atenção', critical: 'Crítico' }[color];
    return { color, text: (score === 0 && rule.type === 'count' ? 'Sem pendências' : text) + suffix, ratio: suffix ? percent.format(score) + '%' : null };
}

// 2. Consulta da API e atualização automática
function params(filters) {
    const q = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) q.set(key, value);
    return q;
}
function formatDay(d) { return d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—'; }
function readFilters() { return { start: $('start').value, end: $('end').value, rep: $('rep').value, trans: $('trans').value, category: $('category').value }; }
async function get(url) { return orderflowDemo.request(url); }
function schedule(seconds = 30) {
    clearTimeout(timer);
    timer = setTimeout(load, seconds * 1000);
}
async function load() {
    if (busy) return;
    busy = true;
    const rev = revision;
    try {
        const data = await get('/api/dashboard?' + params(active));
        if (rev !== revision) return;
        current = data;
        render(data);
    } catch {
        if (rev === revision) {
            $('connection').textContent = current ? 'Dados desatualizados' : 'Aguardando dados';
            $('connection').className = 'status stale';
            $('notice').textContent = current ? 'Falha na atualização. Última leitura válida preservada.' : 'Aguardando dados sintéticos.';
        }
    } finally {
        busy = false;
        if (rev !== revision) load();
        else if (current?.dynamic_simulation || !['snapshot', 'simulation'].includes(current?.mode)) schedule(current?.poll_seconds || 5);
        else clearTimeout(timer);
    }
}

// 3. Cartões: número neutro e status discreto, sem faixa colorida.
function renderCards(summary) {
    // Os oito indicadores do painel antigo, com valor secundário e status discreto.
    const cards = [
        ['emitidos', 'Total emitido', 'valor_emitido'],
        ['faturados', 'Total faturado', 'valor_faturado', 'faturados_coorte'],
        ['abertos', 'Total em aberto', 'valor_aberto'],
        ['processados', 'Processados em aberto', 'valor_processado'],
        ['digitados', 'Digitados em aberto', 'valor_digitado'],
        ['notas', 'Notas fiscais válidas', 'nfs_canceladas'],
        ['sku_medio', 'SKU por pedido aberto', 'volume_medio'],
        ['ticket_medio', 'Ticket médio aberto', null],
    ];
    $('cards').replaceChildren(...cards.map(([key, label, secondary, colorKey]) => {
        const value = summary[key];
        const state = evaluate(colorKey || key, summary[colorKey || key], summary);
        const card = el('button', undefined, 'metric');
        const status = el('span', undefined, 'metric-status tone-' + state.color);
        status.append(el('span', undefined, 'status-dot'), el('span', colorKey ? 'Conversão da emissão: ' + state.text : state.text));
        card.append(el('small', label), el('strong', fmt(value, key)), status);
        if (secondary) {
            const caption = secondary === 'nfs_canceladas' ? ' NFs canceladas' : secondary === 'volume_medio' ? ' volumes/pedido' : '';
            const moneyState = secondary === 'valor_faturado' ? evaluate('valor_faturado_coorte', summary.valor_faturado_coorte, summary) : null;
            const hint = el('span', fmt(summary[secondary], secondary) + caption, 'hint');
            if (moneyState) hint.append(el('span', moneyState.ratio ? ' · ' + moneyState.ratio : ' · —', 'tone-' + moneyState.color));
            card.append(hint);
        }
        card.disabled = value == null;
        card.addEventListener('click', () => openDetail(key, active));
        return card;
    }));
}

// 4. Tabela diária: cada coluna possui a sua própria interpretação.
function renderOps(summary) {
    const keys = ['sem_saida', 'sem_carga', 'cargas', 'cancelados', 'faturados_coorte', 'valor_faturado_coorte', 'valor_aberto', 'saidas_coorte'];
    $('ops-cards').replaceChildren(...keys.map(key => {
        const state = evaluate(key, summary[key], summary);
        const button = el('button', undefined, 'metric');
        const status = el('span', undefined, 'metric-status tone-' + state.color);
        status.append(el('span', undefined, 'status-dot'), el('span', state.text));
        button.append(el('small', labels[key]), el('strong', fmt(summary[key], key)), status);
        button.disabled = summary[key] == null;
        button.onclick = () => { $('ops-dialog').close(); openDetail(key, active); };
        return button;
    }));
}
function renderDaily(data, headId = 'daily-head', bodyId = 'daily') {
    // Valores por evento; cor de conversão calculada na coorte de emissão.
    const columns = [
        ['emitidos', 'Total emit.'], ['valor_emitido', 'Valor emit.'],
        ['valor_faturado', 'Valor fat.', 'valor_faturado_coorte'],
        ['digitados', 'Digit.'], ['processados', 'Proc.'],
        ['abertos', 'Total aberto'], ['valor_aberto', 'Valor aberto'],
        ['faturados', 'Total fat.', 'faturados_coorte'], ['nfs_canceladas', 'NFs canc.'],
        ['com_carga', 'Ped. c/carga'], ['sem_carga', 'Ped. s/carga'],
        ['pedidos_sairam', 'Ped. saíram'], ['saidas', 'Cargas saíram', 'saidas_coorte'],
    ];
    const head = el('tr');
    head.append(el('th', 'Data'), el('th', 'Dia'), ...columns.map(([key, label]) => el('th', label)));
    $(headId).replaceChildren(head);
    // Carregar todas as datas retornadas; a janela de rolagem limita apenas a altura.
    const rows = data.daily.map(row => {
        const tr = el('tr');
        const weekday = new Date(row.date + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
        tr.append(el('td', formatDay(row.date)), el('td', weekday));
        for (const [key, label, colorKey] of columns) {
            const td = el('td');
            const state = evaluate(colorKey || key, row[colorKey || key], row);
            const button = el('button', fmt(row[key], key), 'cell ' + (row[key] == null ? 'unknown' : state.color));
            if (state.ratio) button.append(el('small', state.ratio, 'cell-ratio'));
            button.title = (colorKey ? 'Cor pela coorte: ' : '') + state.text + ' · ' + fmt(row[key], key);
            button.setAttribute('aria-label', label + ': ' + fmt(row[key], key) + ' — ' + state.text);
            button.disabled = row[key] == null;
            button.addEventListener('click', () => openDetail(key, { ...active, start: row.date, end: row.date }));
            td.append(button);
            tr.append(td);
        }
        return tr;
    });
    if (!rows.length) rows.push(emptyRow(columns.length + 2, 'Nenhum registro para o período.'));
    $(bodyId).replaceChildren(...rows);
    $('daily-note').textContent = 'Faturados e valores por data da NF; cor pela conversão da emissão. Saídas de carga por evento; cor pela coorte de montagem. Pedidos com/sem carga e saíram: situação registrada dos faturados na data da NF. NFs canceladas por data de cancelamento.';
}
function emptyRow(columns, message) {
    const row = el('tr');
    const cell = el('td', message);
    cell.colSpan = columns;
    row.append(cell);
    return row;
}

// 5. Pedidos mais antigos: lista paginável e exportação completa do recorte.
const oldestLabels = {
    PEDIDO: 'Pedido', DATA_EMISSAO: 'Emissão', POSICAO: 'Situação', CLIENTE: 'Cliente',
    REPRESENTANTE: 'Rep.', TRANSACAO: 'Transação', CATEGORIA: 'Categoria', DIAS_ABERTO: 'Dias em aberto',
    SKUS: 'SKUs', VOLUMES: 'Volumes', VALOR_PEDIDO: 'Valor',
};
function fieldValue(key, value) {
    if (value == null) return '—';
    if (key.startsWith('VALOR')) return money.format(Number(value));
    if (key.startsWith('DATA_') || key.startsWith('DT')) return formatDay(value);
    if (key === 'POSICAO') return { L: 'Liberado', P: 'Pendente', F: 'Faturado', C: 'Cancelado', B: 'Bloqueado', M: 'Montado' }[value] || String(value);
    return String(value);
}
function renderOldest(data) {
    const { fields, rows, total } = data.oldest;
    // Carregar a lista retornada; a rolagem interna mantém o painel compacto.
    const visible = rows || [];
    const head = el('tr');
    head.append(...fields.map(key => el('th', oldestLabels[key] || key)));
    $('oldest-head').replaceChildren(head);
    $('oldest-body').replaceChildren(...(visible.length ? visible.map(record => {
        const tr = el('tr');
        for (const key of fields) {
            const td = el('td');
            const value = record[key];
            if (key === 'DIAS_ABERTO') {
                const status = evaluate('idade', value);
                const span = el('span', fieldValue(key, value), 'age-chip ' + status.color);
                span.title = status.text;
                td.append(span);
            } else td.textContent = fieldValue(key, value);
            tr.append(td);
        }
        return tr;
    }) : [emptyRow(fields.length, total == null ? 'Classificação de abertos indisponível.' : 'Nenhum pedido em aberto no recorte.')]));
    $('oldest-info').textContent = total == null ? 'Indisponível até validação dos estados.' : `${number.format(visible.length)} de ${number.format(total)} pedidos · role a tabela para ver mais.`;
    $('oldest-all').disabled = total == null || total === 0;
    $('oldest-export').hidden = total == null || total === 0 || !current?.can_export;
    $('oldest-export').href = orderflowDemo.exportURL('antigos', active);
    $('oldest-export').download = 'pedidos-antigos.csv';
}

// Gráficos SVG nativos, sem CDN, scripts externos ou HTML interpolado.
function svgElement(name, attributes = {}, content) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    if (content !== undefined) node.textContent = content;
    return node;
}
function drawChart(id, rows, profile = false) {
    const target = $(id);
    const width = Math.max(350, target.clientWidth - 18 || 720);
    const height = Math.max(85, target.clientHeight - 6 || 150);
    const left = 48, right = profile ? 40 : 12, top = 11, bottom = 19;
    const plotW = width - left - right, plotH = height - top - bottom;
    const svg = svgElement('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': profile ? 'Valor em aberto e médias por dia' : 'Emitidos, abertos e faturados por dia' });
    const keys = profile ? ['valor_aberto'] : ['emitidos', 'abertos', 'faturados'];
    const colors = profile ? ['#28bcd5'] : ['#56ce9d', '#f7b955', '#28bcd5'];
    const val = (r, k) => r[k] == null ? null : Number(r[k]) / (k === 'valor_aberto' ? 1000 : 1);
    const nice = v => Math.max(1, Math.ceil(v / (10 ** Math.floor(Math.log10(Math.max(1, v))))) * 10 ** Math.floor(Math.log10(Math.max(1, v))));
    const max = nice(Math.max(0, ...rows.flatMap(r => keys.map(k => val(r, k) ?? 0))));
    // Eixo secundário linear: usar até 40% da altura, com três intervalos inteiros.
    // Evita compressão excessiva pelo arredondamento em potências de dez.
    const peakMean = Math.max(0, ...rows.flatMap(r => ['sku_medio', 'volume_medio'].map(k => val(r, k) ?? 0)));
    const meanMax = 3 * Math.max(1, Math.ceil(peakMean / 1.2));
    const step = plotW / Math.max(1, rows.length), baseline = top + plotH;
    for (let i = 0; i <= 3; i++) {
        const y = top + plotH * i / 3;
        svg.append(svgElement('line', { x1: left, x2: width-right, y1: y, y2: y, stroke: '#2a4169', 'stroke-width': 0.7 }));
        svg.append(svgElement('text', { x: left-5, y: y+4, 'text-anchor': 'end', class: 'axis' }, number.format(Math.round(max*(1-i/3)))));
        if (profile) svg.append(svgElement('text', { x: width-right+5, y: y+4, class: 'axis' }, number.format(Math.round(meanMax*(1-i/3)))));
    }
    rows.forEach((r, i) => {
        const x = left + step * (i + .5), bw = Math.min(45, step * .70 / keys.length);
        keys.forEach((k, j) => {
            const v = val(r, k);
            if (v == null) return;
            const h = Math.max(0, v / max * plotH);
            const bar = svgElement('rect', { x: x + (j-keys.length/2)*bw, y: baseline-h, width: Math.max(1,bw-2), height: h, rx: 2, fill: colors[j] });
            bar.append(svgElement('title', {}, formatDay(r.date) + ' · ' + labels[k] + ': ' + fmt(r[k],k)));
            svg.append(bar);
        });
        svg.append(svgElement('text', { x, y: height-7, 'text-anchor':'middle', class:'axis' }, formatDay(r.date).slice(0,5)));
    });
    if (profile) {
        // Linhas discretas e marcadores separados no mesmo dia.
        const series = [
            { key: 'sku_medio', color: '#79e6a2', direction: -1 },
            { key: 'volume_medio', color: '#f7b955', direction: 1 },
        ];
        const offset = Math.min(5, step * 0.15);
        const previous = new Map();
        const segments = [];
        const markers = [];
        const valid = value => value != null && Number.isFinite(value);

        rows.forEach((row, i) => {
            const center = left + step * (i + 0.5);
            const day = Date.parse(String(row.date).slice(0, 10) + 'T00:00:00Z');
            const hasBoth = series.every(({ key }) => valid(val(row, key)));

            for (const { key, color, direction } of series) {
                const value = val(row, key);
                if (!valid(value)) {
                    previous.delete(key);
                    continue;
                }

                const x = center + (hasBoth ? direction * offset : 0);
                const y = baseline - value / meanMax * plotH;
                const last = previous.get(key);

                // Não ligar datas separadas por lacunas ou médias ausentes.
                if (last && day - last.day === 86400000) {
                    segments.push(svgElement('line', {
                        x1: last.x,
                        y1: last.y,
                        x2: x,
                        y2: y,
                        stroke: color,
                        'stroke-width': 1.8,
                        'stroke-linecap': 'round',
                    }));
                }
                previous.set(key, { x, y, day });

                const dot = svgElement('circle', {
                    cx: x,
                    cy: y,
                    r: 4,
                    fill: color,
                    stroke: '#101a36',
                    'stroke-width': 1,
                });
                dot.append(svgElement('title', {},
                    formatDay(row.date) + ' · ' + labels[key] + ': ' + fmt(row[key], key)
                ));
                markers.push(dot);
            }
        });

        // Desenhar as linhas antes dos pontos para manter os marcadores legíveis.
        svg.append(...segments, ...markers);
    }
    if (!rows.length) svg.append(svgElement('text',{x:width/2,y:height/2,'text-anchor':'middle',class:'axis'},'Sem dados no período'));
    $(id).replaceChildren(svg);
}
function renderChart(data) {
    const rows = data.daily.slice(0, 10).reverse();
    drawChart('flow-chart', rows);
    drawChart('profile-chart', rows, true);
    drawChart('chart', rows);
    drawChart('profile-full', rows, true);
}
function render(data) {
    // Preservar a posição de leitura durante as atualizações de 30 segundos.
    const positions = ['daily-wrap', 'oldest-wrap'].map(id => ({
        id, top: $(id).scrollTop, left: $(id).scrollLeft,
    }));
    $('connection').textContent = 'SIMULADO · não real';
    $('connection').className = 'status online';
    $('updated').textContent = 'Referência fictícia: ' + new Date(data.updated_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    $('interval').textContent = 'Cenário fixo · sem conexão externa';
    $('notice').textContent = 'DEMONSTRAÇÃO · DADOS FICTÍCIOS · Nenhum dado, cliente ou sistema interno é utilizado.';
    const selected = active.rep || '';
    $('rep').replaceChildren(new Option('Todos', ''), ...data.representatives.map(v => new Option(v, v)));
    $('rep').value = selected;
    for (const [id, values] of [['trans', data.transactions], ['category', data.categories]]) {
        $(id).replaceChildren(new Option('Todas', ''), ...(values || []).map(v => new Option(v, v)));
        $(id).value = active[id] || '';
        $(id).disabled = !['demo', 'simulation'].includes(data.mode);
        $(id).title = !['demo', 'simulation'].includes(data.mode) ? 'Classificação demonstrativa' : 'Filtro demonstrativo';
    }
    for (const id of ['search', 'no-load']) $(id).disabled = false;
    renderCards(data.summary);
    renderOps(data.summary);
    renderDaily(data);
    renderOldest(data);
    renderChart(data);
    if ($('daily-dialog').open) renderDaily(data, 'daily-full-head', 'daily-full-body');
    fitScreenRows();
    for (const position of positions) {
        $(position.id).scrollTop = position.top;
        $(position.id).scrollLeft = position.left;
    }
    $('limitations').replaceChildren(...data.limitations.map(x => el('li', x)));
}
function apply(filters) {
    // Um novo recorte começa no topo de cada tabela.
    for (const id of ['daily-wrap', 'oldest-wrap']) $(id).scrollTop = 0;
    active = { ...filters };
    revision++;
    current = null;
    for (const id of ['cards', 'daily', 'daily-full-body', 'chart', 'flow-chart', 'profile-chart', 'profile-full', 'oldest-body']) $(id).replaceChildren();
    $('daily-info').textContent = 'Carregando seleção…';
    $('oldest-info').textContent = 'Carregando seleção…';
    $('oldest-all').disabled = true;
    $('oldest-export').hidden = true;
    $('notice').textContent = 'Carregando seleção…';
    load();
}
$('apply').onclick = () => {
    const filters = readFilters();
    if (filters.start && filters.end && filters.start > filters.end) {
        $('notice').textContent = 'A data inicial não pode ser posterior à final.';
        return;
    }
    apply(filters);
};
$('clear').onclick = () => {
    for (const id of ['start', 'end', 'rep', 'trans', 'category']) $(id).value = '';
    apply({});
};
$('refresh').onclick = load;
$('oldest-all').onclick = () => openDetail('antigos', active);
$('no-load').onclick = () => openDetail('sem_carga_10', active);
$('search').onclick = () => $('search-dialog').showModal();
$('search-form').onsubmit = event => {
    event.preventDefault();
    const pedido = $('search-order').value, cliente = $('search-client').value;
    if (!pedido && !cliente) { $('search-error').textContent = 'Informe um código.'; return; }
    $('search-error').textContent = '';
    $('search-dialog').close();
    openDetail('consulta', { pedido, cliente });
};

// 6. Janela de detalhamento; sem HTML interpolado com dados externos.
function openDetail(metric, filters) {
    if (!current) return;
    detailState = { metric, f: { ...filters }, offset: 0 };
    if (!$('detail-dialog').open) $('detail-dialog').showModal();
    loadDetail();
}
async function loadDetail() {
    const seq = ++detailRevision;
    const { metric, f, offset } = detailState;
    const q = params(f);
    q.set('offset', offset);
    q.set('limit', '100');
    $('detail-info').textContent = 'Carregando…';
    $('detail-head').replaceChildren();
    $('detail-body').replaceChildren();
    $('prev').disabled = true;
    $('next').disabled = true;
    $('export').hidden = true;
    try {
        const data = await get('/api/details/' + metric + '?' + q);
        if (seq !== detailRevision) return;
        $('detail-title').textContent = data.label;
        $('detail-info').textContent = data.total == null ? 'Indicador indisponível.' : `${data.total} registros · ${data.total ? offset + 1 : 0}–${Math.min(offset + 100, data.total)} · leitura ${new Date(data.updated_at).toLocaleTimeString('pt-BR')}`;
        const tr = el('tr');
        tr.append(...data.fields.map(key => el('th', oldestLabels[key] || key.replaceAll('_', ' '))));
        $('detail-head').replaceChildren(tr);
        $('detail-body').replaceChildren(...(data.rows || []).map(record => {
            const row = el('tr');
            row.append(...data.fields.map(key => el('td', fieldValue(key, record[key]))));
            return row;
        }));
        $('prev').disabled = offset === 0;
        $('next').disabled = data.total == null || offset + 100 >= data.total;
        $('export').hidden = data.total == null || !current?.can_export;
        $('export').href = orderflowDemo.exportURL(metric, f);
        $('export').download = metric + '.csv';
    } catch {
        $('detail-info').textContent = 'Não foi possível carregar os detalhes.';
    }
}
$('prev').onclick = () => { detailState.offset = Math.max(0, detailState.offset - 100); loadDetail(); };
$('next').onclick = () => { detailState.offset += 100; loadDetail(); };
document.querySelectorAll('[data-close]').forEach(button => { button.onclick = () => $(button.dataset.close).close(); });

// 7. Limites por indicador: persistência apenas nesta sessão do navegador.
function showLimits() {
    const fields = $('threshold-fields');
    fields.replaceChildren();
    const head = el('div', undefined, 'threshold-row');
    head.append(el('span', 'Indicador / unidade'), el('span', 'Limite inferior'), el('span', 'Limite superior'));
    fields.append(head);
    for (const [key, rule] of Object.entries(rules)) {
        const row = el('div', undefined, 'threshold-row');
        const unit = rule.denominator ? '%' : rule.type === 'days' ? 'dias' : 'quantidade';
        const direction = rule.type === 'highRatio' ? 'maior é melhor' : 'menor é melhor';
        row.append(el('label', (labels[key] || 'Dias em aberto') + ' (' + unit + ' · ' + direction + ')'));
        for (let i = 0; i < 2; i++) {
            const input = el('input');
            input.type = 'number';
            input.min = '1';
            input.max = rule.denominator ? '100' : '1000000';
            input.step = '1';
            input.required = true;
            input.id = 'limit-' + key + '-' + i;
            input.value = thresholds[key][i];
            input.setAttribute('aria-label', (labels[key] || 'Dias em aberto') + (i ? ' superior' : ' inferior'));
            row.append(input);
        }
        fields.append(row);
    }
    $('threshold-error').textContent = '';
}
$('settings').onclick = () => { if (!current) return; showLimits(); $('settings-dialog').showModal(); };
$('threshold-form').onsubmit = event => {
    event.preventDefault();
    if (!current) return;
    const next = {};
    for (const key of Object.keys(rules)) {
        const a = Number($('limit-' + key + '-0').value);
        const b = Number($('limit-' + key + '-1').value);
        if (!validLimits(key, a, b)) {
            $('threshold-error').textContent = 'Use inteiros positivos, em ordem crescente (percentuais até 100).';
            return;
        }
        next[key] = [a, b];
    }
    thresholds = next;
    try { sessionStorage.setItem('orderflow-limits-v11', JSON.stringify(next)); } catch { /* opcional */ }
    $('settings-dialog').close();
    if (current) render(current);
};
$('reset-limits').onclick = () => {
    if (!current) return;
    thresholds = defaults();
    showLimits();
    try { sessionStorage.removeItem('orderflow-limits-v11'); } catch { /* opcional */ }
    if (current) render(current);
};

// 8. Apresentação: dez linhas visíveis, com rolagem interna independente.
function sizeTableWindow(wrapId, bodyId) {
    const wrap = $(wrapId);
    const rows = $(bodyId).rows;
    if (!rows.length) return;

    // Medir as linhas reais: fontes, percentuais e cabeçalhos podem variar por TV.
    const tableTop = wrap.querySelector('table').getBoundingClientRect().top;
    const last = rows[Math.min(10, rows.length) - 1].getBoundingClientRect();
    const horizontalBar = wrap.offsetHeight - wrap.clientHeight;
    const height = Math.ceil(last.bottom - tableTop + horizontalBar);
    wrap.style.maxHeight = `${height}px`;
}

function fitScreenRows() {
    if (!current) return;
    sizeTableWindow('daily-wrap', 'daily');
    sizeTableWindow('oldest-wrap', 'oldest-body');
    const days = current.daily.length;
    const total = current.daily_total ?? days;
    $('daily-info').textContent = days
        ? `${number.format(days)} de ${number.format(total)} datas · role a tabela para ver mais${current.daily_truncated ? ' · ajuste o período para datas anteriores' : ''}`
        : 'Nenhuma data no recorte.';
}

function setupPresentation() {
    window.addEventListener('resize', () => {
        if (current) renderChart(current);
        fitScreenRows();
    });
    $('daily-all').onclick = () => {
        if (!current) return;
        renderDaily(current, 'daily-full-head', 'daily-full-body');
        $('daily-dialog').showModal();
    };
    $('show-chart').onclick = () => { $('chart-dialog').showModal(); if (current) renderChart(current); };
    $('show-ops').onclick = () => $('ops-dialog').showModal();
    $('show-help').onclick = () => $('help-dialog').showModal();
    $('fullscreen').onclick = async () => {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
        } catch {
            $('fullscreen').textContent = 'Use F11';
        }
    };
    document.addEventListener('fullscreenchange', () => {
        $('fullscreen').textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia';
        if (current) renderChart(current);
        fitScreenRows();
    });
}

if (typeof window !== 'undefined') setupPresentation();

load();
