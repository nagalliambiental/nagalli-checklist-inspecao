# Tarefa: fluxo de rota de inspeção por empreendimento

Projeto: `mobile/` (Expo ~57, expo-router, expo-sqlite, TypeScript). Antes de codar, leia `mobile/AGENTS.md` e a documentação do Expo v57. Interface em português.

## Dados
- `docs/rota_cbb_curitiba.json`: rota da CBB Curitiba (paradas ordenadas, ponto do croqui, áreas de cada parada). Copie para `mobile/src/db/routes/`.
- `docs/rota_cbb_curitiba.png`: referência visual.
- `x`/`y` são coordenadas de imagem do croqui (base 1169 px de largura), não GPS.

## Implementar
1. `schema.ts`: `MIGRATION_VERSION = 11`, sem apagar dados:
   - `routes (id, empreendimento_id, template_id, name, version, active, created_at, updated_at)`
   - `route_stops (id, route_id, position, point_ref, name, x, y)`
   - `route_stop_areas (stop_id, area_id, position, confirmed)`
   - em `inspections`: `route_id`, `route_version`, `started_at`, `finished_at`
   - em `inspection_areas`: `stop_position`, `stop_name`, `visited_at`
2. `route.service.ts`: importar rota do JSON (validado com zod), idempotente. Casar área por `areaId` e, se não achar, por nome normalizado (`normalizeNameKey`). Vincular ao empreendimento CBB existente pelo nome; não duplicar.
3. `inspection/new.tsx`: ao escolher o empreendimento, usar o template da rota dele (hoje usa `tmpls[0]`). Mostrar áreas na ordem da rota.
4. `createInspection`: gravar `inspection_areas.position` na ordem da rota e copiar parada e versão (vistoria antiga não muda se a rota mudar).
5. `inspection/[id].tsx`: modo "Rota": parada atual, "x de N", próxima parada, botões "Concluir parada" e "Pular" (exige motivo). Permitir ordem livre. Portaria é parada sem itens: início grava `started_at`, retorno grava `finished_at`.
6. Tela de edição da rota por empreendimento: reordenar paradas, mover áreas entre paradas, marcar posição como confirmada. Sinalizar áreas não confirmadas.
7. Empreendimento sem rota: manter o comportamento atual.
8. Incluir rotas no `cloud.service.ts` e no `backup.service.ts`. Garantir que o template usado pela rota também seja sincronizado ou venha embarcado.
9. Relatórios (PDF/DOCX/XLSX): ordenar áreas pela rota.

## Aceite
- `npm run typecheck` sem erros.
- Migração de banco v10 preserva vistorias e ações.
- Nova vistoria CBB segue a ordem do JSON, começando e terminando na Portaria.
- Funciona offline.

Trabalhe em etapas, apresentando o plano antes de alterar arquivos.
