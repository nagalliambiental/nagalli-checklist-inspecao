import type { SQLiteDatabase } from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import { z } from 'zod';
import routeCbb from '../db/routes/rota_cbb_curitiba.json';
import { getEmpreendimentoService, normalizeNameKey } from './empreendimento.service';
import type { InspectionRoute, RouteStop } from '../types';

const routeAreaSchema = z.object({
  areaId: z.string().min(1),
  nome: z.string().min(1),
  posicaoConfirmada: z.boolean(),
});

const routeStopSchema = z.object({
  ordem: z.number().int().positive(),
  ponto: z.number().int().positive(),
  nome: z.string().min(1),
  x: z.number().nonnegative(),
  y: z.number().nonnegative(),
  areas: z.array(routeAreaSchema),
});

const routeFileSchema = z.object({
  empreendimento: z.string().min(1),
  templateId: z.string().min(1),
  versao: z.number().int().positive(),
  inicio: z.number().int().positive(),
  fim: z.number().int().positive(),
  distanciaLinhaRetaM: z.number().nonnegative(),
  paradas: z.array(routeStopSchema).min(2),
});

export type BundledRoute = z.infer<typeof routeFileSchema>;

const BUNDLED_ROUTES: BundledRoute[] = [
  routeFileSchema.parse(routeCbb),
];

function routeId(route: BundedRouteLike): string {
  return `route_${normalizeNameKey(route.empreendimento).replace(/\s+/g, '_')}_v${route.versao}`;
}

type BundedRouteLike = Pick<BundledRoute, 'empreendimento' | 'versao'>;

function toRouteStopRow(routeIdValue: string, stop: BundledRoute['paradas'][number]): RouteStop {
  return {
    id: `${routeIdValue}_stop_${stop.ordem}`,
    routeId: routeIdValue,
    position: stop.ordem,
    pointRef: stop.ponto,
    name: stop.nome,
    x: stop.x,
    y: stop.y,
    areas: stop.areas.map((area, index) => ({
      stopId: `${routeIdValue}_stop_${stop.ordem}`,
      areaId: area.areaId,
      areaName: area.nome,
      position: index,
      confirmed: area.posicaoConfirmada,
    })),
  };
}

/** Importa as rotas embarcadas sem duplicar nem substituir customizações locais. */
export async function importBundledRoutes(db: SQLiteDatabase): Promise<void> {
  for (const route of BUNDLED_ROUTES) {
    const empService = getEmpreendimentoService(db);
    let empreendimento = await empService.findEquivalent(route.empreendimento);

    // Em uma instalação nova ainda não existe o cadastro do local. Criamos
    // somente o empreendimento representado pelo arquivo embarcado; em bases
    // existentes, findEquivalent reaproveita o cadastro sem duplicar.
    if (!empreendimento) {
      empreendimento = await empService.create({ name: route.empreendimento });
    }

    const existing = await db.getFirstAsync<{ id: string; version: number }>(
      `SELECT id, version FROM routes WHERE id = ?`,
      [routeId(route)],
    );
    if (existing) continue;

    const now = Date.now();
    const id = routeId(route);
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO routes
           (id, empreendimento_id, template_id, name, version, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          id,
          empreendimento!.id,
          route.templateId,
          `Inspeção ${route.empreendimento}`,
          route.versao,
          now,
          now,
        ],
      );

      for (const stop of route.paradas) {
        const stopId = `${id}_stop_${stop.ordem}`;
        await db.runAsync(
          `INSERT INTO route_stops
             (id, route_id, position, point_ref, name, x, y)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [stopId, id, stop.ordem, stop.ponto, stop.nome, stop.x, stop.y],
        );

        for (let index = 0; index < stop.areas.length; index += 1) {
          const area = stop.areas[index];
          await db.runAsync(
            `INSERT INTO route_stop_areas
               (stop_id, area_id, area_name, position, confirmed)
             VALUES (?, ?, ?, ?, ?)`,
            [
              stopId,
              area.areaId,
              area.nome,
              index,
              area.posicaoConfirmada ? 1 : 0,
            ],
          );
        }
      }
    });
  }
}

export async function listRoutesForEmpreendimento(
  db: SQLiteDatabase,
  empreendimentoId: string,
): Promise<InspectionRoute[]> {
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM routes
     WHERE empreendimento_id = ? AND active = 1
     ORDER BY name COLLATE NOCASE`,
    [empreendimentoId],
  );
  const routes: InspectionRoute[] = [];
  for (const row of rows) {
    const stops = await db.getAllAsync<any>(
      `SELECT * FROM route_stops WHERE route_id = ? ORDER BY position`,
      [row.id],
    );
    const stopValues: RouteStop[] = [];
    for (const stop of stops) {
      const areas = await db.getAllAsync<any>(
        `SELECT * FROM route_stop_areas WHERE stop_id = ? ORDER BY position`,
        [stop.id],
      );
      stopValues.push({
        id: stop.id,
        routeId: stop.route_id,
        position: Number(stop.position),
        pointRef: Number(stop.point_ref),
        name: stop.name,
        x: Number(stop.x),
        y: Number(stop.y),
        areas: areas.map((area) => ({
          stopId: area.stop_id,
          areaId: area.area_id,
          areaName: area.area_name,
          position: Number(area.position),
          confirmed: Number(area.confirmed) === 1,
        })),
      });
    }
    routes.push({
      id: row.id,
      empreendimentoId: row.empreendimento_id,
      templateId: row.template_id,
      name: row.name,
      version: Number(row.version),
      active: Number(row.active) === 1,
      stops: stopValues,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    });
  }
  return routes;
}

export async function getLastUsedRouteId(
  db: SQLiteDatabase,
  empreendimentoId: string,
): Promise<string | null> {
  const row = await db.getFirstAsync<{ route_id: string }>(
    `SELECT route_id FROM inspections
     WHERE empreendimento_id = ? AND route_id IS NOT NULL
     ORDER BY created_at DESC LIMIT 1`,
    [empreendimentoId],
  );
  return row?.route_id ?? null;
}

export async function getRoute(
  db: SQLiteDatabase,
  routeIdValue: string,
): Promise<InspectionRoute | null> {
  const row = await db.getFirstAsync<{ empreendimento_id: string }>(
    `SELECT * FROM routes WHERE id = ? AND active = 1`,
    [routeIdValue],
  );
  if (!row) return null;
  const empreendimentoId = row.empreendimento_id;
  const routes = await listRoutesForEmpreendimento(db, empreendimentoId);
  return routes.find((route) => route.id === routeIdValue) ?? null;
}

export async function moveRouteStop(
  db: SQLiteDatabase,
  routeIdValue: string,
  stopId: string,
  direction: -1 | 1,
): Promise<void> {
  const rows = await db.getAllAsync<{ id: string; position: number }>(
    `SELECT id, position FROM route_stops WHERE route_id = ? ORDER BY position`,
    [routeIdValue],
  );
  const index = rows.findIndex((row) => row.id === stopId);
  const swapIndex = index + direction;
  if (index < 0 || swapIndex < 0 || swapIndex >= rows.length) return;
  await db.withTransactionAsync(async () => {
    const current = rows[index];
    const swap = rows[swapIndex];
    await db.runAsync('UPDATE route_stops SET position = ? WHERE id = ?', [swap.position, current.id]);
    await db.runAsync('UPDATE route_stops SET position = ? WHERE id = ?', [current.position, swap.id]);
    await db.runAsync('UPDATE routes SET updated_at = ? WHERE id = ?', [Date.now(), routeIdValue]);
  });
}

export async function setRouteAreaConfirmed(
  db: SQLiteDatabase,
  stopId: string,
  areaId: string,
  confirmed: boolean,
): Promise<void> {
  await db.runAsync(
    `UPDATE route_stop_areas SET confirmed = ? WHERE stop_id = ? AND area_id = ?`,
    [confirmed ? 1 : 0, stopId, areaId],
  );
}

export async function countRouteInspections(
  db: SQLiteDatabase,
  routeIdValue: string,
): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM inspections WHERE route_id = ?',
    [routeIdValue],
  );
  return Number(row?.count ?? 0);
}

export async function deleteRoute(db: SQLiteDatabase, routeIdValue: string): Promise<void> {
  // inspections não possuem FK de exclusão para a rota: o snapshot de
  // route_version/stop_name permanece no histórico mesmo após remover a rotina.
  await db.runAsync('DELETE FROM routes WHERE id = ?', [routeIdValue]);
}

export async function moveRouteArea(
  db: SQLiteDatabase,
  areaId: string,
  fromStopId: string,
  toStopId: string,
  routeIdValue?: string,
): Promise<void> {
  const area = await db.getFirstAsync<any>(
    `SELECT * FROM route_stop_areas WHERE stop_id = ? AND area_id = ?`,
    [fromStopId, areaId],
  );
  if (!area || fromStopId === toStopId) return;
  const maxRow = await db.getFirstAsync<{ maxPosition: number }>(
    `SELECT COALESCE(MAX(position), -1) AS maxPosition FROM route_stop_areas WHERE stop_id = ?`,
    [toStopId],
  );
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM route_stop_areas WHERE stop_id = ? AND area_id = ?`,
      [fromStopId, areaId],
    );
    await db.runAsync(
      `INSERT INTO route_stop_areas (stop_id, area_id, area_name, position, confirmed)
       VALUES (?, ?, ?, ?, ?)`,
      [toStopId, area.area_id, area.area_name, Number(maxRow?.maxPosition ?? -1) + 1, area.confirmed],
    );
    if (routeIdValue) {
      await db.runAsync('UPDATE routes SET updated_at = ? WHERE id = ?', [Date.now(), routeIdValue]);
    }
  });
}

/** Clona a rota e o template inteiro; a rota original (ex.: CBB) não é alterada. */
export async function cloneRouteToEmpreendimento(
  db: SQLiteDatabase,
  sourceRouteId: string,
  targetEmpreendimentoId: string,
): Promise<string> {
  const source = await getRoute(db, sourceRouteId);
  if (!source) throw new Error('Rotina de origem não encontrada.');
  const template = await db.getFirstAsync<any>('SELECT * FROM templates WHERE id = ?', [source.templateId]);
  if (!template) throw new Error('Template da rotina não encontrado.');
  const target = await db.getFirstAsync<{ name: string }>(
    'SELECT name FROM empreendimentos WHERE id = ?',
    [targetEmpreendimentoId],
  );
  if (!target) throw new Error('Empreendimento de destino não encontrado.');

  const routeIdValue = `route_${Crypto.randomUUID()}`;
  const templateId = `template_${Crypto.randomUUID()}`;
  const now = Date.now();
  const areaIds = new Map<string, string>();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO templates (id, company_id, name, version, description, synced_at)
       VALUES (?, ?, ?, ?, ?, NULL)`,
      [templateId, template.company_id, `${template.name} - ${target.name}`, template.version, template.description ?? null],
    );

    const areas = await db.getAllAsync<any>(
      `SELECT * FROM template_areas WHERE template_id = ? ORDER BY position`,
      [source.templateId],
    );
    for (const area of areas) {
      const newAreaId = `${templateId}_area_${area.position}`;
      areaIds.set(area.id, newAreaId);
      await db.runAsync(
        `INSERT INTO template_areas (id, template_id, name, position) VALUES (?, ?, ?, ?)`,
        [newAreaId, templateId, area.name, area.position],
      );
      const groups = await db.getAllAsync<any>(
        `SELECT * FROM template_groups WHERE area_id = ? ORDER BY position`,
        [area.id],
      );
      for (const group of groups) {
        const newGroupId = `${newAreaId}_group_${group.position}`;
        await db.runAsync(
          `INSERT INTO template_groups (id, area_id, name, position) VALUES (?, ?, ?, ?)`,
          [newGroupId, newAreaId, group.name, group.position],
        );
        const items = await db.getAllAsync<any>(
          `SELECT * FROM template_items WHERE group_id = ? ORDER BY position`,
          [group.id],
        );
        for (const item of items) {
          await db.runAsync(
            `INSERT INTO template_items
               (id, group_id, library_item_id, text, kind_key, position)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              `${newGroupId}_item_${item.position}`,
              newGroupId,
              item.library_item_id,
              item.text,
              item.kind_key,
              item.position,
            ],
          );
        }
      }
    }

    await db.runAsync(
      `INSERT INTO routes
         (id, empreendimento_id, template_id, name, version, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      [routeIdValue, targetEmpreendimentoId, templateId, `Rotina de inspeção - ${target.name}`, source.version, now, now],
    );

    for (const stop of source.stops) {
      const newStopId = `${routeIdValue}_stop_${stop.position}`;
      await db.runAsync(
        `INSERT INTO route_stops
           (id, route_id, position, point_ref, name, x, y)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          newStopId,
          routeIdValue,
          stop.position,
          stop.position,
          stop.areas.length === 1 ? `Área: ${stop.areas[0].areaName}` : `Parada ${stop.position}`,
          0,
          0,
        ],
      );
      for (const area of stop.areas) {
        await db.runAsync(
          `INSERT INTO route_stop_areas
             (stop_id, area_id, area_name, position, confirmed)
           VALUES (?, ?, ?, ?, ?)`,
          [
            newStopId,
            areaIds.get(area.areaId) ?? area.areaId,
            area.areaName,
            area.position,
            area.confirmed ? 1 : 0,
          ],
        );
      }
    }
  });

  return routeIdValue;
}

/** Cria uma rotina genérica para qualquer empreendimento a partir de um template. */
export async function createRouteForEmpreendimento(
  db: SQLiteDatabase,
  empreendimentoId: string,
  templateId: string,
  name: string,
): Promise<string> {
  const id = `route_${Crypto.randomUUID()}`;
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO routes
       (id, empreendimento_id, template_id, name, version, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, 1, ?, ?)`,
    [id, empreendimentoId, templateId, name.trim(), now, now],
  );
  return id;
}

export async function addRouteStop(
  db: SQLiteDatabase,
  routeIdValue: string,
  name: string,
  areaIds: string[],
): Promise<void> {
  const route = await db.getFirstAsync<{ template_id: string }>(
    'SELECT template_id FROM routes WHERE id = ?',
    [routeIdValue],
  );
  if (!route) throw new Error('Rotina não encontrada.');
  const positionRow = await db.getFirstAsync<{ maxPosition: number }>(
    'SELECT COALESCE(MAX(position), 0) AS maxPosition FROM route_stops WHERE route_id = ?',
    [routeIdValue],
  );
  const position = Number(positionRow?.maxPosition ?? 0) + 1;
  const stopId = `${routeIdValue}_stop_${Crypto.randomUUID()}`;
  const areas = areaIds.length
    ? await db.getAllAsync<{ id: string; name: string }>(
        `SELECT id, name FROM template_areas WHERE template_id = ?
         AND id IN (${areaIds.map(() => '?').join(', ')})`,
        [route.template_id, ...areaIds],
      )
    : [];
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO route_stops (id, route_id, position, point_ref, name, x, y)
       VALUES (?, ?, ?, ?, ?, 0, 0)`,
      [stopId, routeIdValue, position, position, name.trim() || `Parada ${position}`],
    );
    for (let index = 0; index < areas.length; index += 1) {
      await db.runAsync(
        `INSERT INTO route_stop_areas (stop_id, area_id, area_name, position, confirmed)
         VALUES (?, ?, ?, ?, 0)`,
        [stopId, areas[index].id, areas[index].name, index],
      );
    }
    await db.runAsync('UPDATE routes SET updated_at = ? WHERE id = ?', [Date.now(), routeIdValue]);
  });
}
