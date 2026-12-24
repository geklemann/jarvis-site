// © 2026 GK Soluções Empresariais LTDA (CNPJ 60.180.675/0001-91) · Todos os direitos reservados. Veja LICENSE e AUTORIA.md.
// Jarvis ERP Simples — os tipos TypeScript do cliente da API REST (jarvis_erp.mjs).
// GERADO por node ops/api/sdk.mjs a partir da especificação OpenAPI (web/simples/motor/api.js). Não edite à mão.
// API 1.0.0.

export declare const VERSAO_API: "1.0.0";
export declare function novaChaveIdempotencia(): string;

export interface OpcoesCliente {
  /** A base da API (Configurações › API e webhooks › Documentação), ex.: https://SEU-PROJETO.supabase.co/functions/v1/api-erp */
  base: string;
  /** A chave de API (jva_…). Ou o par do OAuth 2.0 abaixo. */
  chave?: string;
  /** OAuth 2.0 client credentials: o client_id (jvo_…). */
  clientId?: string;
  /** OAuth 2.0 client credentials: o client_secret (jvs_…). */
  clientSecret?: string;
  /** Pedir o token só com estes escopos (sem eles, todos os da chave). */
  escopos?: string[];
  fetch?: typeof fetch;
  /** Quantas tentativas no 429, 5xx, rede e 409 "em andamento" (padrão 4). */
  tentativas?: number;
  /** A espera máxima entre as tentativas, em ms (padrão 30000). */
  esperaMaxMs?: number;
  dormir?: (ms: number) => Promise<void>;
  agora?: () => number;
}
export interface OpcoesChamada {
  /** A sua Idempotency-Key (nas gravações; sem ela o cliente gera uma). */
  idempotencyKey?: string;
  cabecalhos?: Record<string, string>;
  sinal?: AbortSignal;
}
export declare class ErroJarvis extends Error {
  status: number;
  /** O final do type do RFC 7807 (ex.: escopo-insuficiente) ou o error do OAuth (ex.: invalid_client). */
  tipo: string | null;
  problema: Record<string, unknown>;
  requestId: string | null;
  retryAfter: string | null;
}

/** Erro no formato RFC 7807 (application/problem+json). */
export type Problema = {
  type: string;
  title: string;
  status: number;
  detail?: string;
  erros?: Array<{
    campo?: string;
    mensagem?: string;
  }>;
};

/** O pedido do token (RFC 6749 §4.4). As credenciais vão no cabeçalho Authorization: Basic base64(client_id:client_secret) OU no corpo (client_id e client_secret), nunca nos dois. */
export type PedidoToken = {
  grant_type: "client_credentials";
  /** jvo_ + 24 hexadecimais. */ client_id?: string;
  /** jvs_ + 64 hexadecimais (aparece uma vez na tela). */ client_secret?: string;
  /** Escopos separados por espaço (só os da chave); sem ele, todos os da chave. */ scope?: string;
};

/** O token de acesso (RFC 6749 §5.1). */
export type TokenOAuth = {
  /** jvt_…: mande em Authorization: Bearer. */ access_token: string;
  token_type: "Bearer";
  /** Segundos até vencer (até 3600). */ expires_in: number;
  /** Os escopos do token, separados por espaço. */ scope: string;
};

/** O erro do endpoint de token (RFC 6749 §5.2). */
export type ErroOAuth = {
  error: "invalid_request" | "invalid_client" | "unsupported_grant_type" | "invalid_scope" | "unauthorized_client" | "slow_down" | "temporarily_unavailable";
  error_description?: string;
};

/** As pessoas do cadastro com o tipo "cliente". */
export type Clientes = {
  /** Identificador (UUID). */ id: string;
  /** Nome ou razão social. */ nome: string;
  /** Nome fantasia. */ fantasia: string | null;
  /** F (física), J (jurídica) ou E (estrangeira). */ pessoa: "F" | "J" | "E";
  /** CPF/CNPJ só com os dígitos. */ documento: string | null;
  /** E-mail. */ email: string | null;
  /** Telefone. */ telefone: string | null;
  /** Celular. */ celular: string | null;
  /** Endereço. */ endereco: {
    /** CEP (só dígitos). */ cep?: string | null;
    /** Rua. */ logradouro?: string | null;
    /** Número. */ numero?: string | null;
    /** Complemento. */ complemento?: string | null;
    /** Bairro. */ bairro?: string | null;
    /** Município. */ municipio?: string | null;
    /** UF. */ uf?: string | null;
  };
  /** Ativo no cadastro. */ ativo: boolean;
  /** Quando foi criado. */ criado_em: string;
  /** Quando foi alterado pela última vez (é a ordem da paginação e o filtro alterado_desde). */ alterado_em: string;
};

export type PaginaClientes = {
  dados: Clientes[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** O cliente. */
export type NovoClientes = {
  /** Nome ou razão social (até 200). */ nome: string;
  /** Nome fantasia. */ fantasia?: string | null;
  /** F (física), J (jurídica) ou E (estrangeira). Sem ele, vale o do CPF/CNPJ (11 dígitos = F, 14 = J). */ pessoa?: "F" | "J" | "E";
  /** CPF ou CNPJ, com ou sem a máscara (os dígitos verificadores são conferidos). */ documento?: string | null;
  /** Inscrição estadual (ou ISENTO), conferida pela UF. */ ie?: string | null;
  /** Inscrição municipal. */ im?: string | null;
  /** Contribuinte do ICMS (indIEDest): 1 contribuinte, 2 isento, 9 não contribuinte (o padrão). */ contribuinte?: "1" | "2" | "9";
  /** E-mail. */ email?: string | null;
  /** Telefone. */ telefone?: string | null;
  /** Celular. */ celular?: string | null;
  /** Endereço (o cliente pessoa jurídica precisa dele: a nota exige). */ endereco?: {
    /** CEP (8 dígitos). */ cep?: string | null;
    /** Rua. */ logradouro?: string | null;
    /** Número. */ numero?: string | null;
    /** Complemento. */ complemento?: string | null;
    /** Bairro. */ bairro?: string | null;
    /** Município. */ municipio?: string | null;
    /** Código IBGE do município (7 dígitos). */ cod_municipio?: string | null;
    /** UF (sigla). */ uf?: string | null;
  };
  /** Limite de crédito (R$). */ limite_credito?: number | null;
  /** Observações internas (até 2.000). */ observacoes?: string | null;
  /** Ativo no cadastro (padrão: true). */ ativo?: boolean;
  /** Os campos personalizados do cadastro de pessoas ({ chave: valor }), conferidos pelas definições da empresa (Cadastros › Configurar › Campos personalizados). */ campos_personalizados?: Record<string, unknown>;
};

/** Os campos que mudam. */
export type AlterarClientes = {
  /** Nome ou razão social (até 200). */ nome?: string;
  /** Nome fantasia. */ fantasia?: string | null;
  /** F (física), J (jurídica) ou E (estrangeira). Sem ele, vale o do CPF/CNPJ (11 dígitos = F, 14 = J). */ pessoa?: "F" | "J" | "E";
  /** CPF ou CNPJ, com ou sem a máscara (os dígitos verificadores são conferidos). */ documento?: string | null;
  /** Inscrição estadual (ou ISENTO), conferida pela UF. */ ie?: string | null;
  /** Inscrição municipal. */ im?: string | null;
  /** Contribuinte do ICMS (indIEDest): 1 contribuinte, 2 isento, 9 não contribuinte (o padrão). */ contribuinte?: "1" | "2" | "9";
  /** E-mail. */ email?: string | null;
  /** Telefone. */ telefone?: string | null;
  /** Celular. */ celular?: string | null;
  /** Endereço (o cliente pessoa jurídica precisa dele: a nota exige). */ endereco?: {
    /** CEP (8 dígitos). */ cep?: string | null;
    /** Rua. */ logradouro?: string | null;
    /** Número. */ numero?: string | null;
    /** Complemento. */ complemento?: string | null;
    /** Bairro. */ bairro?: string | null;
    /** Município. */ municipio?: string | null;
    /** Código IBGE do município (7 dígitos). */ cod_municipio?: string | null;
    /** UF (sigla). */ uf?: string | null;
  };
  /** Limite de crédito (R$). */ limite_credito?: number | null;
  /** Observações internas (até 2.000). */ observacoes?: string | null;
  /** Ativo no cadastro (padrão: true). */ ativo?: boolean;
  /** Os campos personalizados do cadastro de pessoas ({ chave: valor }), conferidos pelas definições da empresa (Cadastros › Configurar › Campos personalizados). */ campos_personalizados?: Record<string, unknown>;
};

/** Os produtos, serviços, kits e matérias-primas do cadastro, com o preço de venda (o custo não sai pela API). */
export type Produtos = {
  /** Identificador (UUID). */ id: string;
  /** Código (SKU). */ codigo: string;
  /** Nome. */ nome: string;
  /** Tipo. */ tipo: "produto" | "servico" | "kit" | "materia_prima" | "embalagem" | "uso_consumo";
  /** Unidade (UN, KG, M…). */ unidade: string;
  /** Código de barras (GTIN/EAN). */ gtin: string | null;
  /** NCM. */ ncm: string | null;
  /** Preço de venda do cadastro (R$). */ preco: number;
  /** Controla estoque. */ controla_estoque: boolean;
  /** Estoque mínimo. */ estoque_minimo: number | null;
  /** Categoria. */ categoria: string | null;
  /** Marca. */ marca: string | null;
  /** Peso (kg). */ peso: number | null;
  /** Ativo no cadastro. */ ativo: boolean;
  /** Quando foi criado. */ criado_em: string;
  /** Quando foi alterado pela última vez (é a ordem da paginação e o filtro alterado_desde). */ alterado_em: string;
};

export type PaginaProdutos = {
  dados: Produtos[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** O saldo de cada produto que controla estoque (a soma dos movimentos de todos os depósitos). alterado_em = o último movimento (ou a última mudança do cadastro). */
export type Estoque = {
  /** Identificador (UUID). */ produto_id: string;
  /** Código (SKU). */ codigo: string;
  /** Nome do produto. */ nome: string;
  /** Unidade. */ unidade: string;
  /** Saldo atual (todas as entradas menos todas as saídas). */ saldo: number;
  /** Estoque mínimo do cadastro. */ minimo: number | null;
  /** O saldo está abaixo do mínimo. */ abaixo_minimo: boolean;
  /** O último movimento (ou a última mudança do cadastro). */ alterado_em: string;
};

export type PaginaEstoque = {
  dados: Estoque[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** As reservas de Estoque › Reservas por pedido: o estoque prometido a um pedido de venda (ou separado à mão) sai do disponível até o pedido faturar, a reserva ser liberada ou vencer. */
export type Reservas = {
  /** Identificador (UUID). */ id: string;
  /** O produto. */ produto: {
    /** Produto. */ id?: string;
    /** Código (SKU). */ codigo?: string | null;
    /** Nome. */ nome?: string | null;
  };
  /** O pedido de venda (vazio na reserva manual). */ pedido_id: string | null;
  /** De onde veio. */ origem: "pedido" | "manual" | "os" | "producao";
  /** Quantidade reservada. */ quantidade: number;
  /** ativa, baixada (o pedido faturou), cancelada (liberada) ou expirada. */ situacao: "ativa" | "baixada" | "cancelada" | "expirada";
  /** Vale até (vencida, volta ao disponível). */ validade: string | null;
  /** Motivo (o da reserva ou o da liberação). */ motivo: string | null;
  /** Depósito. */ deposito_id: string | null;
  /** Lote. */ lote: string | null;
  /** Quando deixou de valer. */ encerrada_em: string;
  /** Quando foi criado. */ criado_em: string;
  /** Quando foi alterado pela última vez (é a ordem da paginação e o filtro alterado_desde). */ alterado_em: string;
};

export type PaginaReservas = {
  dados: Reservas[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** A reserva. */
export type NovoReservas = {
  /** O produto. */ produto_id?: string;
  /** Ou o código (SKU) ou o GTIN do produto. */ codigo?: string;
  /** Quantidade (maior que zero, até o disponível). */ quantidade: number;
  /** O pedido de venda (opcional). */ pedido_id?: string;
  /** Motivo (até 300). */ motivo: string;
  /** Vale até (hoje ou depois). */ validade?: string;
};

/** A liberação. */
export type LiberarReservas = {
  /** Motivo (até 300). */ motivo: string;
};

/** Os pedidos de venda (orçamentos e cupons do PDV não aparecem). */
export type Pedidos = {
  /** Identificador (UUID). */ id: string;
  /** Número do pedido no ERP. */ numero: number;
  /** O número no seu sistema. */ numero_externo: string | null;
  /** Situação. */ situacao: "aberto" | "aprovado" | "em_separacao" | "faturado" | "enviado" | "entregue" | "cancelado";
  /** Canal de venda. */ canal: string;
  /** Data do pedido. */ data: string;
  /** Previsão de entrega. */ previsao_entrega: string | null;
  /** O cliente. */ cliente: {
    /** Identificador do cadastro (vazio quando o cliente não está cadastrado). */ id?: string | null;
    /** Nome. */ nome?: string | null;
    /** CPF/CNPJ informado (só quando o cliente não está cadastrado). */ documento?: string | null;
  };
  /** Os itens. */ itens: Array<{
    /** Produto. */ produto_id?: string | null;
    /** Código (SKU). */ codigo?: string | null;
    /** Descrição. */ nome?: string | null;
    /** Unidade. */ unidade?: string | null;
    /** Quantidade. */ quantidade?: number;
    /** Preço unitário (R$). */ preco?: number;
    /** Desconto do item (R$). */ desconto?: number;
    /** Total do item (R$). */ total?: number;
  }>;
  /** Soma bruta dos itens (R$). */ produtos: number;
  /** Descontos (R$). */ descontos: number;
  /** Frete (R$). */ frete: number;
  /** IPI, ICMS-ST e, desde 01/03/2027, IBS, CBS e Imposto Seletivo cobrados por fora (R$). Já estão no total. */ tributos_por_fora: number;
  /** Total do pedido, com os tributos por fora: o que o cliente paga (R$). */ total: number;
  /** Aprovação do desconto: pendente, aprovada ou recusada (vazio = não precisou). */ aprovacao: string | null;
  /** Data do faturamento. */ faturado_em: string | null;
  /** A nota fiscal do pedido. */ nota: {
    /** Nota. */ id?: string | null;
    /** Número. */ numero?: string | null;
    /** Modelo (55, 65 ou nfse). */ modelo?: string | null;
  } | null;
  /** Observação para o cliente. */ observacao: string | null;
  /** Quando foi criado. */ criado_em: string;
  /** Quando foi alterado pela última vez (é a ordem da paginação e o filtro alterado_desde). */ alterado_em: string;
};

export type PaginaPedidos = {
  dados: Pedidos[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** O pedido. */
export type NovoPedidos = {
  /** O cliente: pelo id do cadastro, pelo CPF/CNPJ ou só o nome (entra sem cadastro, como na importação). */ cliente: {
    /** Cliente do cadastro. */ id?: string;
    /** CPF/CNPJ. */ documento?: string;
    /** Nome (quando não está cadastrado). */ nome?: string;
  };
  /** De 1 a 200 itens. */ itens: Array<{
    /** Código (SKU) do produto ou da variação. */ codigo?: string;
    /** Ou o id do produto. */ produto_id?: string;
    /** Quantidade (maior que zero). */ quantidade: number;
    /** Preço unitário (R$). Sem ele, vale o preço da tabela do cliente ou do cadastro. */ preco?: number;
    /** Desconto do item (R$). */ desconto?: number;
  }>;
  /** Frete (R$). */ frete?: number;
  /** Desconto geral (R$). */ desconto?: number;
  /** Canal. */ canal?: "ecommerce" | "marketplace" | "representante" | "telefone" | "whatsapp" | "balcao";
  /** O número no seu sistema (até 60 caracteres; não pode repetir). */ numero_externo?: string;
  /** Data do pedido (padrão: hoje). */ data?: string;
  /** Previsão de entrega. */ previsao_entrega?: string;
  /** Observação para o cliente (até 500). */ observacao?: string;
  /** Endereço. */ entrega?: {
    /** CEP (só dígitos). */ cep?: string | null;
    /** Rua. */ logradouro?: string | null;
    /** Número. */ numero?: string | null;
    /** Complemento. */ complemento?: string | null;
    /** Bairro. */ bairro?: string | null;
    /** Município. */ municipio?: string | null;
    /** UF. */ uf?: string | null;
  };
};

/** As contas a receber e a pagar (cada parcela é um título). */
export type Titulos = {
  /** Identificador (UUID). */ id: string;
  /** receber ou pagar. */ tipo: "receber" | "pagar";
  /** Número do documento. */ numero: string | null;
  /** Parcela. */ parcela: number;
  /** De quantas parcelas. */ parcelas: number;
  /** Descrição. */ descricao: string;
  /** Cliente ou fornecedor. */ pessoa: {
    /** Cadastro. */ id?: string | null;
  };
  /** Emissão. */ emissao: string;
  /** Vencimento. */ vencimento: string;
  /** Valor (R$). */ valor: number;
  /** Valor pago (R$). */ valor_pago: number;
  /** Data do pagamento. */ pago_em: string | null;
  /** Situação. */ situacao: "aberto" | "parcial" | "pago" | "cancelado";
  /** De onde veio (venda, compra, nota, manual…). */ origem: string;
  /** O documento de origem. */ origem_id: string | null;
  /** Linha digitável do boleto. */ linha_digitavel: string | null;
  /** Pix copia e cola. */ pix_copia_cola: string | null;
  /** Quando foi criado. */ criado_em: string;
  /** Quando foi alterado pela última vez (é a ordem da paginação e o filtro alterado_desde). */ alterado_em: string;
};

export type PaginaTitulos = {
  dados: Titulos[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** A baixa. */
export type BaixasTitulos = {
  /** Data do pagamento ou do recebimento (padrão: hoje). */ data?: string;
  /** O valor que passou pelo banco (R$). Sem ele: o saldo + juros + multa − desconto (a baixa total). */ valor?: number;
  /** Juros (R$, padrão 0). */ juros?: number;
  /** Multa (R$, padrão 0). */ multa?: number;
  /** Desconto (R$, padrão 0). */ desconto?: number;
  /** A conta (banco ou caixa) da empresa. Sem ela: a do título, senão a primeira conta corrente ativa. */ conta_id?: string;
  /** A forma de pagamento. */ forma_id?: string;
  /** Observação (até 200). */ observacao?: string;
};

/** O título depois da baixa e a baixa gravada. */
export type BaixaDoTitulo = {
  /** O título (situação parcial ou pago). */ titulo?: Titulos;
  /** A baixa. */ baixa?: {
    /** A baixa (dentro do título). */ id?: string;
    /** Data. */ data?: string;
    /** Valor (R$). */ valor?: number;
    /** Juros (R$). */ juros?: number;
    /** Multa (R$). */ multa?: number;
    /** Desconto (R$). */ desconto?: number;
    /** Conta. */ conta_id?: string;
    /** Forma. */ forma_id?: string | null;
    /** O movimento no banco. */ movimento_id?: string;
  };
};

/** As notas emitidas (NF-e, NFC-e e NFS-e). O XML autorizado sai em GET /v1/notas/{id}/xml. */
export type Notas = {
  /** Identificador (UUID). */ id: string;
  /** 55, 65 ou nfse. */ modelo: string;
  /** Série. */ serie: number;
  /** Número. */ numero: number | null;
  /** Situação. */ situacao: string;
  /** saida ou entrada. */ tipo: string;
  /** Natureza da operação. */ natureza: string;
  /** Emissão. */ emissao: string;
  /** Autorização. */ autorizada_em: string;
  /** Chave de acesso (44 dígitos). */ chave: string | null;
  /** Protocolo de autorização. */ protocolo: string | null;
  /** Valor total (R$). */ valor_total: number;
  /** Destinatário. */ destinatario: {
    /** Nome. */ nome?: string | null;
    /** CPF/CNPJ. */ documento?: string | null;
  };
  /** O pedido de venda que gerou a nota. */ pedido_id: string | null;
  /** O XML autorizado está guardado. */ xml_disponivel: boolean;
  /** Onde baixar o XML (com a mesma chave). */ xml_url: string | null;
  /** Quando foi criado. */ criado_em: string;
  /** Quando foi alterado pela última vez (é a ordem da paginação e o filtro alterado_desde). */ alterado_em: string;
};

export type PaginaNotas = {
  dados: Notas[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** As ordens de produção do estoque (o MES aponta as operações de cada uma). */
export type OrdensProducao = {
  /** Identificador (UUID). */ id: string;
  /** Número da ordem. */ numero: number;
  /** O produto acabado. */ produto: {
    /** Produto. */ id?: string;
    /** Código. */ codigo?: string | null;
    /** Nome. */ nome?: string | null;
  };
  /** Quantidade a produzir. */ quantidade: number;
  /** Situação. */ situacao: "planejada" | "em_producao" | "concluida" | "cancelada";
  /** Data prevista. */ data_prevista: string | null;
  /** Data da conclusão. */ data_conclusao: string | null;
  /** Lote. */ lote: string | null;
  /** Quando foi criado. */ criado_em: string;
  /** Quando foi alterado pela última vez (é a ordem da paginação e o filtro alterado_desde). */ alterado_em: string;
};

export type PaginaOrdensProducao = {
  dados: OrdensProducao[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** As entregas da Logística, com o link público de rastreio para mandar ao cliente. GET /v1/entregas/{id}/rastreio devolve o mesmo que a página de rastreio. */
export type Entregas = {
  /** Identificador (UUID). */ id: string;
  /** Número da entrega. */ numero: number;
  /** Situação. */ situacao: "pendente" | "em_rota" | "chegou" | "entregue" | "ocorrencia" | "devolvida" | "cancelada";
  /** O pedido de venda. */ pedido_id: string | null;
  /** Tentativa (a reentrega soma 1). */ tentativa: number;
  /** Volumes. */ volumes: number;
  /** Data prevista. */ data_prevista: string;
  /** Chegada prevista pela rota. */ eta: string;
  /** Quando foi entregue. */ entregue_em: string;
  /** O destino (sem a rua). */ destino: {
    /** Bairro. */ bairro?: string | null;
    /** Município. */ municipio?: string | null;
    /** UF. */ uf?: string | null;
  };
  /** A ocorrência, quando houve. */ ocorrencia: {
    /** Motivo. */ motivo?: string;
    /** Quando. */ em?: string;
  } | null;
  /** O link público de rastreio (sem login). */ rastreio_url: string;
  /** Quando foi criado. */ criado_em: string;
  /** Quando foi alterado pela última vez (é a ordem da paginação e o filtro alterado_desde). */ alterado_em: string;
};

export type PaginaEntregas = {
  dados: Entregas[];
  /** Mande em ?cursor= para a próxima página; null = acabou. */ proximo_cursor: string | null;
};

/** Os filtros de listarClientes (GET /v1/clientes). */
export interface FiltrosListarClientes {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** CPF ou CNPJ (só os dígitos ou com a máscara). */ documento?: string;
  /** true = só os ativos. */ ativo?: boolean;
}

/** Os filtros de listarProdutos (GET /v1/produtos). */
export interface FiltrosListarProdutos {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** O código (SKU), exato. */ codigo?: string;
  /** O tipo do produto. */ tipo?: "produto" | "servico" | "kit" | "materia_prima" | "embalagem" | "uso_consumo";
  /** true = só os ativos. */ ativo?: boolean;
}

/** Os filtros de listarEstoque (GET /v1/estoque). */
export interface FiltrosListarEstoque {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** O código (SKU), exato. */ codigo?: string;
  /** true = só os produtos abaixo do mínimo. */ abaixo_minimo?: boolean;
}

/** Os filtros de listarReservas (GET /v1/reservas). */
export interface FiltrosListarReservas {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** A situação. */ situacao?: "ativa" | "baixada" | "cancelada" | "expirada";
  /** O produto. */ produto_id?: string;
  /** O pedido de venda. */ pedido_id?: string;
}

/** Os filtros de listarPedidos (GET /v1/pedidos). */
export interface FiltrosListarPedidos {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** A situação do pedido. */ situacao?: "aberto" | "aprovado" | "em_separacao" | "faturado" | "enviado" | "entregue" | "cancelado";
  /** O número do pedido no seu sistema (o que foi mandado na criação). */ numero_externo?: string;
  /** O cliente. */ cliente_id?: string;
}

/** Os filtros de listarTitulos (GET /v1/titulos). */
export interface FiltrosListarTitulos {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** receber ou pagar. */ tipo?: "receber" | "pagar";
  /** A situação. */ situacao?: "aberto" | "parcial" | "pago" | "cancelado";
  /** Vencimento a partir de (AAAA-MM-DD). */ vencimento_de?: string;
  /** Vencimento até (AAAA-MM-DD). */ vencimento_ate?: string;
}

/** Os filtros de listarNotas (GET /v1/notas). */
export interface FiltrosListarNotas {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** A situação. */ situacao?: "rascunho" | "validada" | "enviada" | "autorizada" | "rejeitada" | "cancelada" | "inutilizada" | "denegada";
  /** 55 (NF-e), 65 (NFC-e) ou nfse. */ modelo?: "55" | "65" | "nfse";
}

/** Os filtros de listarOrdensProducao (GET /v1/ordens-producao). */
export interface FiltrosListarOrdensProducao {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** A situação. */ situacao?: "planejada" | "em_producao" | "concluida" | "cancelada";
}

/** Os filtros de listarEntregas (GET /v1/entregas). */
export interface FiltrosListarEntregas {
  /** Registros por página (1 a 200). */ limite?: number;
  /** O proximo_cursor da página anterior. */ cursor?: string;
  /** Só o que mudou desde (ISO 8601; só a data = o começo do dia em Brasília). */ alterado_desde?: string;
  /** A situação. */ situacao?: "pendente" | "em_rota" | "chegou" | "entregue" | "ocorrencia" | "devolvida" | "cancelada";
  /** O pedido de venda. */ pedido_id?: string;
}

export declare class JarvisErp {
  constructor(opcoes: OpcoesCliente);
  readonly base: string;
  paginar(metodo: "listarClientes", filtros?: FiltrosListarClientes, opcoes?: OpcoesChamada): AsyncGenerator<Clientes, void, unknown>;
  paginar(metodo: "listarProdutos", filtros?: FiltrosListarProdutos, opcoes?: OpcoesChamada): AsyncGenerator<Produtos, void, unknown>;
  paginar(metodo: "listarEstoque", filtros?: FiltrosListarEstoque, opcoes?: OpcoesChamada): AsyncGenerator<Estoque, void, unknown>;
  paginar(metodo: "listarReservas", filtros?: FiltrosListarReservas, opcoes?: OpcoesChamada): AsyncGenerator<Reservas, void, unknown>;
  paginar(metodo: "listarPedidos", filtros?: FiltrosListarPedidos, opcoes?: OpcoesChamada): AsyncGenerator<Pedidos, void, unknown>;
  paginar(metodo: "listarTitulos", filtros?: FiltrosListarTitulos, opcoes?: OpcoesChamada): AsyncGenerator<Titulos, void, unknown>;
  paginar(metodo: "listarNotas", filtros?: FiltrosListarNotas, opcoes?: OpcoesChamada): AsyncGenerator<Notas, void, unknown>;
  paginar(metodo: "listarOrdensProducao", filtros?: FiltrosListarOrdensProducao, opcoes?: OpcoesChamada): AsyncGenerator<OrdensProducao, void, unknown>;
  paginar(metodo: "listarEntregas", filtros?: FiltrosListarEntregas, opcoes?: OpcoesChamada): AsyncGenerator<Entregas, void, unknown>;
  /** A chave e a empresa — GET /v1. */
  conta(opcoes?: OpcoesChamada): Promise<{
  empresa?: {
    id?: string;
    nome?: string;
  };
  chave?: {
    nome?: string;
    prefixo?: string;
    escopos?: Array<"clientes:ler" | "clientes:gravar" | "produtos:ler" | "estoque:ler" | "estoque:reservar" | "vendas:ler" | "vendas:criar" | "financeiro:ler" | "financeiro:baixar" | "notas:ler" | "producao:ler" | "logistica:ler">;
    expira_em?: string | null;
    limite_por_minuto?: number;
  };
}>;
  /** Pedir um token OAuth 2.0 (client credentials) — POST /v1/oauth/token. O cliente já pede e renova o token sozinho. */
  oauthToken(opcoes?: OpcoesChamada): Promise<TokenOAuth>;
  /** Listar clientes — GET /v1/clientes (escopo clientes:ler). */
  listarClientes(filtros?: FiltrosListarClientes, opcoes?: OpcoesChamada): Promise<PaginaClientes>;
  /** Cadastrar um cliente — POST /v1/clientes (escopo clientes:gravar). Grava com a Idempotency-Key (gerada se não vier). */
  criarClientes(corpo: NovoClientes, opcoes?: OpcoesChamada): Promise<Clientes>;
  /** Ler cliente — GET /v1/clientes/{id} (escopo clientes:ler). */
  lerClientes(id: string, opcoes?: OpcoesChamada): Promise<Clientes>;
  /** Alterar um cliente — PATCH /v1/clientes/{id} (escopo clientes:gravar). Grava com a Idempotency-Key (gerada se não vier). */
  alterarClientes(id: string, corpo: AlterarClientes, opcoes?: OpcoesChamada): Promise<Clientes>;
  /** Listar produtos — GET /v1/produtos (escopo produtos:ler). */
  listarProdutos(filtros?: FiltrosListarProdutos, opcoes?: OpcoesChamada): Promise<PaginaProdutos>;
  /** Ler produto — GET /v1/produtos/{id} (escopo produtos:ler). */
  lerProdutos(id: string, opcoes?: OpcoesChamada): Promise<Produtos>;
  /** Listar estoque — GET /v1/estoque (escopo estoque:ler). */
  listarEstoque(filtros?: FiltrosListarEstoque, opcoes?: OpcoesChamada): Promise<PaginaEstoque>;
  /** Ler saldo de estoque — GET /v1/estoque/{produto_id} (escopo estoque:ler). */
  lerEstoque(produto_id: string, opcoes?: OpcoesChamada): Promise<Estoque>;
  /** Listar reservas de estoque — GET /v1/reservas (escopo estoque:ler). */
  listarReservas(filtros?: FiltrosListarReservas, opcoes?: OpcoesChamada): Promise<PaginaReservas>;
  /** Reservar estoque — POST /v1/reservas (escopo estoque:reservar). Grava com a Idempotency-Key (gerada se não vier). */
  criarReservas(corpo: NovoReservas, opcoes?: OpcoesChamada): Promise<Reservas>;
  /** Ler reserva de estoque — GET /v1/reservas/{id} (escopo estoque:ler). */
  lerReservas(id: string, opcoes?: OpcoesChamada): Promise<Reservas>;
  /** Liberar a reserva — POST /v1/reservas/{id}/liberar (escopo estoque:reservar). Grava com a Idempotency-Key (gerada se não vier). */
  liberarReservas(id: string, corpo: LiberarReservas, opcoes?: OpcoesChamada): Promise<Reservas>;
  /** Listar pedidos de venda — GET /v1/pedidos (escopo vendas:ler). */
  listarPedidos(filtros?: FiltrosListarPedidos, opcoes?: OpcoesChamada): Promise<PaginaPedidos>;
  /** Criar um pedido de venda — POST /v1/pedidos (escopo vendas:criar). Grava com a Idempotency-Key (gerada se não vier). */
  criarPedidos(corpo: NovoPedidos, opcoes?: OpcoesChamada): Promise<Pedidos>;
  /** Ler pedido de venda — GET /v1/pedidos/{id} (escopo vendas:ler). */
  lerPedidos(id: string, opcoes?: OpcoesChamada): Promise<Pedidos>;
  /** Listar títulos a receber e a pagar — GET /v1/titulos (escopo financeiro:ler). */
  listarTitulos(filtros?: FiltrosListarTitulos, opcoes?: OpcoesChamada): Promise<PaginaTitulos>;
  /** Ler título — GET /v1/titulos/{id} (escopo financeiro:ler). */
  lerTitulos(id: string, opcoes?: OpcoesChamada): Promise<Titulos>;
  /** Baixar o título (receber ou pagar) — POST /v1/titulos/{id}/baixas (escopo financeiro:baixar). Grava com a Idempotency-Key (gerada se não vier). */
  baixasTitulos(id: string, corpo: BaixasTitulos, opcoes?: OpcoesChamada): Promise<BaixaDoTitulo>;
  /** Listar notas fiscais — GET /v1/notas (escopo notas:ler). */
  listarNotas(filtros?: FiltrosListarNotas, opcoes?: OpcoesChamada): Promise<PaginaNotas>;
  /** Ler nota fiscal — GET /v1/notas/{id} (escopo notas:ler). */
  lerNotas(id: string, opcoes?: OpcoesChamada): Promise<Notas>;
  /** Baixar o XML autorizado — GET /v1/notas/{id}/xml (escopo notas:ler). */
  xmlNotas(id: string, opcoes?: OpcoesChamada): Promise<string>;
  /** Listar ordens de produção — GET /v1/ordens-producao (escopo producao:ler). */
  listarOrdensProducao(filtros?: FiltrosListarOrdensProducao, opcoes?: OpcoesChamada): Promise<PaginaOrdensProducao>;
  /** Ler ordem de produção — GET /v1/ordens-producao/{id} (escopo producao:ler). */
  lerOrdensProducao(id: string, opcoes?: OpcoesChamada): Promise<OrdensProducao>;
  /** Listar entregas — GET /v1/entregas (escopo logistica:ler). */
  listarEntregas(filtros?: FiltrosListarEntregas, opcoes?: OpcoesChamada): Promise<PaginaEntregas>;
  /** Ler entrega — GET /v1/entregas/{id} (escopo logistica:ler). */
  lerEntregas(id: string, opcoes?: OpcoesChamada): Promise<Entregas>;
  /** O rastreio da entrega — GET /v1/entregas/{id}/rastreio (escopo logistica:ler). */
  rastreioEntregas(id: string, opcoes?: OpcoesChamada): Promise<Record<string, unknown>>;
}
