// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Jarvis Reforma › as notas de SAÍDA das empresas de Santa Catarina pelo serviço de download da SEF-SC (pedido do dono em
// 15/12/2026: "a SEFAZ não devolve as notas que a empresa emitiu"; a Distribuição DF-e nacional só entrega as notas de
// terceiros). JavaScript puro, sem rede e sem segredo, o mesmo no servidor (Deno, função reforma-sefsc) e nos testes (Node,
// testes/ref_sefsc.test.mjs).
//
// Fonte (conferida no texto oficial em 15/12/2026): Boletim Técnico SC-2026/003, "Serviço de Distribuição de Notas Fiscais
// Eletrônicas", versão 2.02-1 (agosto de 2026), com os schemas distNFeSC_v2.0.xsd, retDistNFeSC_v2.0.xsd e
// loteDistNFeSC_v2.0.xsd, publicados em https://www.sef.sc.gov.br/servicos/servico/151/Web_service_para_Download_de_NFe, e o
// WSDL do próprio serviço (https://satnfe.sef.sc.gov.br/ws/distribuicao/nfedownloadV2.asmx?WSDL). O que vale aqui:
//   • quem pede é o CONTABILISTA: o certificado (e-CPF do contador ou e-CNPJ do escritório, ICP-Brasil) precisa estar
//     vinculado no cadastro da SEF-SC como contador do CNPJ consultado (BT §02.4 e §02.5; senão, 8002);
//   • o serviço entrega as NF-e (modelo 55) EMITIDAS pelo CNPJ e autorizadas pela SEF-SC e as destinadas a ele, com os
//     eventos, do mês atual e dos dois anteriores (§02.2), com atraso mínimo de 8 horas (aviso da SEF-SC de 27/10/2022);
//   • indAtor 1 = só as que o CNPJ emitiu (as de entrada já chegam pela Distribuição DF-e nacional, na Captura);
//   • lotes de até 50 documentos em ordem de NSU; 118 com menos de 50, ou 117, é o fim: a próxima consulta só depois de
//     12 horas (§03.2, nota *1); 110 pede 1 hora; o mesmo consumo mais de 3 vezes ou antes das 12 horas leva a "657 –
//     Bloqueio por excesso de tentativas" (§03.4). A partir de 10/02/2027, quem receber 8002 para 10 ou mais
//     contribuintes distintos em uma hora fica bloqueado (657) — aviso da SEF-SC na página do serviço;
//   • SOAP 1.2, só TLS 1.2 com autenticação mútua (§03.5), operação NfeDownloadContab, a mensagem dentro de <pXml>, sem
//     caracteres de edição entre as tags (588) e sem prefixo de namespace (404); a resposta vem em loteDistComp (gzip em
//     base64).
import { descompactar as gunzipBase64, xe } from './sefaz_dfe.mjs';

export const ENDERECO = 'https://satnfe.sef.sc.gov.br/ws/distribuicao/nfedownloadV2.asmx';
export const NAMESPACE = 'http://www.satnfe.sef.sc.gov.br/ws/distribuicao-v2';
export const SOAP_ACTION = `${NAMESPACE}/NfeDownloadContab`;
/** A versão do leiaute (BT §04.2: "2.00 ou 2.02"; a 2.02, em produção desde 15/12/2025, aceita o CNPJ alfanumérico). */
export const VERSAO_LEIAUTE = '2.02';
export const UF_SC = '42';
/** indAtor (BT §02.1-C): 1 emitente, 2 destinatário, 3 um ou outro, 9 os dois. */
export const ATOR = Object.freeze({ emitente: 1, destinatario: 2, todos: 3, ambos: 9 });
export const LOTE_MAXIMO = 50;
export const HORA = 3600_000;
/** As esperas do BT: 12 horas depois de receber tudo (117 ou 118 com menos de 50), 1 hora no 110. */
export const ESPERA = Object.freeze({ sincronizado: 12 * HORA, reprocessando: HORA, bloqueio: 12 * HORA, falha: HORA, semVinculo: 7 * 24 * HORA, certificado: 24 * HORA });

/** A tabela de códigos do BT (§05.1), para a mensagem na tela. */
export const CODIGOS = Object.freeze({
  108: 'Serviço paralisado momentaneamente (curto prazo)',
  109: 'Serviço paralisado sem previsão',
  110: 'DF-e em reprocessamento, tente novamente mais tarde',
  116: 'Chave de acesso não encontrada ou fora do prazo',
  117: 'Nenhum DF-e localizado para distribuição',
  118: 'DF-e localizados',
  214: 'Tamanho da mensagem excedeu o limite estabelecido',
  215: 'Falha no schema XML',
  217: 'NSU não consta na base de dados da SEF-SC',
  236: 'Chave de acesso com dígito verificador inválido',
  238: 'Falha no schema XML, versão não suportada',
  252: 'Ambiente informado diverge do ambiente de recebimento',
  280: 'Certificado transmissor inválido',
  281: 'Certificado transmissor fora da validade',
  282: 'Certificado transmissor sem CNPJ/CPF',
  283: 'Certificado transmissor com erro na cadeia de certificação',
  284: 'Certificado transmissor revogado',
  285: 'Certificado transmissor não é ICP-Brasil',
  286: 'Certificado transmissor: erro no acesso à LCR',
  402: 'XML com codificação diferente de UTF-8',
  404: 'Uso de prefixo de namespace não permitido',
  486: 'Deve ser informado o CPF ou o CNPJ do contribuinte',
  487: 'Só pode ser informado o CPF ou o CNPJ do contribuinte',
  489: 'CNPJ/CPF informado inválido',
  516: 'Falha no schema XML, sem a tag raiz esperada',
  517: 'Falha no schema XML, sem o atributo versao',
  587: 'Usar somente o namespace do serviço',
  588: 'Caracteres de edição entre as tags da mensagem',
  589: 'NSU informado superior ao maior NSU da base da SEF-SC',
  632: 'Solicitação fora de prazo, NF-e não disponível',
  657: 'Bloqueio por excesso de tentativas',
  8001: 'CNPJ/CPF consultado sem vínculo com o NSU informado',
  8002: 'Requisitante não é contabilista do CNPJ/CPF informado',
  8004: 'CNPJ/CPF consultado sem vínculo com a chave informada',
  9999: 'Erro no processamento da SEF-SC',
});

const so = (v) => String(v ?? '').replace(/\D/g, '');
const alnum = (v) => String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');

/**
 * O pedido distNFeSC (BT §04.2), numa linha só (588: nada entre as tags). cnpj: o da empresa consultada (14, números ou
 * alfanumérico); ultNSU: o último NSU que o Jarvis já tem da empresa (0 na primeira vez).
 */
export function xmlPedido({ cnpj, ultNSU = 0, ator = ATOR.emitente, xml = true, verAplic = 'Jarvis Reforma', ambiente = 'producao' } = {}) {
  const doc = alnum(cnpj);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(doc)) throw new Error('CNPJ da empresa inválido para a SEF-SC.');
  if (!Object.values(ATOR).includes(Number(ator))) throw new Error('indAtor inválido.');
  const nsu = so(ultNSU) || '0';
  if (nsu.length > 18) throw new Error('NSU fora do formato.');
  return `<distNFeSC versao="${VERSAO_LEIAUTE}" xmlns="${NAMESPACE}"><tpAmb>${ambiente === 'homologacao' ? 2 : 1}</tpAmb><verAplic>${xe(String(verAplic).slice(0, 20))}</verAplic><cUF>${UF_SC}</cUF><CNPJ>${doc}</CNPJ><solRel><indXML>${xml ? 1 : 0}</indXML><indAtor>${Number(ator)}</indAtor><ultNuNSU>${String(BigInt(nsu))}</ultNuNSU></solRel></distNFeSC>`;
}

/** O envelope SOAP 1.2 do WSDL: NfeDownloadContab › pXml › distNFeSC. */
export function envelope(pedido) {
  return `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><NfeDownloadContab xmlns="${NAMESPACE}"><pXml>${pedido}</pXml></NfeDownloadContab></soap12:Body></soap12:Envelope>`;
}
/** O Content-Type do SOAP 1.2 com a action do WSDL. */
export const tipoConteudo = () => `application/soap+xml; charset=utf-8; action="${SOAP_ACTION}"`;

/** O texto de uma tag (sem diferenciar maiúsculas no nome: o BT escreve retdistNFeSC e o schema retDistNFeSC). */
function campo(xml, nome) {
  const m = new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`, 'i').exec(xml);
  return m ? m[1].trim() : '';
}

/**
 * A resposta do serviço (o corpo SOAP com o retDistNFeSC dentro de NfeDownloadContabResult) →
 * { cStat, motivo, dhResp, ultNSU (o ultNuNSURet: o maior NSU desta resposta), quantidade, loteBase64 }.
 * Sem o retorno (outra página, Fault), lança com o motivo.
 */
export function lerRetorno(texto) {
  const t = String(texto ?? '');
  const falha = /<(?:\w+:)?Fault[\s>]([\s\S]*?)<\/(?:\w+:)?Fault>/.exec(t);
  if (falha) throw new Error(`A SEF-SC recusou a chamada: ${(/<(?:\w+:)?Text[^>]*>([\s\S]*?)<\//.exec(falha[1])?.[1] ?? falha[1]).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)}`);
  const ret = /<(?:\w+:)?retDistNFeSC\b[\s\S]*?<\/(?:\w+:)?retDistNFeSC>/i.exec(t)?.[0];
  if (!ret) throw new Error(`A SEF-SC respondeu sem o retorno do serviço: ${t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)}`);
  const cStat = Number(campo(ret, 'cStat')) || null;
  return {
    cStat,
    motivo: campo(ret, 'xMotivo').slice(0, 255) || CODIGOS[cStat] || '',
    dhResp: campo(ret, 'dhResp') || null,
    ultNSU: Number(so(campo(ret, 'ultNuNSURet'))) || 0,
    quantidade: Number(so(campo(ret, 'qtDfeRet'))) || 0,
    loteBase64: campo(ret, 'loteDistComp').replace(/\s/g, ''),
  };
}

/** O XML do documento com o namespace da NF-e no elemento raiz (o lote da SEF-SC pode trazê-lo sem: herda do lote). */
function comNamespaceNfe(xml) {
  return xml.replace(/^<((?:\w+:)?(?:nfeProc|procEventoNFe))(?=[\s>])([^>]*)>/, (m, nome, atrs) => (/\sxmlns(?::\w+)?=/.test(atrs) ? m : `<${nome} xmlns="http://www.portalfiscal.inf.br/nfe"${atrs}>`));
}

/**
 * O loteDistNFeSC descompactado (BT §04.3) → [{ nsu, chave, tipo: 'nfe'|'evento'|'chave', xml }], em ordem de NSU. O
 * documento vai como a SEF-SC mandou (só o namespace da NF-e no elemento raiz, se faltar); o que não for NF-e nem evento
 * fica de fora.
 */
export function lerLote(texto) {
  const docs = [];
  const re = /<(?:\w+:)?distNFeSC\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?distNFeSC\s*>)/g;
  for (const m of String(texto ?? '').matchAll(re)) {
    const atrs = m[1] || '', corpo = m[2] || '';
    const nsu = Number(so(/\bNSU="([^"]*)"/i.exec(atrs)?.[1])) || 0;
    let chave = alnum(/\bchAcesso="([^"]*)"/i.exec(atrs)?.[1]);
    const nfe = /<(?:\w+:)?nfeProc[\s>][\s\S]*<\/(?:\w+:)?nfeProc>/.exec(corpo)?.[0];
    const evento = nfe ? null : /<(?:\w+:)?procEventoNFe[\s>][\s\S]*<\/(?:\w+:)?procEventoNFe>/.exec(corpo)?.[0];
    if (!chave) chave = alnum(campo(corpo, 'chNFe')) || alnum(/Id="NFe([0-9A-Z]{44})"/.exec(corpo)?.[1]);
    if (nfe) docs.push({ nsu, chave, tipo: 'nfe', xml: comNamespaceNfe(nfe) });
    else if (evento) docs.push({ nsu, chave, tipo: 'evento', xml: comNamespaceNfe(evento), evento: campo(evento, 'tpEvento') || null });
    else if (!corpo.trim() && chave) docs.push({ nsu, chave, tipo: 'chave', xml: '' });
  }
  return docs.sort((a, b) => a.nsu - b.nsu);
}

/** O lote compactado (gzip em base64) → os documentos. */
export async function abrirLote(base64) {
  if (!base64) return [];
  return lerLote(await gunzipBase64(base64));
}

/**
 * O que fazer depois de uma resposta (BT §03.2 e §03.4) → { situacao, continuar, esperaMs, zerarNsu, texto }.
 * situacao: 'tem_mais' (lote cheio: pede o próximo já), 'sincronizado' (recebeu tudo: 12 h), 'reprocessando' (110: 1 h),
 * 'bloqueado' (657: 12 h), 'sem_vinculo' (8002: o certificado não é do contador desta empresa na SEF-SC; 7 dias, ou até
 * alguém pedir de novo), 'certificado' (280 a 286: 24 h), 'fora_do_periodo' (632/589: o NSU volta a zero, 1 h) e 'falha'.
 */
export function decidir(ret) {
  const c = Number(ret?.cStat) || 0;
  const n = Number(ret?.quantidade) || 0;
  const cod = `${c} – ${ret?.motivo || CODIGOS[c] || 'sem descrição'}`;
  if (c === 118 && n >= LOTE_MAXIMO) return { situacao: 'tem_mais', continuar: true, esperaMs: 0, zerarNsu: false, texto: `${cod}: lote cheio, há mais documentos.` };
  if (c === 118 || c === 117) return { situacao: 'sincronizado', continuar: false, esperaMs: ESPERA.sincronizado, zerarNsu: false, texto: `${cod}. Tudo o que a SEF-SC tinha foi recebido: a próxima consulta desta empresa só depois de 12 horas (regra da SEF-SC).` };
  if (c === 110) return { situacao: 'reprocessando', continuar: false, esperaMs: ESPERA.reprocessando, zerarNsu: false, texto: `${cod}. A SEF-SC pede 1 hora antes de tentar de novo.` };
  if (c === 657) return { situacao: 'bloqueado', continuar: false, esperaMs: ESPERA.bloqueio, zerarNsu: false, texto: `${cod}. A SEF-SC bloqueou as consultas por excesso de tentativas: o Jarvis espera 12 horas.` };
  if (c === 8002) return { situacao: 'sem_vinculo', continuar: false, esperaMs: ESPERA.semVinculo, zerarNsu: false, texto: `${cod}. O titular do certificado não está cadastrado na SEF-SC como contabilista desta empresa: confira o vínculo no SAT. O Jarvis não tenta de novo por 7 dias (insistir leva a bloqueio), a não ser que alguém peça "Buscar agora".` };
  if (c >= 280 && c <= 286) return { situacao: 'certificado', continuar: false, esperaMs: ESPERA.certificado, zerarNsu: false, texto: `${cod}. A SEF-SC recusou o certificado do contador: confira a validade e se é um A1 ICP-Brasil.` };
  if (c === 632 || c === 589 || c === 217 || c === 8001) return { situacao: 'fora_do_periodo', continuar: false, esperaMs: ESPERA.falha, zerarNsu: true, texto: `${cod}. O NSU guardado não serve mais: a próxima consulta recomeça do início do período disponível.` };
  return { situacao: 'falha', continuar: false, esperaMs: ESPERA.falha, zerarNsu: false, texto: `${cod}.` };
}

/** Quantos lotes por empresa numa chamada (a função tem ~110 s; cada lote de 50 XML leva alguns segundos). */
export const LOTES_POR_EMPRESA = 8;

/**
 * O laço de uma empresa: pede lotes a partir do NSU guardado enquanto vierem cheios (até `maxLotes`), entrega cada lote
 * (receber) antes de pedir o próximo e devolve o resultado para gravar. pedir(xmlEnvelope) → texto da resposta (a rede,
 * com o certificado do contador no TLS). Nunca repete o mesmo NSU (§03.4: o mesmo consumo mais de 3 vezes bloqueia).
 * → { ultNSU, cStat, motivo, situacao, esperaMs, texto, lotes, documentos, notas, eventos }
 */
export async function buscarEmpresa({ cnpj, ultNSU = 0, maxLotes = LOTES_POR_EMPRESA, verAplic }, { pedir, receber = async () => {} }) {
  let nsu = Number(ultNSU) || 0;
  const r = { ultNSU: nsu, cStat: null, motivo: '', situacao: 'falha', esperaMs: ESPERA.falha, texto: '', lotes: 0, documentos: 0, notas: 0, eventos: 0, zerarNsu: false };
  for (let i = 0; i < maxLotes; i++) {
    const ret = lerRetorno(await pedir(envelope(xmlPedido({ cnpj, ultNSU: nsu, verAplic }))));
    const d = decidir(ret);
    Object.assign(r, { cStat: ret.cStat, motivo: ret.motivo, situacao: d.situacao, esperaMs: d.esperaMs, texto: d.texto, zerarNsu: d.zerarNsu });
    r.lotes++;
    if (ret.cStat === 118) {
      const docs = await abrirLote(ret.loteBase64);
      r.documentos += docs.length;
      r.notas += docs.filter((x) => x.tipo === 'nfe').length;
      r.eventos += docs.filter((x) => x.tipo === 'evento').length;
      await receber(docs);
      const maior = Math.max(ret.ultNSU || 0, ...docs.map((x) => x.nsu));
      if (!(maior > nsu)) { // a SEF-SC não andou: parar, para não repetir o mesmo pedido
        Object.assign(r, { situacao: 'sincronizado', esperaMs: ESPERA.sincronizado, texto: `${d.texto} (o NSU não avançou: o Jarvis espera 12 horas)` });
        break;
      }
      nsu = maior;
      r.ultNSU = nsu;
    }
    if (!d.continuar) break;
    if (i === maxLotes - 1) Object.assign(r, { situacao: 'tem_mais', esperaMs: 0, texto: `${d.texto} O resto vem na próxima volta.` });
  }
  if (r.zerarNsu) r.ultNSU = 0;
  return r;
}
