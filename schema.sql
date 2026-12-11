-- Fundação inicial, transacional e idempotente. Não apaga tabelas existentes.
CREATE TABLE IF NOT EXISTS cadmiv_clientes (
 id uuid PRIMARY KEY, nome text NOT NULL, cpf text NOT NULL UNIQUE,
 telefone text NOT NULL UNIQUE, email text NOT NULL, nascimento date NOT NULL,
 senha_hash text NOT NULL, privado jsonb NOT NULL DEFAULT '{}',
 dependentes jsonb NOT NULL DEFAULT '[]', responsabilidade boolean NOT NULL DEFAULT false,
 criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cadmiv_veiculos (
 id uuid PRIMARY KEY, cliente_id uuid NOT NULL UNIQUE REFERENCES cadmiv_clientes(id), codigo text NOT NULL UNIQUE,
 chassi text NOT NULL CHECK(length(chassi)<=128 AND chassi ~ '^[A-Za-z0-9[:space:]./-]+$'),
 chassi_normalizado text GENERATED ALWAYS AS (regexp_replace(upper(chassi COLLATE "C"),'[^A-Z0-9]','','g')) STORED,
 CONSTRAINT cadmiv_veiculos_chassi_unique UNIQUE(chassi_normalizado),
 CONSTRAINT cadmiv_chassi_tamanho CHECK(length(chassi_normalizado) BETWEEN 1 AND 64),
 marca text NOT NULL CHECK(length(trim(marca)) BETWEEN 1 AND 100), modelo text NOT NULL,
 cor text NOT NULL, nota_fiscal text NOT NULL, ano integer NOT NULL,
 estado_conservacao text NOT NULL CHECK(estado_conservacao IN ('novo','usado')),
 combo integer NOT NULL CHECK(combo BETWEEN 1 AND 3),
 status text NOT NULL DEFAULT 'PENDENTE' CHECK(status IN ('PENDENTE','ATIVO','ROUBO','DESATIVADO','ADORMECIDO')),
 criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cadmiv_sessoes (
 token_hash text PRIMARY KEY, cliente_id uuid NOT NULL REFERENCES cadmiv_clientes(id) ON DELETE CASCADE, expira timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS cadmiv_sessoes_expira ON cadmiv_sessoes(expira);
CREATE TABLE IF NOT EXISTS cadmiv_limites(chave text PRIMARY KEY,quantidade integer NOT NULL,expira timestamptz NOT NULL);

CREATE TABLE IF NOT EXISTS cadmiv_recuperacoes (
 token_hash text PRIMARY KEY,
 cliente_id uuid NOT NULL REFERENCES cadmiv_clientes(id) ON DELETE CASCADE,
 expira timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS cadmiv_recuperacoes_cliente ON cadmiv_recuperacoes(cliente_id);
CREATE INDEX IF NOT EXISTS cadmiv_recuperacoes_expira ON cadmiv_recuperacoes(expira);

CREATE TABLE IF NOT EXISTS cadmiv_fotos (
 cliente_id uuid NOT NULL REFERENCES cadmiv_clientes(id) ON DELETE CASCADE,
 posicao smallint NOT NULL CHECK(posicao BETWEEN 0 AND 2),
 imagem bytea NOT NULL CHECK(octet_length(imagem)<=200000),
 PRIMARY KEY(cliente_id,posicao)
);

-- Migração aditiva: preserva a data original e não presume pagamentos antigos.
ALTER TABLE cadmiv_veiculos ADD COLUMN IF NOT EXISTS ativado_em timestamptz;
ALTER TABLE cadmiv_veiculos ADD COLUMN IF NOT EXISTS renovado_em timestamptz;
ALTER TABLE cadmiv_veiculos ADD COLUMN IF NOT EXISTS origem_sem_nota text CHECK(origem_sem_nota IN ('doacao','presente'));
-- Sem valor padrão: registros anteriores não informaram o tipo da identificação.
ALTER TABLE cadmiv_veiculos ADD COLUMN IF NOT EXISTS tipo_identificacao text
 CHECK(tipo_identificacao IN ('chassi','serie','placa'));

CREATE TABLE IF NOT EXISTS cadmiv_lembretes (
 chave text PRIMARY KEY,
 cliente_id uuid NOT NULL REFERENCES cadmiv_clientes(id) ON DELETE CASCADE,
 payload jsonb NOT NULL,
 criado_em timestamptz NOT NULL,
 tentar_em timestamptz NOT NULL,
 enviado_em timestamptz
);

-- Notificações autorizadas por aparelho. Excluir o cadastro remove assinaturas e fila.
CREATE TABLE IF NOT EXISTS cadmiv_push_assinaturas (
 id text PRIMARY KEY,
 cliente_id uuid NOT NULL REFERENCES cadmiv_clientes(id) ON DELETE CASCADE,
 assinatura jsonb NOT NULL,
 consentido_em timestamptz NOT NULL,
 versao text NOT NULL
);
CREATE INDEX IF NOT EXISTS cadmiv_push_assinaturas_cliente ON cadmiv_push_assinaturas(cliente_id);
CREATE TABLE IF NOT EXISTS cadmiv_push_envios (
 chave text PRIMARY KEY,
 assinatura_id text NOT NULL REFERENCES cadmiv_push_assinaturas(id) ON DELETE CASCADE,
 validade_ate timestamptz,
 tipo text NOT NULL CHECK(tipo IN ('aviso','vencido','teste')),
 estado text NOT NULL DEFAULT 'PENDENTE' CHECK(estado IN ('PENDENTE','ENVIANDO','ENVIADO','INCERTO','CANCELADO')),
 criado_em timestamptz NOT NULL,
 tentar_em timestamptz NOT NULL,
 enviado_em timestamptz,
 tentativas integer NOT NULL DEFAULT 0 CHECK(tentativas>=0),
 CHECK(tipo='teste' OR validade_ate IS NOT NULL),
 UNIQUE(assinatura_id,validade_ate,tipo)
);
CREATE INDEX IF NOT EXISTS cadmiv_push_envios_pendentes ON cadmiv_push_envios(estado,tentar_em);

-- Administração independente de cadastros de clientes.
CREATE TABLE IF NOT EXISTS cadmiv_admin_sessoes (token_hash text PRIMARY KEY,versao text NOT NULL,expira timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS cadmiv_admin_sessoes_expira ON cadmiv_admin_sessoes(expira);
CREATE TABLE IF NOT EXISTS cadmiv_admin_pedidos (id uuid PRIMARY KEY,departamento text NOT NULL,protocolo text NOT NULL,descricao text NOT NULL,encerrado boolean NOT NULL DEFAULT false,criado_em timestamptz NOT NULL DEFAULT now());
-- O histórico pertence ao pedido e é apagado junto com ele.
CREATE TABLE IF NOT EXISTS cadmiv_admin_historico (id bigserial PRIMARY KEY,pedido_id uuid NOT NULL,administrador text NOT NULL,acao text NOT NULL,cliente_id uuid,criado_em timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS cadmiv_admin_historico_pedido ON cadmiv_admin_historico(pedido_id,criado_em);

-- Atualiza também instalações da versão anterior, sem deixar histórico de pedidos já excluídos.
DELETE FROM cadmiv_admin_historico h WHERE NOT EXISTS (SELECT 1 FROM cadmiv_admin_pedidos p WHERE p.id=h.pedido_id);
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='cadmiv_admin_historico_pedido_fk' AND conrelid='cadmiv_admin_historico'::regclass) THEN
  ALTER TABLE cadmiv_admin_historico ADD CONSTRAINT cadmiv_admin_historico_pedido_fk FOREIGN KEY(pedido_id) REFERENCES cadmiv_admin_pedidos(id) ON DELETE CASCADE;
 END IF;
END $$;
