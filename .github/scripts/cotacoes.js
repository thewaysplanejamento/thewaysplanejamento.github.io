// Cotações PTAX de venda (fechamento) do Banco Central, por dia útil → cotacoes.json na raiz do site.
// Só cotações: nenhum dado de cliente. Dia já gravado não muda. Qualquer dúvida no dado = erro, e o arquivo anterior fica como está.
const fs = require('fs'), path = require('path');
const ARQ = path.join(__dirname, '../../cotacoes.json');
const MOEDAS = ['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY'], INICIO = '2020-01-01', DIA = 864e5;
const API = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)';
const iso = (t) => new Date(t).toISOString().slice(0, 10), bc = (d) => d.slice(5, 7) + '-' + d.slice(8) + '-' + d.slice(0, 4);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function busca(moeda, de, ate) {
  const url = API + `?@moeda='${moeda}'&@dataInicial='${bc(de)}'&@dataFinalCotacao='${bc(ate)}'&$top=10000&$format=json&$select=cotacaoVenda,dataHoraCotacao,tipoBoletim`;
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.json()).value.filter((x) => /^Fechamento/.test(x.tipoBoletim));
    } catch (e) {
      if (n === 4) throw new Error(`${moeda} ${de} a ${ate}: ${e.message}`);
      await espera(5000 * n);
    }
  }
}

(async () => {
  const txt = fs.existsSync(ARQ) ? fs.readFileSync(ARQ, 'utf8') : '', atual = txt ? JSON.parse(txt).moedas : {}, moedas = {};
  const hoje = iso(Date.now() - 3 * 36e5); // horário de Brasília
  for (const m of MOEDAS) {
    const s = { ...(atual[m] || {}) }, ult = Object.keys(s).sort().pop();
    // volta 15 dias a cada vez: se o robô falhou algum dia, o buraco é preenchido
    for (let de = ult ? iso(Date.parse(ult) - 15 * DIA) : INICIO; de <= hoje;) {
      const ate = [iso(Date.parse(de) + 364 * DIA), hoje].sort()[0];
      for (const x of await busca(m, de, ate)) { const d = x.dataHoraCotacao.slice(0, 10); if (s[d] == null) s[d] = x.cotacaoVenda; }
      de = iso(Date.parse(ate) + DIA);
    }
    const ds = Object.keys(s).sort();
    if (!ds.length) throw new Error(m + ': nenhuma cotação');
    ds.forEach((d, i) => {
      if (!(s[d] > 0)) throw new Error(`${m} ${d}: valor inválido`);
      if (i && Math.abs(s[d] / s[ds[i - 1]] - 1) > 0.2) throw new Error(`${m} ${d}: variação acima de 20% em um dia, conferir`);
    });
    moedas[m] = Object.fromEntries(ds.map((d) => [d, s[d]]));
    console.log(m, ds.length, 'dias,', ds[0], 'a', ds[ds.length - 1], '=', s[ds[ds.length - 1]]);
  }
  const novo = JSON.stringify({ fonte: 'Banco Central do Brasil, PTAX venda (fechamento)', moedas }).replace(/("[A-Z]{3}":\{)/g, '\n$1') + '\n';
  if (novo === txt) return console.log('Nada novo.');
  fs.writeFileSync(ARQ, novo);
})().catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
