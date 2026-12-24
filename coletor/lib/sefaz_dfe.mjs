// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Captura de documentos › a parte PURA do cliente da Distribuição DF-e, usada nos DOIS lados (26/11/2026):
//   • no servidor, pela função captura-nfe (captura-nfe/sefaz.ts reexporta daqui e soma a leitura dos documentos);
//   • no Coletor Jarvis do computador da empresa (ops/coletor-xml/lib/sefaz_dfe.mjs é uma CÓPIA deste arquivo, refeita por
//     `node ops/coletor-xml/copiar-sefaz.mjs`; o teste coletor_sefaz.test.mjs acusa a diferença).
// Por que dois lados: a SEFAZ (IIS) só pede o certificado do cliente por RENEGOCIAÇÃO TLS depois do pedido (conferido em
// 26/11/2026 com o openssl: www1.nfe, www1.cte e www.nfe — a recepção de eventos — respondem "No client certificate CA
// names sent" no primeiro aperto de mão, TLS 1.2 com "Secure Renegotiation IS supported"), e o Deno das Edge Functions
// (rustls) não faz renegociação ("Connection reset by peer"). O Node com OpenSSL faz: a busca na SEFAZ roda pelo Coletor.
// O ADN da NFS-e pede o certificado já no primeiro aperto de mão (TLS 1.3): continua no servidor.
// Sem dependências, sem rede, sem Deno nem Node: só JavaScript (DecompressionStream e atob existem nos dois).
// Conteúdo: pedidos (distDFeInt da NF-e 1.01 e do CT-e 1.00, envEvento 1.00, consSitNFe 4.00 com o autorizador da UF, a URL
// do ADN), envelopes SOAP 1.2, a leitura
// dos retornos (retDistDFeInt, retEnvEvento, a falha SOAP, o JSON do ADN), o lote (cStat 137/138/656), a espera de 1 hora
// (NT 2014.002), o laço de lotes (Sincronizador.BaixarServico do CRIVO), o gzip do docZip e as peças da assinatura
// XMLDSig do infEvento (RSA-SHA1/SHA-1, C14N; a conta RSA fica com quem tem a chave). Testes: cap_servidor, cap_servicos e
// coletor_sefaz (sem rede).

/** @typedef {'producao'|'homologacao'} Ambiente */
/** @typedef {'nfe'|'cte'|'nfse'} Servico */

export const TP_AMB = Object.freeze({ producao: '1', homologacao: '2' });
export const ENDERECOS = Object.freeze({
  nfe_distribuicao: Object.freeze({ producao: 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx', homologacao: 'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx' }),
  nfe_evento: Object.freeze({ producao: 'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx', homologacao: 'https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx' }),
  cte_distribuicao: Object.freeze({ producao: 'https://www1.cte.fazenda.gov.br/CTeDistribuicaoDFe/CTeDistribuicaoDFe.asmx', homologacao: 'https://hom1.cte.fazenda.gov.br/CTeDistribuicaoDFe/CTeDistribuicaoDFe.asmx' }),
  nfse_adn: Object.freeze({ producao: 'https://adn.nfse.gov.br/contribuintes/DFe', homologacao: 'https://adn.producaorestrita.nfse.gov.br/contribuintes/DFe' }),
});
export const WSDL = Object.freeze({
  distribuicao: 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe',
  evento: 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4',
  cte_distribuicao: 'http://www.portalfiscal.inf.br/cte/wsdl/CTeDistribuicaoDFe',
  consulta: 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4',
});
/** @type {Servico[]} */
export const SERVICOS = ['nfe', 'cte', 'nfse'];
/** Os serviços que só funcionam pelo Coletor (a SEFAZ pede o certificado por renegociação TLS). */
export const SERVICOS_DO_COLETOR = Object.freeze(['nfe', 'cte']);
export const CODIGO_UF = Object.freeze({ RO: '11', AC: '12', AM: '13', RR: '14', PA: '15', AP: '16', TO: '17', MA: '21', PI: '22', CE: '23', RN: '24', PB: '25', PE: '26', AL: '27', SE: '28', BA: '29', MG: '31', ES: '32', RJ: '33', SP: '35', PR: '41', SC: '42', RS: '43', MS: '50', MT: '51', GO: '52', DF: '53' });
export const UF_DO_CODIGO = Object.freeze(Object.fromEntries(Object.entries(CODIGO_UF).map(([u, c]) => [c, u])));
export const EVENTOS = Object.freeze({
  '210210': { desc: 'Ciencia da Operacao', conclusivo: false }, '210200': { desc: 'Confirmacao da Operacao', conclusivo: true },
  '210220': { desc: 'Desconhecimento da Operacao', conclusivo: true }, '210240': { desc: 'Operacao nao Realizada', conclusivo: true },
});

/** Só os dígitos. @param {unknown} v */
export const so = (v) => String(v ?? '').replace(/\D/g, '');
/** @param {unknown} s */
export const xe = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c] || c);
/** @param {string} s */
export const des = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** O NSU com 15 dígitos. @param {unknown} n */
export const formatarNsu = (n) => String(BigInt(so(n) || '0')).padStart(15, '0');
/** @param {unknown} v */
export const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** A chave sem espaço e ponto; o CNPJ dentro dela pode ter letras (o mesmo de web/escritorio/motor/chave.js). @param {unknown} v */
export const soChave = (v) => String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');

/** DV módulo 11 da chave de 44 posições (a letra vale o código ASCII menos 48). @param {string} chave */
export function chaveValida(chave) {
  const c = soChave(chave);
  if (!/^\d{6}[0-9A-Z]{12}\d{26}$/.test(c)) return false;
  let soma = 0, peso = 2;
  for (let k = 42; k >= 0; k--) { soma += (c.charCodeAt(k) - 48) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11;
  return (r < 2 ? 0 : 11 - r) === Number(c[43]);
}

// ── pedidos ──
/**
 * O pedido da distribuição da NF-e (distDFeInt 1.01): distNSU (pelo último NSU), consNSU ou consChNFe.
 * @param {{ ambiente?: Ambiente, uf?: string, cnpj?: string, cpf?: string, ultNSU?: number|string|null, nsu?: number|string|null, chave?: string|null }} o
 */
export function xmlDistribuicao(o) {
  const cUF = CODIGO_UF[o.uf || 'SC'] || so(o.uf) || '91';
  const doc = so(o.cnpj) ? `<CNPJ>${so(o.cnpj)}</CNPJ>` : `<CPF>${so(o.cpf)}</CPF>`;
  const pedido = o.chave ? `<consChNFe><chNFe>${soChave(o.chave)}</chNFe></consChNFe>` : o.nsu != null ? `<consNSU><NSU>${formatarNsu(o.nsu)}</NSU></consNSU>` : `<distNSU><ultNSU>${formatarNsu(o.ultNSU || 0)}</ultNSU></distNSU>`;
  return `<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>${TP_AMB[o.ambiente || 'producao']}</tpAmb><cUFAutor>${cUF}</cUFAutor>${doc}${pedido}</distDFeInt>`;
}
/** @param {string} evento @param {string} chave @param {number} [seq] */
export const idEvento = (evento, chave, seq = 1) => `ID${evento}${soChave(chave)}${String(seq).padStart(2, '0')}`;
/** A data e hora de Brasília (-03:00). @param {Date} [d] */
export function dataHoraBrasilia(d = new Date()) { return `${new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 19)}-03:00`; }
/**
 * O evento da manifestação do destinatário (envEvento 1.00, cOrgao 91), ainda sem a assinatura.
 * @param {{ ambiente?: Ambiente, cnpj?: string, cpf?: string, chave: string, evento: string, sequencia?: number, dhEvento?: string, justificativa?: string|null, lote?: number|string }} o
 */
export function xmlEvento(o) {
  const ev = EVENTOS[o.evento];
  if (!ev) throw new Error('Evento de manifestação desconhecido.');
  if (!chaveValida(o.chave)) throw new Error('Chave de acesso inválida (44 dígitos e DV).');
  const just = String(o.justificativa || '').trim();
  if (o.evento === '210240' && (just.length < 15 || just.length > 255)) throw new Error('Escreva a justificativa da operação não realizada (de 15 a 255 caracteres).');
  const doc = so(o.cnpj) ? `<CNPJ>${so(o.cnpj)}</CNPJ>` : `<CPF>${so(o.cpf)}</CPF>`;
  const xj = just && ev.conclusivo ? `<xJust>${xe(just)}</xJust>` : '';
  const seq = o.sequencia || 1;
  return `<envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><idLote>${String(o.lote ?? 1).slice(0, 15)}</idLote><evento versao="1.00"><infEvento Id="${idEvento(o.evento, o.chave, seq)}"><cOrgao>91</cOrgao><tpAmb>${TP_AMB[o.ambiente || 'producao']}</tpAmb>${doc}<chNFe>${soChave(o.chave)}</chNFe><dhEvento>${o.dhEvento || dataHoraBrasilia()}</dhEvento><tpEvento>${o.evento}</tpEvento><nSeqEvento>${seq}</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>${ev.desc}</descEvento>${xj}</detEvento></infEvento></evento></envEvento>`;
}
/**
 * O pedido da distribuição de CT-e (distDFeInt 1.00, namespace do CT-e): só pelo último NSU, como o CRIVO.
 * @param {{ ambiente?: Ambiente, uf?: string, cnpj?: string, cpf?: string, ultNSU?: number|string|null }} o
 */
export function xmlDistribuicaoCte(o) {
  const cUF = CODIGO_UF[o.uf || 'SC'] || so(o.uf) || '91';
  const doc = so(o.cnpj) && so(o.cnpj).length !== 11 ? `<CNPJ>${so(o.cnpj)}</CNPJ>` : `<CPF>${so(o.cpf) || so(o.cnpj)}</CPF>`;
  return `<distDFeInt xmlns="http://www.portalfiscal.inf.br/cte" versao="1.00"><tpAmb>${TP_AMB[o.ambiente || 'producao']}</tpAmb><cUFAutor>${cUF}</cUFAutor>${doc}<distNSU><ultNSU>${formatarNsu(o.ultNSU || 0)}</ultNSU></distNSU></distDFeInt>`;
}
/**
 * O endereço da consulta ao ADN: o próximo NSU depois do último lido. ENDERECOS.nfse_adn já termina em /contribuintes/DFe.
 * @param {Ambiente} ambiente @param {number|string|null} ultNSU @param {string} cnpj
 */
export function urlAdn(ambiente, ultNSU, cnpj) {
  const base = ENDERECOS.nfse_adn[ambiente].replace(/\/+$/, '');
  return `${base}/${Number(so(ultNSU) || 0) + 1}?cnpjConsulta=${encodeURIComponent(so(cnpj))}&lote=true`;
}
/**
 * O envelope SOAP 1.2 com o XML do pedido dentro de nfeDadosMsg (ou cteDadosMsg, na distribuição de CT-e).
 * @param {'distribuicao'|'evento'|'cte_distribuicao'|'consulta'} servico @param {string} corpo
 */
export function envelope(servico, corpo) {
  const operacao = servico === 'distribuicao' ? `<nfeDistDFeInteresse xmlns="${WSDL.distribuicao}"><nfeDadosMsg>${corpo}</nfeDadosMsg></nfeDistDFeInteresse>`
    : servico === 'cte_distribuicao' ? `<cteDistDFeInteresse xmlns="${WSDL.cte_distribuicao}"><cteDadosMsg>${corpo}</cteDadosMsg></cteDistDFeInteresse>`
      : `<nfeDadosMsg xmlns="${servico === 'consulta' ? WSDL.consulta : WSDL.evento}">${corpo}</nfeDadosMsg>`;
  return `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>${operacao}</soap12:Body></soap12:Envelope>`;
}
export const SOAP_ACTION = Object.freeze({ distribuicao: `${WSDL.distribuicao}/nfeDistDFeInteresse`, evento: `${WSDL.evento}/nfeRecepcaoEvento`, cte_distribuicao: `${WSDL.cte_distribuicao}/cteDistDFeInteresse`, consulta: `${WSDL.consulta}/nfeConsultaNF` });
/** O Content-Type do SOAP 1.2 com a action. @param {string} acao */
export const tipoSoap = (acao) => `application/soap+xml; charset=utf-8; action="${acao}"`;

// ── leitura (regex tolerante; o XML vem da SEFAZ) ──
/** O texto do primeiro elemento (sem prefixo de namespace), já sem as entidades. @param {string} xml @param {string} nome */
export const tag = (xml, nome) => { const m = new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`).exec(xml); return m ? des(m[1].trim()) : ''; };
/** Todos os elementos com o nome: [{ atributos, corpo }]. @param {string} xml @param {string} nome */
export const blocos = (xml, nome) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${nome}(\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`, 'g'))].map((m) => ({ atributos: m[1] || '', corpo: m[2] }));
/** @param {string} atrs @param {string} nome */
export const atributo = (atrs, nome) => new RegExp(`${nome}="([^"]*)"`).exec(atrs)?.[1] ?? '';

/** @typedef {{ nsu: number, schema: string, conteudo: string }} DocZip */
/**
 * O retorno da distribuição (NF-e ou CT-e): cStat, motivo, ultNSU, maxNSU e os docZip (ainda compactados).
 * @param {string} xml
 * @returns {{ cStat: number|null, motivo: string, ultNSU: number, maxNSU: number, docs: DocZip[] }}
 */
export function lerRetornoDistribuicao(xml) {
  const ret = blocos(xml, 'retDistDFeInt')[0]?.corpo ?? '';
  if (!ret) throw new Error('Retorno da distribuição não encontrado (falta retDistDFeInt).');
  const docs = blocos(ret, 'docZip').map((b) => ({ nsu: Number(so(atributo(b.atributos, 'NSU'))) || 0, schema: atributo(b.atributos, 'schema'), conteudo: b.corpo.trim() }));
  return { cStat: Number(tag(ret, 'cStat')) || null, motivo: tag(ret, 'xMotivo'), ultNSU: Number(so(tag(ret, 'ultNSU'))) || 0, maxNSU: Number(so(tag(ret, 'maxNSU'))) || 0, docs };
}
/**
 * O retorno da recepção de eventos (retEnvEvento).
 * @param {string} xml
 * @returns {{ cStat: number|null, motivo: string, eventos: { chave: string, evento: string, sequencia: number, cStat: number|null, motivo: string, protocolo: string|null, registrado_em: string|null }[] }}
 */
export function lerRetornoEvento(xml) {
  const ret = blocos(xml, 'retEnvEvento')[0]?.corpo ?? '';
  if (!ret) throw new Error('Retorno do evento não encontrado (falta retEnvEvento).');
  return {
    cStat: Number(tag(ret, 'cStat')) || null, motivo: tag(ret, 'xMotivo'),
    eventos: blocos(ret, 'retEvento').map((b) => { const i = blocos(b.corpo, 'infEvento')[0]?.corpo ?? b.corpo; return { chave: tag(i, 'chNFe'), evento: tag(i, 'tpEvento'), sequencia: Number(tag(i, 'nSeqEvento')) || 1, cStat: Number(tag(i, 'cStat')) || null, motivo: tag(i, 'xMotivo'), protocolo: tag(i, 'nProt') || null, registrado_em: tag(i, 'dhRegEvento') || null }; }),
  };
}
/**
 * A resposta HTTP do serviço SOAP: o texto, ou o erro em português (status sem envelope ou soap:Fault).
 * @param {number} status @param {string} txt
 */
export function respostaSoap(status, txt) {
  if ((status < 200 || status >= 300) && !txt.includes('Envelope')) throw new Error(`O serviço respondeu ${status}: ${txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)}`);
  const falha = /<(?:\w+:)?Fault[\s>]([\s\S]*?)<\/(?:\w+:)?Fault>/.exec(txt);
  if (falha) throw new Error(`O serviço recusou a chamada: ${(/<(?:\w+:)?Text[^>]*>([\s\S]*?)<\//.exec(falha[1])?.[1] ?? falha[1]).replace(/<[^>]+>/g, ' ').trim().slice(0, 200)}`);
  return txt;
}

/**
 * O que um lote respondeu (LoteDeServico do CRIVO). semDocumentos pede a espera de uma hora antes de consultar de novo.
 * @template D
 * @typedef {{ sucesso: boolean, semDocumentos: boolean, temMais: boolean, cStat: number|null, motivo: string, ultNSU: number, maxNSU: number, documentos: D[], ilegiveis: number }} Lote
 */
/**
 * O retorno da distribuição (NF-e ou CT-e) → o lote. Sucesso em 137 e 138; tem mais enquanto ultNSU < maxNSU.
 * @template D
 * @param {{ cStat: number|null, motivo: string, ultNSU: number, maxNSU: number }} ret @param {D[]} documentos @param {number} [ilegiveis]
 * @returns {Lote<D>}
 */
export function loteSefaz(ret, documentos, ilegiveis = 0) {
  const sucesso = ret.cStat === 137 || ret.cStat === 138;
  return { sucesso, semDocumentos: ret.cStat === 137, temMais: ret.cStat === 138 && ret.ultNSU < ret.maxNSU, cStat: ret.cStat, motivo: ret.motivo, ultNSU: ret.ultNSU, maxNSU: ret.maxNSU, documentos, ilegiveis };
}
/**
 * A regra da SEFAZ (NT 2014.002): depois de "nenhum documento" (137), do consumo indevido (656) ou do fim da fila
 * (ultNSU = maxNSU), a próxima consulta só depois de 1 hora. A mesma conta de cap_registrar_consulta › v_esperar.
 * @param {{ cStat: number|null, ultNSU?: number, maxNSU?: number }} l
 */
export const pedeEspera = (l) => l.cStat === 137 || l.cStat === 656 || (l.cStat === 138 && Number(l.ultNSU || 0) >= Number(l.maxNSU || 0));
export const ESPERA_MS = 3600_000;

/** Campo do JSON sem diferenciar maiúsculas (o Swagger do ADN fica atrás do certificado). @param {unknown} o @param {string} nome */
function campo(o, nome) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return undefined;
  const k = Object.keys(o).find((x) => x.toLowerCase() === nome.toLowerCase());
  return k === undefined ? undefined : /** @type {Record<string, unknown>} */ (o)[k];
}
/** @typedef {{ sucesso: boolean, semDocumentos: boolean, temMais: boolean, situacao: string, motivo: string, cStat: number, ultNSU: number, docs: { nsu: number, chave: string|null, conteudo: string }[] }} RespostaAdn */
/**
 * A resposta do ADN (status HTTP + texto) → o lote (DistribuicaoNfseAdn.LerResposta do CRIVO). O ADN não tem cStat: guardamos
 * 137 para "nenhum documento" (a mesma espera de 1 hora da SEFAZ) e o status HTTP nos outros casos (200, 400, 403…).
 * @param {number} status @param {string} texto @param {number} ultNSU
 * @returns {RespostaAdn}
 */
export function lerRespostaAdn(status, texto, ultNSU) {
  let raiz;
  try { raiz = JSON.parse(texto); } catch {
    return { sucesso: false, semDocumentos: false, temMais: false, situacao: String(status), motivo: 'O serviço da NFS-e não respondeu em JSON.', cStat: status, ultNSU, docs: [] };
  }
  const st = campo(raiz, 'StatusProcessamento');
  const situacao = typeof st === 'string' ? st : String(status);
  const lote = campo(raiz, 'LoteDFe');
  const docs = Array.isArray(lote) ? lote.filter((d) => typeof campo(d, 'ArquivoXml') === 'string').map((d) => {
    const n = campo(d, 'NSU'), c = campo(d, 'ChaveAcesso');
    return { nsu: typeof n === 'number' ? n : Number(so(n)) || 0, chave: typeof c === 'string' ? c : null, conteudo: String(campo(d, 'ArquivoXml')) };
  }) : [];
  const erros = campo(raiz, 'Erros');
  // 18/12/2026: o 404 com a lista de Erros do ADN é erro, não "nenhum documento" (antes virava "nenhum" e a busca parava
  // 1 hora sem avisar, como se não houvesse NFS-e tomada). O 404 sem documentos e sem erros continua "nenhum".
  const temErros = Array.isArray(erros) && erros.length > 0;
  const nenhum = situacao.toUpperCase().includes('NENHUM') || (status === 404 && docs.length === 0 && !temErros);
  const sucesso = status === 200 || nenhum;
  const ult = docs.length ? Math.max(ultNSU, ...docs.map((d) => d.nsu)) : ultNSU;
  const motivo = sucesso ? situacao : Array.isArray(erros) && erros.length ? erros.map((x) => { const d = campo(x, 'Descricao'); return typeof d === 'string' ? d : JSON.stringify(x); }).join('; ') : situacao;
  return { sucesso, semDocumentos: nenhum, temMais: sucesso && docs.length > 0, situacao, motivo, cStat: nenhum ? 137 : status, ultNSU: ult, docs };
}
/**
 * 18/12/2026: o passo "NFS-e nacional (ADN)" do diagnóstico, em linguagem simples. Lê a RespostaAdn de uma consulta de teste
 * (que não grava nada nem anda o NSU): aceito com documentos à espera, aceito sem nenhum, recusado (401/403: o ADN não
 * aceitou o certificado para este CNPJ), CNPJ não habilitado (404 com Erros) ou outra falha.
 * @param {RespostaAdn} r @param {{ cnpj?: string }} [o]
 * @returns {{ ok: boolean, codigo: 'documentos'|'nenhum'|'recusado'|'erro', texto: string }}
 */
export function textoDiagnosticoAdn(r, o = {}) {
  const doc = so(o.cnpj || '');
  const cnpj = doc.length === 14 ? `${doc.slice(0, 2)}.${doc.slice(2, 5)}.${doc.slice(5, 8)}/${doc.slice(8, 12)}-${doc.slice(12)}` : 'da empresa';
  if (r.sucesso && r.docs.length) return { ok: true, codigo: 'documentos', texto: `O ADN aceitou o certificado e tem ${r.docs.length}${r.temMais ? ' ou mais' : ''} NFS-e do CNPJ ${cnpj} à espera: a próxima busca traz.` };
  if (r.sucesso) return { ok: true, codigo: 'nenhum', texto: `O ADN aceitou o certificado e não há NFS-e nova do CNPJ ${cnpj} depois da última lida.` };
  const status = Number(r.cStat);
  if (status === 401 || status === 403) return { ok: false, codigo: 'recusado', texto: `O ADN recusou o certificado para o CNPJ ${cnpj} (HTTP ${status}). Confira se o certificado é desta empresa (mesma raiz de CNPJ) e se não está vencido. Resposta: ${r.motivo}`.slice(0, 600) };
  return { ok: false, codigo: 'erro', texto: `O ADN respondeu com erro (HTTP ${status}): ${r.motivo}`.slice(0, 600) };
}
/**
 * A resposta do ADN já com os documentos lidos → o lote (o maior NSU é o próprio último: o ADN não informa).
 * @template D
 * @param {RespostaAdn} r @param {D[]} documentos @param {number} [ilegiveis]
 * @returns {Lote<D>}
 */
export function loteAdn(r, documentos, ilegiveis = 0) {
  return { sucesso: r.sucesso, semDocumentos: r.semDocumentos, temMais: r.temMais, cStat: r.cStat, motivo: r.motivo, ultNSU: r.ultNSU, maxNSU: r.ultNSU, documentos, ilegiveis };
}

/** docZip: base64 de um gzip → texto (DecompressionStream, nativo no Deno e no Node 18+). @param {string} base64 */
export async function descompactar(base64) {
  const bytes = Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0));
  const ds = new DecompressionStream('gzip');
  const saida = new Blob([bytes]).stream().pipeThrough(ds);
  return await new Response(saida).text();
}

// ── o laço de lotes ──
export const LOTES_POR_CHAMADA = 20;
/**
 * O laço de lotes da distribuição (Sincronizador.BaixarServico do CRIVO): pede a partir do último NSU, grava cada lote assim
 * que chega (o NSU nunca se perde) e continua enquanto houver fila (ultNSU < maxNSU; no ADN, enquanto vierem documentos),
 * até 20 lotes por chamada. Para na recusa (656 e outras: insistir prolonga o bloqueio), no fim da fila, sem progresso de
 * NSU e quando acaba o tempo. Uma falha de rede vira um lote "999" gravado no histórico. Quem consulta e quem grava vêm de
 * fora (o servidor e o Coletor usam o mesmo laço).
 * @template D
 * @param {{ ultNsu: number, consultar: (ultNsu: number) => Promise<Lote<D>>, registrar: (lote: Lote<D>) => Promise<unknown>, maxLotes?: number, ate?: number, agora?: () => number }} o
 * @returns {Promise<{ lotes: number, documentos: number, ultNsu: number, ultimo: Lote<D>|null, parou: 'fim'|'recusa'|'erro'|'limite'|'tempo', erro: string|null }>}
 */
export async function baixarLotes(o) {
  const max = o.maxLotes ?? LOTES_POR_CHAMADA;
  const agora = o.agora ?? (() => Date.now());
  let nsu = o.ultNsu, documentos = 0, lotes = 0;
  /** @type {Lote<D>|null} */
  let ultimo = null;
  for (let i = 0; i < max; i++) {
    if (i > 0 && o.ate != null && agora() >= o.ate) return { lotes, documentos, ultNsu: nsu, ultimo, parou: 'tempo', erro: null };
    let r;
    try {
      r = await o.consultar(nsu);
    } catch (e) {
      const erro = String(/** @type {Error} */ (e)?.message || e).slice(0, 250);
      ultimo = { sucesso: false, semDocumentos: false, temMais: false, cStat: 999, motivo: `Falha ao falar com o serviço: ${erro}`, ultNSU: nsu, maxNSU: nsu, documentos: [], ilegiveis: 0 };
      await o.registrar(ultimo);
      return { lotes, documentos, ultNsu: nsu, ultimo, parou: 'erro', erro };
    }
    await o.registrar(r);
    lotes++;
    ultimo = r;
    documentos += r.documentos.length;
    const anterior = nsu;
    nsu = Math.max(nsu, r.ultNSU || 0);
    if (!r.sucesso) return { lotes, documentos, ultNsu: nsu, ultimo, parou: 'recusa', erro: null };
    // sem fila, ou o NSU não andou (resposta sem progresso): para, para não pedir o mesmo lote de novo
    if (!r.temMais || nsu <= anterior) return { lotes, documentos, ultNsu: nsu, ultimo, parou: 'fim', erro: null };
  }
  return { lotes, documentos, ultNsu: nsu, ultimo, parou: 'limite', erro: null };
}

// ── assinatura XMLDSig do infEvento (enveloped, C14N, RSA-SHA1/SHA-1 — padrão da NF-e; conferir no MOC) ──
/** O infEvento canonicalizado (C14N inclusivo do subelemento: herda o xmlns da NF-e). O XML vem de xmlEvento(). @param {string} envEvento */
export function infEventoCanonico(envEvento) {
  const m = /<infEvento\s[^>]*>[\s\S]*<\/infEvento>/.exec(envEvento);
  if (!m) throw new Error('infEvento não encontrado.');
  return m[0].replace(/^<infEvento\s/, '<infEvento xmlns="http://www.portalfiscal.inf.br/nfe" ');
}
const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
/** O SignedInfo canonicalizado (é ele que se assina com a chave privada). @param {string} id @param {string} digestBase64 */
export function signedInfo(id, digestBase64) {
  return `<SignedInfo xmlns="${DSIG}"><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod><SignatureMethod Algorithm="${DSIG}rsa-sha1"></SignatureMethod><Reference URI="#${id}"><Transforms><Transform Algorithm="${DSIG}enveloped-signature"></Transform><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms><DigestMethod Algorithm="${DSIG}sha1"></DigestMethod><DigestValue>${digestBase64}</DigestValue></Reference></SignedInfo>`;
}
/** Põe a assinatura (Signature com o SignedInfo, o valor e o certificado) logo depois do infEvento. @param {string} envEvento @param {string} signedInfoXml @param {string} assinaturaBase64 @param {string} certificadoBase64 */
export function inserirAssinatura(envEvento, signedInfoXml, assinaturaBase64, certificadoBase64) {
  const sig = `<Signature xmlns="${DSIG}">${signedInfoXml.replace(` xmlns="${DSIG}"`, '')}<SignatureValue>${assinaturaBase64}</SignatureValue><KeyInfo><X509Data><X509Certificate>${certificadoBase64}</X509Certificate></X509Data></KeyInfo></Signature>`;
  return envEvento.replace('</infEvento>', `</infEvento>${sig}`);
}
/** O Id do infEvento. @param {string} envEvento */
export const idDoEvento = (envEvento) => /Id="([^"]+)"/.exec(envEvento)?.[1] ?? '';

// ── a situação de uma NF-e na SEFAZ autorizadora (NFeConsultaProtocolo4, consSitNFe 4.00; 01/12/2026) ──
// Para as regras que o XML sozinho não responde (a chave referenciada existe? foi cancelada? — NT 2025.002, 3BA02-10,
// 3BA02-70, 11BC01-20) e para saber se uma nota lançada foi cancelada depois. Os endereços são os da "Relação de Serviços
// Web" do Portal da NF-e (www.nfe.fazenda.gov.br/portal/webServices.aspx, lida em 01/12/2026), em produção: as UFs com
// SEFAZ própria (AM, BA, GO, MG, MS, MT, PE, PR, RS, SP), o MA na SVAN e as demais na SVRS.

/** O autorizador da NF-e de cada UF (o da UF da chave: os 2 primeiros dígitos). */
export const AUTORIZADOR_NFE = Object.freeze({
  AM: 'AM', BA: 'BA', GO: 'GO', MG: 'MG', MS: 'MS', MT: 'MT', PE: 'PE', PR: 'PR', RS: 'RS', SP: 'SP', MA: 'SVAN',
  AC: 'SVRS', AL: 'SVRS', AP: 'SVRS', CE: 'SVRS', DF: 'SVRS', ES: 'SVRS', PA: 'SVRS', PB: 'SVRS', PI: 'SVRS', RJ: 'SVRS', RN: 'SVRS', RO: 'SVRS', RR: 'SVRS', SC: 'SVRS', SE: 'SVRS', TO: 'SVRS',
});
/** O NFeConsultaProtocolo 4.00 de cada autorizador, em produção. */
export const CONSULTA_PROTOCOLO = Object.freeze({
  AM: 'https://nfe.sefaz.am.gov.br/services2/services/NfeConsulta4',
  BA: 'https://nfe.sefaz.ba.gov.br/webservices/NFeConsultaProtocolo4/NFeConsultaProtocolo4.asmx',
  GO: 'https://nfe.sefaz.go.gov.br/nfe/services/NFeConsultaProtocolo4',
  MG: 'https://nfe.fazenda.mg.gov.br/nfe2/services/NFeConsultaProtocolo4',
  MS: 'https://nfe.sefaz.ms.gov.br/ws/NFeConsultaProtocolo4',
  MT: 'https://nfe.sefaz.mt.gov.br/nfews/v2/services/NfeConsulta4',
  PE: 'https://nfe.sefaz.pe.gov.br/nfe-service/services/NFeConsultaProtocolo4',
  PR: 'https://nfe.sefa.pr.gov.br/nfe/NFeConsultaProtocolo4',
  RS: 'https://nfe.sefazrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx',
  SP: 'https://nfe.fazenda.sp.gov.br/ws/nfeconsultaprotocolo4.asmx',
  SVAN: 'https://www.sefazvirtual.fazenda.gov.br/NFeConsultaProtocolo4/NFeConsultaProtocolo4.asmx',
  SVRS: 'https://nfe.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx',
});

/** Os modelos que o CTeConsultaV4 atende (MOC do CT-e 4.00, item 4.5): o CT-e (57), o CT-e OS (67) e a GTV-e (64). */
export const MODELOS_CTE = Object.freeze(['57', '67', '64']);

/**
 * Onde consultar a chave: { uf, autorizador, url, documento } ou { erro }. A NF-e (modelo 55) e, desde 04/12/2026, o CT-e
 * (57, 67 e 64; documento 'cte'), só em produção (a tabela de homologação não foi lida).
 * @param {string} chave @param {Ambiente} [ambiente]
 */
export function ondeConsultar(chave, ambiente = 'producao') {
  const c = soChave(chave);
  if (!chaveValida(c)) return { erro: 'Chave de acesso inválida (44 dígitos com o dígito verificador).' };
  // A NFC-e (65) tem endereços próprios em cada UF (fora desta tabela): por isso aqui só a NF-e e o CT-e.
  const modelo = c.slice(20, 22);
  const cte = MODELOS_CTE.includes(modelo);
  if (modelo !== '55' && !cte) return { erro: 'A consulta de situação aqui é só da NF-e (modelo 55) e do CT-e (57, 67 e 64).' };
  if (ambiente !== 'producao') return { erro: 'A consulta de situação está ligada só em produção.' };
  const uf = UF_DO_CODIGO[c.slice(0, 2)];
  const autorizador = uf ? (cte ? AUTORIZADOR_CTE : AUTORIZADOR_NFE)[uf] : null;
  if (!autorizador) return { erro: `Código de UF desconhecido na chave (${c.slice(0, 2)}).` };
  return { uf, autorizador, url: (cte ? CONSULTA_CTE : CONSULTA_PROTOCOLO)[autorizador], documento: cte ? 'cte' : 'nfe' };
}

/** O pedido consSitNFe 4.00. @param {{ ambiente?: Ambiente, chave: string }} o */
export const xmlConsultaSituacao = (o) => `<consSitNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><tpAmb>${TP_AMB[o.ambiente || 'producao']}</tpAmb><xServ>CONSULTAR</xServ><chNFe>${soChave(o.chave)}</chNFe></consSitNFe>`;

/**
 * A situação pelo cStat do retConsSitNFe (MOC da NF-e, tabela de códigos de status): autorizada, cancelada, denegada,
 * inexistente (217, "NF-e não consta na base de dados da SEFAZ"), antiga (526, a SEFAZ não consulta chave tão antiga),
 * espera (656, consumo indevido: tentar depois) ou erro (qualquer outro: a resposta não decide).
 */
export const SITUACAO_POR_CSTAT = Object.freeze({
  100: 'autorizada', 150: 'autorizada', 101: 'cancelada', 151: 'cancelada', 155: 'cancelada',
  110: 'denegada', 301: 'denegada', 302: 'denegada', 303: 'denegada', 217: 'inexistente', 526: 'antiga', 656: 'espera',
});

/**
 * O retorno da consulta (retConsSitNFe): { chave, cStat, motivo, situacao, protocolo, autorizada_em, cancelamento }.
 * Com o protocolo de autorização (cStat 100) e um evento de cancelamento homologado (110111 com cStat 135 ou 155) a
 * situação é "cancelada".
 * @param {string} xml
 */
export function lerRetornoSituacao(xml) {
  const ret = blocos(xml, 'retConsSitNFe')[0]?.corpo ?? '';
  if (!ret) throw new Error('Retorno da consulta não encontrado (falta retConsSitNFe).');
  const cStat = Number(tag(ret, 'cStat')) || null;
  const inf = blocos(ret, 'infProt')[0]?.corpo ?? '';
  const cancel = blocos(ret, 'infEvento').map((b) => b.corpo)
    .find((i) => tag(i, 'tpEvento') === '110111' && ['135', '155'].includes(tag(i, 'cStat')));
  let situacao = SITUACAO_POR_CSTAT[cStat] || 'erro';
  if (situacao === 'autorizada' && cancel) situacao = 'cancelada';
  return {
    chave: tag(ret, 'chNFe') || tag(inf, 'chNFe'), cStat, motivo: tag(ret, 'xMotivo'), situacao,
    protocolo: tag(inf, 'nProt') || null, autorizada_em: tag(inf, 'dhRecbto') || null,
    cancelamento: cancel ? { protocolo: tag(cancel, 'nProt') || null, registrado_em: tag(cancel, 'dhRegEvento') || null } : null,
  };
}

// ── a situação de um CT-e na SEFAZ autorizadora (CTeConsultaV4, consSitCTe 4.00; 04/12/2026) ──
// Para as chaves de CT-e que as notas e os CT-e citam (o CT-e anterior, o substituído, o complementado, o do pagamento
// antecipado) e para as rejeições do Anexo I do MOC do CT-e que o XML sozinho não responde. Os autorizadores e os
// endereços são os da "Relação de Serviços Web" do Portal do CT-e (www.cte.fazenda.gov.br/portal/webServices.aspx, lida
// em 04/12/2026), em produção: MT, MS, MG, PR, RS e SP com autorizador próprio, AP, PE e RR na SVSP e as demais na SVRS.
// O pedido, o retorno e os códigos são os do MOC do CT-e 4.00 (Visão Geral), item 4.5.

/** O autorizador do CT-e de cada UF (o da UF da chave). */
export const AUTORIZADOR_CTE = Object.freeze({
  MT: 'MT', MS: 'MS', MG: 'MG', PR: 'PR', RS: 'RS', SP: 'SP', AP: 'SVSP', PE: 'SVSP', RR: 'SVSP',
  AC: 'SVRS', AL: 'SVRS', AM: 'SVRS', BA: 'SVRS', CE: 'SVRS', DF: 'SVRS', ES: 'SVRS', GO: 'SVRS', MA: 'SVRS', PA: 'SVRS', PB: 'SVRS', PI: 'SVRS', RJ: 'SVRS', RN: 'SVRS', RO: 'SVRS', SC: 'SVRS', SE: 'SVRS', TO: 'SVRS',
});
/** O CTeConsultaV4 de cada autorizador, em produção (o RS usa o mesmo endereço da SVRS; a SVSP, o de SP). */
export const CONSULTA_CTE = Object.freeze({
  MT: 'https://cte.sefaz.mt.gov.br/ctews2/services/CTeConsultaV4',
  MS: 'https://producao.cte.ms.gov.br/ws/CTeConsultaV4',
  MG: 'https://cte.fazenda.mg.gov.br/cte/services/CTeConsultaV4',
  PR: 'https://cte.fazenda.pr.gov.br/cte4/CTeConsultaV4',
  RS: 'https://cte.svrs.rs.gov.br/ws/CTeConsultaV4/CTeConsultaV4.asmx',
  SP: 'https://nfe.fazenda.sp.gov.br/CTeWS/WS/CTeConsultaV4.asmx',
  SVRS: 'https://cte.svrs.rs.gov.br/ws/CTeConsultaV4/CTeConsultaV4.asmx',
  SVSP: 'https://nfe.fazenda.sp.gov.br/CTeWS/WS/CTeConsultaV4.asmx',
});
/**
 * O namespace do WSDL do CTeConsultaV4. A CONFERIR na primeira consulta real: os WSDL não abriram daqui. O MOC dá o nome
 * do serviço (CTeConsultaV4) e o método (cteConsultaCT), e no exemplo da recepção usa o nome sem o "V4"
 * (…/wsdl/CTeRecepcaoSinc). Por isso o Coletor tenta o primeiro e, se a SEFAZ recusar a chamada, o segundo, e guarda o
 * que respondeu.
 */
export const WSDL_CTE_CONSULTA = Object.freeze(['http://www.portalfiscal.inf.br/cte/wsdl/CTeConsultaV4', 'http://www.portalfiscal.inf.br/cte/wsdl/CTeConsulta']);

/** O pedido consSitCTe 4.00. @param {{ ambiente?: Ambiente, chave: string }} o */
export const xmlConsultaSituacaoCte = (o) => `<consSitCTe xmlns="http://www.portalfiscal.inf.br/cte" versao="4.00"><tpAmb>${TP_AMB[o.ambiente || 'producao']}</tpAmb><xServ>CONSULTAR</xServ><chCTe>${soChave(o.chave)}</chCTe></consSitCTe>`;

/**
 * A chamada SOAP 1.2 da consulta (XML sem compactação dentro de cteDadosMsg): { acao, corpo }.
 * @param {string} chave @param {number} [variante] o índice em WSDL_CTE_CONSULTA
 */
export function chamadaSituacaoCte(chave, variante = 0) {
  const ns = WSDL_CTE_CONSULTA[variante] || WSDL_CTE_CONSULTA[0];
  return {
    acao: `${ns}/cteConsultaCT`,
    corpo: `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><cteDadosMsg xmlns="${ns}">${xmlConsultaSituacaoCte({ chave })}</cteDadosMsg></soap12:Body></soap12:Envelope>`,
  };
}

/**
 * A situação pelo cStat do retConsSitCTe (MOC do CT-e 4.00, item 4.5): 100 autorizado, 101 cancelamento homologado,
 * 217 não consta, 731 chave muito antiga (a consulta vai só até 180 dias da emissão) e 678 consumo indevido (o CT-e
 * consultado mais de 10 vezes na hora: tentar depois). Qualquer outro (236, 216, 600…) não decide.
 */
export const SITUACAO_CTE_POR_CSTAT = Object.freeze({ 100: 'autorizada', 101: 'cancelada', 217: 'inexistente', 731: 'antiga', 678: 'espera' });

/**
 * O retorno da consulta (retConsSitCTe), no mesmo formato de lerRetornoSituacao. Com o protocolo de autorização e o
 * evento de cancelamento (110111) registrado com cStat 135, a situação é "cancelada".
 * @param {string} xml
 */
export function lerRetornoSituacaoCte(xml) {
  const ret = blocos(xml, 'retConsSitCTe')[0]?.corpo ?? '';
  if (!ret) throw new Error('Retorno da consulta não encontrado (falta retConsSitCTe).');
  const cStat = Number(tag(ret, 'cStat')) || null;
  const inf = blocos(ret, 'infProt')[0]?.corpo ?? '';
  const cancel = blocos(ret, 'procEventoCTe').map((b) => b.corpo)
    .find((p) => tag(p, 'tpEvento') === '110111' && tag(blocos(p, 'infEvento').at(-1)?.corpo ?? '', 'cStat') === '135');
  const regCancel = cancel ? (blocos(cancel, 'infEvento').at(-1)?.corpo ?? '') : '';
  let situacao = SITUACAO_CTE_POR_CSTAT[cStat] || 'erro';
  if (situacao === 'autorizada' && cancel) situacao = 'cancelada';
  return {
    chave: tag(inf, 'chCTe') || null, cStat, motivo: tag(ret, 'xMotivo'), situacao,
    protocolo: tag(inf, 'nProt') || null, autorizada_em: tag(inf, 'dhRecbto') || null,
    cancelamento: cancel ? { protocolo: tag(regCancel, 'nProt') || null, registrado_em: tag(regCancel, 'dhRegEvento') || null } : null,
  };
}
