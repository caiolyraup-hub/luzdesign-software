-- Dia 18: toda diferença entre o orçado e o vendido fica registrada (quem, quando, quanto e por quê).
-- Caso real: orçado R$ 13.200, fechado de verdade por R$ 10.800, sem rastro no sistema.
-- Só ACRESCENTA (tabela, gatilho e funções): a versão anterior do app continua funcionando com ela.
create table orcamento_ajustes (
  id bigint generated always as identity primary key,
  orcamento_id uuid not null references orcamentos (id) on delete cascade,
  usuario_id uuid references usuarios (id) on delete set null,
  valor_orcado numeric(12,2) not null,
  -- o que valia antes: o orçado (no fechamento) ou o valor fechado anterior (na correção)
  valor_anterior numeric(12,2) not null,
  valor_novo numeric(12,2) not null,
  -- nulo só se a mudança veio por um caminho que não pergunta o motivo (ainda assim fica registrada)
  motivo text check (motivo in ('desconto_avista', 'desconto_negociado', 'mudou_itens', 'outro')),
  observacao text check (observacao is null or char_length(observacao) <= 500),
  criado_em timestamptz not null default now()
);
create index orcamento_ajustes_orcamento on orcamento_ajustes (orcamento_id, criado_em);

-- Leitura: quem enxerga o orçamento (a RLS dele vale na subconsulta). Ninguém escreve à mão.
revoke all on orcamento_ajustes from anon, authenticated;
grant select on orcamento_ajustes to authenticated;
alter table orcamento_ajustes enable row level security;
create policy orcamento_ajustes_ler on orcamento_ajustes for select to authenticated
  using (exists (select 1 from orcamentos o where o.id = orcamento_id));

create function registrar_ajuste_fechamento() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_anterior numeric(12,2);
begin
  if new.status <> 'fechado' or new.valor_fechado is null then
    return null;
  end if;
  v_anterior := case when old.status = 'fechado' then old.valor_fechado else new.valor_total end;
  if new.valor_fechado is distinct from v_anterior then
    insert into orcamento_ajustes
      (orcamento_id, usuario_id, valor_orcado, valor_anterior, valor_novo, motivo, observacao)
    values
      (new.id, (select u.id from usuarios u where u.id = (select auth.uid())),
       new.valor_total, v_anterior, new.valor_fechado,
       nullif(current_setting('app.ajuste_motivo', true), ''),
       nullif(current_setting('app.ajuste_obs', true), ''));
  end if;
  return null;
end;
$$;
create trigger orcamentos_ajuste after update of status, valor_fechado on orcamentos
  for each row execute function registrar_ajuste_fechamento();

create function conferir_motivo_ajuste(p_motivo text, p_obs text) returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_motivo is null
     or p_motivo not in ('desconto_avista', 'desconto_negociado', 'mudou_itens', 'outro') then
    raise exception 'MOTIVO_AJUSTE_OBRIGATORIO' using errcode = 'P0001';
  end if;
  if p_motivo in ('mudou_itens', 'outro') and coalesce(btrim(p_obs), '') = '' then
    raise exception 'OBSERVACAO_AJUSTE_OBRIGATORIA' using errcode = 'P0001';
  end if;
end;
$$;

-- Fechar com valor diferente do orçado: mesmas regras de mudar_status_orcamento, com o motivo.
create function fechar_com_ajuste(
  p_orcamento uuid,
  p_valor numeric,
  p_motivo text,
  p_obs text default null,
  p_data_envio date default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare r jsonb;
begin
  perform conferir_motivo_ajuste(p_motivo, p_obs);
  perform set_config('app.ajuste_motivo', p_motivo, true);
  perform set_config('app.ajuste_obs', left(coalesce(btrim(p_obs), ''), 500), true);
  r := mudar_status_orcamento(p_orcamento, 'fechado', p_valor, null, p_data_envio);
  perform set_config('app.ajuste_motivo', '', true);
  perform set_config('app.ajuste_obs', '', true);
  return r;
end;
$$;

-- Corrigir o valor de uma venda já fechada. A comissão a pagar acompanha (com o percentual que estava
-- congelado); a já paga não muda e é marcada para o dono revisar.
create function corrigir_valor_fechado(
  p_orcamento uuid,
  p_valor numeric,
  p_motivo text,
  p_obs text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v orcamentos%rowtype;
  v_valor numeric(12,2) := p_valor;
begin
  select * into v from orcamentos where id = p_orcamento for update;
  if not found then
    raise exception 'ORCAMENTO_NAO_ENCONTRADO' using errcode = 'P0001';
  end if;
  if (select auth.uid()) is null
     or (v.vendedora_id <> (select auth.uid()) and not (select eh_gerente())) then
    raise exception 'SEM_PERMISSAO' using errcode = 'P0001';
  end if;
  if v.status <> 'fechado' then
    raise exception 'TRANSICAO_INVALIDA' using errcode = 'P0001';
  end if;
  if v_valor is null or v_valor <= 0 or v_valor > 100000000 then
    raise exception 'VALOR_INVALIDO' using errcode = 'P0001';
  end if;
  if v_valor = v.valor_fechado then
    raise exception 'MESMO_VALOR' using errcode = 'P0001';
  end if;
  perform conferir_motivo_ajuste(p_motivo, p_obs);
  perform set_config('app.ajuste_motivo', p_motivo, true);
  perform set_config('app.ajuste_obs', left(coalesce(btrim(p_obs), ''), 500), true);
  update orcamentos set valor_fechado = v_valor where id = p_orcamento;
  perform set_config('app.ajuste_motivo', '', true);
  perform set_config('app.ajuste_obs', '', true);
  update comissoes set base = v_valor, valor = round(v_valor * percentual / 100, 2)
   where orcamento_id = p_orcamento and status = 'a_pagar';
  update comissoes
     set revisar = true,
         observacao = left(coalesce(observacao || E'\n', '') || 'Valor da venda corrigido depois do pagamento.', 500)
   where orcamento_id = p_orcamento and status = 'paga' and not revisar;
end;
$$;

revoke all on function registrar_ajuste_fechamento() from public, anon, authenticated;
revoke all on function conferir_motivo_ajuste(text, text) from public, anon;
revoke all on function fechar_com_ajuste(uuid, numeric, text, text, date) from public, anon;
revoke all on function corrigir_valor_fechado(uuid, numeric, text, text) from public, anon;
grant execute on function conferir_motivo_ajuste(text, text) to authenticated, service_role;
grant execute on function fechar_com_ajuste(uuid, numeric, text, text, date) to authenticated, service_role;
grant execute on function corrigir_valor_fechado(uuid, numeric, text, text) to authenticated, service_role;
