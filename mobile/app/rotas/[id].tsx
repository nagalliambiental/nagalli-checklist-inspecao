import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/contexts/ThemeContext';
import { addRouteStop, countRouteInspections, deleteRoute, getRoute, moveRouteArea, moveRouteStop, setRouteAreaConfirmed, cloneRouteToEmpreendimento } from '../../src/services/route.service';
import { getEmpreendimentoService } from '../../src/services/empreendimento.service';
import type { Empreendimento, InspectionRoute } from '../../src/types';

export default function RouteEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const db = useSQLiteContext();
  const { colors } = useTheme();
  const [route, setRoute] = useState<InspectionRoute | null>(null);
  const [loading, setLoading] = useState(true);
  const [movingArea, setMovingArea] = useState<{ stopId: string; areaId: string; areaName: string } | null>(null);
  const [cloneTargets, setCloneTargets] = useState<Empreendimento[]>([]);
  const [showCloneTargets, setShowCloneTargets] = useState(false);
  const [showNewStop, setShowNewStop] = useState(false);
  const [newStopName, setNewStopName] = useState('');
  const [templateAreas, setTemplateAreas] = useState<{ id: string; name: string }[]>([]);
  const [selectedAreaIds, setSelectedAreaIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!id) return;
    const data = await getRoute(db, id);
    setRoute(data);
    if (data) {
      const areas = await db.getAllAsync<{ id: string; name: string }>(
        'SELECT id, name FROM template_areas WHERE template_id = ? ORDER BY position',
        [data.templateId],
      );
      setTemplateAreas(areas);
    }
    setLoading(false);
  }, [db, id]);

  useEffect(() => {
    load();
  }, [load]);

  const move = async (stopId: string, direction: -1 | 1) => {
    if (!route) return;
    await moveRouteStop(db, route.id, stopId, direction);
    await load();
  };

  const toggleConfirmed = async (stopId: string, areaId: string, confirmed: boolean) => {
    await setRouteAreaConfirmed(db, stopId, areaId, !confirmed);
    await load();
  };

  const moveArea = async (toStopId: string) => {
    if (!movingArea || !route) return;
    await moveRouteArea(db, movingArea.areaId, movingArea.stopId, toStopId, route.id);
    setMovingArea(null);
    await load();
  };

  const showCloneOptions = async () => {
    if (!route) return;
    const all = await getEmpreendimentoService(db).list();
    setCloneTargets(all.filter((emp) => emp.id !== route.empreendimentoId));
    setShowCloneTargets(true);
  };

  const cloneTo = async (target: Empreendimento) => {
    if (!route) return;
    try {
      const newRouteId = await cloneRouteToEmpreendimento(db, route.id, target.id);
      setShowCloneTargets(false);
      Alert.alert('Rotina clonada', `Template e rota copiados para ${target.name}.`, [
        { text: 'Abrir', onPress: () => router.replace({ pathname: '/rotas/[id]', params: { id: newRouteId } }) },
        { text: 'OK' },
      ]);
    } catch (err) {
      Alert.alert('Falha ao clonar', err instanceof Error ? err.message : String(err));
    }
  };

  const removeRoute = async () => {
    if (!route) return;
    const count = await countRouteInspections(db, route.id);
    const message = count > 0
      ? `Esta rotina já foi usada em ${count} vistoria${count === 1 ? '' : 's'}. Excluí-la removerá a rotina das novas vistorias, mas preservará o histórico. Continuar?`
      : 'Excluir esta rotina definitivamente? Esta ação não pode ser desfeita.';
    Alert.alert('Excluir rotina', message, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir rotina',
        style: 'destructive',
        onPress: async () => {
          await deleteRoute(db, route.id);
          router.back();
        },
      },
    ]);
  };

  const usedAreaIds = new Set(route?.stops.flatMap((stop) => stop.areas.map((area) => area.areaId)) ?? []);

  const createStop = async () => {
    if (!route) return;
    try {
      await addRouteStop(db, route.id, newStopName, selectedAreaIds);
      setNewStopName('');
      setSelectedAreaIds([]);
      setShowNewStop(false);
      await load();
    } catch (err) {
      Alert.alert('Falha ao criar parada', err instanceof Error ? err.message : String(err));
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator style={styles.loader} color={colors.primary} />
      </SafeAreaView>
    );
  }

  if (!route) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>Rotina não encontrada.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: colors.text }]}>{route.name}</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Ordem sugerida · versão {route.version}
            </Text>
          </View>
        </View>

        <View style={[styles.info, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="information-circle-outline" size={18} color={colors.primary} />
          <Text style={[styles.infoText, { color: colors.textSecondary }]}>
            A ordem organiza a vistoria, mas não bloqueia a navegação. Coordenadas do croqui ficam somente como referência.
          </Text>
        </View>
        <Pressable style={[styles.newStopButton, { borderColor: colors.primary }]} onPress={() => setShowNewStop(true)}>
          <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
          <Text style={[styles.newStopText, { color: colors.primary }]}>Nova parada</Text>
        </Pressable>

        {route.stops.map((stop, index) => (
          <View key={stop.id} style={[styles.stopCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.stopTop}>
              <View style={[styles.stopNumber, { backgroundColor: colors.primary }]}>
                <Text style={styles.stopNumberText}>{stop.position}</Text>
              </View>
              <View style={styles.stopTitleWrap}>
                <Text style={[styles.stopName, { color: colors.text }]}>{stop.name}</Text>
                <Text style={[styles.stopPoint, { color: colors.textLight }]}>
                  Ponto {stop.pointRef} · croqui {Math.round(stop.x)},{Math.round(stop.y)}
                </Text>
              </View>
              <View style={styles.moveButtons}>
                <Pressable onPress={() => move(stop.id, -1)} disabled={index === 0} hitSlop={8}>
                  <Ionicons name="chevron-up" size={20} color={index === 0 ? colors.border : colors.primary} />
                </Pressable>
                <Pressable onPress={() => move(stop.id, 1)} disabled={index === route.stops.length - 1} hitSlop={8}>
                  <Ionicons name="chevron-down" size={20} color={index === route.stops.length - 1 ? colors.border : colors.primary} />
                </Pressable>
              </View>
            </View>

            {stop.areas.length === 0 ? (
              <Text style={[styles.noAreas, { color: colors.textLight }]}>Sem áreas vinculadas a esta parada.</Text>
            ) : (
              stop.areas.map((area) => (
                <View
                  key={area.areaId}
                  style={[styles.areaRow, { borderTopColor: colors.border }]}
                >
                  <Pressable onPress={() => toggleConfirmed(stop.id, area.areaId, area.confirmed)} style={styles.areaCheck}>
                    <Ionicons
                      name={area.confirmed ? 'checkmark-circle' : 'help-circle-outline'}
                      size={18}
                      color={area.confirmed ? colors.success : colors.warning}
                    />
                    <Text style={[styles.areaName, { color: colors.text }]}>{area.areaName}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setMovingArea({ stopId: stop.id, areaId: area.areaId, areaName: area.areaName })}
                    hitSlop={8}
                  >
                    <Ionicons name="swap-horizontal-outline" size={18} color={colors.primary} />
                  </Pressable>
                  <Text style={[styles.areaStatus, { color: area.confirmed ? colors.success : colors.warning }]}>
                    {area.confirmed ? 'confirmada' : 'confirmar'}
                  </Text>
                </View>
              ))
            )}
            {movingArea ? (
              <View style={[styles.moveAreaPanel, { borderTopColor: colors.border }]}>
                <Text style={[styles.moveAreaTitle, { color: colors.textSecondary }]}>
                  Mover “{movingArea.areaName}” para:
                </Text>
                <View style={styles.moveAreaOptions}>
                  {route.stops.filter((target) => target.id !== movingArea.stopId).map((target) => (
                    <Pressable
                      key={target.id}
                      onPress={() => moveArea(target.id)}
                      style={[styles.moveAreaOption, { borderColor: colors.primary }]}
                    >
                      <Text style={[styles.moveAreaOptionText, { color: colors.primary }]}>{target.name}</Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable onPress={() => setMovingArea(null)} hitSlop={8}>
                  <Text style={[styles.cancelMove, { color: colors.textSecondary }]}>Cancelar</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ))}
        <Pressable
          style={[styles.cloneButton, { borderColor: colors.primary }]}
          onPress={showCloneOptions}
        >
          <Ionicons name="copy-outline" size={17} color={colors.primary} />
          <Text style={[styles.cloneButtonText, { color: colors.primary }]}>Clonar para outro empreendimento</Text>
        </Pressable>
        {showCloneTargets ? (
          <View style={[styles.clonePanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.moveAreaTitle, { color: colors.textSecondary }]}>Escolha o empreendimento:</Text>
            {cloneTargets.map((target) => (
              <Pressable key={target.id} onPress={() => cloneTo(target)} style={styles.cloneTarget}>
                <Text style={[styles.cloneTargetText, { color: colors.text }]}>{target.name}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
              </Pressable>
            ))}
            {cloneTargets.length === 0 ? (
              <Text style={[styles.noAreas, { color: colors.textLight }]}>Nenhum outro empreendimento cadastrado.</Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <Pressable style={[styles.saveButton, { backgroundColor: colors.primary }]} onPress={() => router.back()}>
          <Ionicons name="checkmark" size={18} color={colors.white} />
          <Text style={styles.saveButtonText}>Salvar rotina</Text>
        </Pressable>
        <Pressable style={styles.deleteButton} onPress={removeRoute}>
          <Ionicons name="trash-outline" size={16} color={colors.error} />
          <Text style={[styles.deleteButtonText, { color: colors.error }]}>Excluir rotina</Text>
        </Pressable>
      </View>
      <Modal visible={showNewStop} transparent animationType="fade" onRequestClose={() => setShowNewStop(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Nova parada</Text>
            <TextInput
              value={newStopName}
              onChangeText={setNewStopName}
              placeholder="Ex.: Área administrativa"
              placeholderTextColor={colors.textLight}
              style={[styles.modalInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>Áreas do checklist</Text>
            <ScrollView
              style={styles.modalAreaList}
              contentContainerStyle={styles.modalAreaContent}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
            >
              {templateAreas.map((area) => {
                const used = usedAreaIds.has(area.id);
                const selected = selectedAreaIds.includes(area.id);
                return (
                  <Pressable
                    key={area.id}
                    disabled={used}
                    onPress={() => setSelectedAreaIds((current) => selected ? current.filter((id) => id !== area.id) : [...current, area.id])}
                    style={[styles.areaChoice, used && styles.areaChoiceDisabled]}
                  >
                    <Ionicons
                      name={selected ? 'checkbox' : used ? 'lock-closed-outline' : 'square-outline'}
                      size={18}
                      color={selected ? colors.primary : colors.textLight}
                    />
                    <Text style={[styles.areaChoiceText, { color: used ? colors.textLight : colors.text }]}>{area.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.modalActions}>
              <Pressable onPress={() => setShowNewStop(false)} style={[styles.modalCancel, { borderColor: colors.border }]}>
                <Text style={[styles.modalCancelText, { color: colors.text }]}>Cancelar</Text>
              </Pressable>
              <Pressable onPress={createStop} style={[styles.modalSave, { backgroundColor: colors.primary }]}>
                <Text style={styles.modalSaveText}>Adicionar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  loader: { marginTop: 40 },
  empty: { padding: 24, textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerText: { flex: 1 },
  title: { fontSize: 19, fontWeight: '800' },
  subtitle: { fontSize: 12.5, marginTop: 2 },
  info: { flexDirection: 'row', gap: 8, borderWidth: 1, borderRadius: 10, padding: 11 },
  infoText: { flex: 1, fontSize: 12, lineHeight: 17 },
  newStopButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1.5, borderRadius: 10, paddingVertical: 10 },
  newStopText: { fontSize: 13.5, fontWeight: '700' },
  stopCard: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  stopTop: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  stopNumber: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  stopNumberText: { color: '#fff', fontWeight: '800' },
  stopTitleWrap: { flex: 1 },
  stopName: { fontSize: 15, fontWeight: '700' },
  stopPoint: { fontSize: 11.5, marginTop: 2 },
  moveButtons: { gap: 3 },
  noAreas: { borderTopWidth: 1, borderTopColor: '#eee', padding: 12, fontSize: 12 },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, padding: 11 },
  areaCheck: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  areaName: { flex: 1, fontSize: 13.5 },
  areaStatus: { fontSize: 11, fontWeight: '600' },
  moveAreaPanel: { borderTopWidth: 1, padding: 11, gap: 8 },
  moveAreaTitle: { fontSize: 12, fontWeight: '600' },
  moveAreaOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  moveAreaOption: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 },
  moveAreaOptionText: { fontSize: 11.5, fontWeight: '600' },
  cancelMove: { fontSize: 12, fontWeight: '600' },
  cloneButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1.5, borderRadius: 10, paddingVertical: 12 },
  cloneButtonText: { fontSize: 13.5, fontWeight: '700' },
  clonePanel: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 7 },
  cloneTarget: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9, borderTopWidth: 1, borderTopColor: '#eee' },
  cloneTargetText: { fontSize: 13.5, fontWeight: '600' },
  footer: { borderTopWidth: 1, padding: 16 },
  saveButton: { height: 46, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  saveButtonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  deleteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, marginTop: 6 },
  deleteButtonText: { fontSize: 12.5, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 18 },
  modalCard: { borderRadius: 14, padding: 16, gap: 8, maxHeight: '85%' },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  modalInput: { borderWidth: 1, borderRadius: 9, height: 44, paddingHorizontal: 11, fontSize: 14 },
  modalLabel: { fontSize: 12.5, fontWeight: '600', marginTop: 4 },
  modalAreaList: { maxHeight: 360, flexGrow: 0 },
  modalAreaContent: { paddingBottom: 4 },
  areaChoice: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
  areaChoiceDisabled: { opacity: 0.5 },
  areaChoiceText: { flex: 1, fontSize: 13 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  modalCancel: { flex: 1, borderWidth: 1.5, borderRadius: 9, paddingVertical: 11, alignItems: 'center' },
  modalCancelText: { fontSize: 14, fontWeight: '600' },
  modalSave: { flex: 1, borderRadius: 9, paddingVertical: 11, alignItems: 'center' },
  modalSaveText: { color: '#fff', fontSize: 14, fontWeight: '700' },
});
